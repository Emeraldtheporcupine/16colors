import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../../lib/auth';
import { albumLocked } from '../../../../lib/catalog';

const AlbumPatch = z.object({
  system_id: z.number().int().positive().optional(),
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  cover_class: z.string().regex(/^c[1-6]$/).optional(),
  cover_key: z.string().nullable().optional(),
  is_published: z.boolean().optional(),
  is_wip: z.boolean().optional(),
  kind: z.enum(['game', 'theme', 'singles']).optional(),
});

export const PUT: APIRoute = async ({ params, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = AlbumPatch.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);

  // Once a customer has bought the album, its status is frozen at published.
  const d = parsed.data;
  if ((d.is_published === false || d.is_wip === true) && (await albumLocked(env.DB, Number(params.id)))) {
    return json({ error: 'album is locked — a customer bought it, so it must stay published' }, 400);
  }

  const fields = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  if (!fields.length) return json({ error: 'nothing to update' }, 400);

  const sets = fields.map(([k]) => `${k} = ?`).join(', ');
  const vals = fields.map(([, v]) => (typeof v === 'boolean' ? (v ? 1 : 0) : v));
  const stmts = [env.DB.prepare(`UPDATE albums SET ${sets} WHERE id = ?`).bind(...vals, Number(params.id))];
  if (d.is_published !== undefined) {
    // is_published arrives on every autosave, so stamp published_at only on
    // the draft->published transition and clear it on unpublish.
    stmts.push(
      env.DB.prepare(
        `UPDATE albums SET published_at = CASE
           WHEN is_published = 1 THEN COALESCE(published_at, datetime('now'))
           ELSE NULL END
         WHERE id = ?`
      ).bind(Number(params.id))
    );
  }
  await env.DB.batch(stmts);
  return json({ ok: true });
};

export const DELETE: APIRoute = async ({ params, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  // guard: refuse to delete albums that have tracks
  const n = await env.DB.prepare('SELECT COUNT(*) c FROM tracks WHERE album_id = ?').bind(Number(params.id)).first<{ c: number }>();
  if (n?.c) return json({ error: 'album has tracks — delete them first' }, 400);
  await env.DB.prepare('DELETE FROM albums WHERE id = ?').bind(Number(params.id)).run();
  return json({ ok: true });
};
