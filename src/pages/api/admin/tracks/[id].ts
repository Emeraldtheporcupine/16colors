import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../../lib/auth';
import { syncAlbumPrice } from '../../../../lib/catalog';

const TrackPatch = z.object({
  title: z.string().min(1).optional(),
  track_no: z.number().int().positive().optional(),
  price_cents: z.number().int().min(0).optional(),
});

export const PUT: APIRoute = async ({ params, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = TrackPatch.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);

  const fields = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  if (!fields.length) return json({ error: 'nothing to update' }, 400);

  const sets = fields.map(([k]) => `${k} = ?`).join(', ');
  try {
    await env.DB
      .prepare(`UPDATE tracks SET ${sets} WHERE id = ?`)
      .bind(...fields.map(([, v]) => v), Number(params.id))
      .run();
  } catch (e) {
    return json({ error: String((e as Error).message) }, 400);
  }
  const t = await env.DB.prepare('SELECT album_id FROM tracks WHERE id = ?').bind(Number(params.id)).first<{ album_id: number }>();
  if (t) await syncAlbumPrice(env.DB, t.album_id);
  return json({ ok: true });
};

export const DELETE: APIRoute = async ({ params, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const id = Number(params.id);
  // guard: don't pull content out from under paying customers
  const owned = await env.DB
    .prepare('SELECT COUNT(*) c FROM entitlements WHERE track_id = ? OR album_id = (SELECT album_id FROM tracks WHERE id = ?)')
    .bind(id, id)
    .first<{ c: number }>();
  if (owned?.c) return json({ error: 'customers own this track — cannot delete' }, 400);

  const t = await env.DB
    .prepare('SELECT album_id, flac_key, mp3_key, preview_key FROM tracks WHERE id = ?')
    .bind(id)
    .first<{ album_id: number; flac_key: string | null; mp3_key: string | null; preview_key: string | null }>();
  if (t) {
    const keys = [t.flac_key, t.mp3_key, t.preview_key, `incoming/${id}.flac`].filter((k): k is string => !!k);
    if (keys.length) await env.BUCKET.delete(keys);
  }
  await env.DB.prepare('DELETE FROM tracks WHERE id = ?').bind(id).run();
  if (t) await syncAlbumPrice(env.DB, t.album_id);
  return json({ ok: true });
};
