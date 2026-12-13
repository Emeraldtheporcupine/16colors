import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../lib/auth';
import { uniqueSlug } from '../../../lib/slug';

const SystemIn = z.object({
  name: z.string().min(1),
  tagline: z.string().default(''),
  cover_class: z.string().regex(/^c[1-6]$/).default('c1'),
});

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = SystemIn.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? 'bad request' }, 400);
  const d = parsed.data;

  const slug = await uniqueSlug(env.DB, 'systems', d.name);
  const max = await env.DB.prepare('SELECT COALESCE(MAX(sort_order), 0) m FROM systems').first<{ m: number }>();
  const res = await env.DB
    .prepare('INSERT INTO systems (slug, name, tagline, cover_class, sort_order) VALUES (?, ?, ?, ?, ?)')
    .bind(slug, d.name, d.tagline, d.cover_class, (max?.m ?? 0) + 1)
    .run();
  return json({ id: Number(res.meta.last_row_id), slug }, 201);
};
