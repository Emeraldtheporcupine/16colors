import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../../lib/auth';

const SystemPatch = z.object({
  name: z.string().min(1).optional(),
  tagline: z.string().optional(),
  cover_class: z.string().regex(/^c[1-6]$/).optional(),
  cover_key: z.string().nullable().optional(),
  is_archived: z.boolean().optional(),
  sort_order: z.number().int().optional(),
});

export const PUT: APIRoute = async ({ params, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = SystemPatch.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);

  const fields = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  if (!fields.length) return json({ error: 'nothing to update' }, 400);

  const sets = fields.map(([k]) => `${k} = ?`).join(', ');
  const vals = fields.map(([, v]) => (typeof v === 'boolean' ? (v ? 1 : 0) : v));
  await env.DB
    .prepare(`UPDATE systems SET ${sets} WHERE id = ?`)
    .bind(...vals, Number(params.id))
    .run();
  return json({ ok: true });
};

export const DELETE: APIRoute = async ({ params, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  // guard: refuse to delete systems that still have albums
  const n = await env.DB.prepare('SELECT COUNT(*) c FROM albums WHERE system_id = ?').bind(Number(params.id)).first<{ c: number }>();
  if (n?.c) return json({ error: 'system has albums — archive it instead' }, 400);
  await env.DB.prepare('DELETE FROM systems WHERE id = ?').bind(Number(params.id)).run();
  return json({ ok: true });
};
