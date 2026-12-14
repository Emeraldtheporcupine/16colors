import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../lib/auth';
import { albumLocked, syncAlbumPrice } from '../../../lib/catalog';

const TrackIn = z.object({
  album_id: z.number().int().positive(),
  track_no: z.number().int().positive(),
  title: z.string().min(1),
  price_cents: z.number().int().min(0).default(99),
});

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = TrackIn.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? 'bad request' }, 400);
  const d = parsed.data;

  const album = await env.DB.prepare('SELECT id FROM albums WHERE id = ?').bind(d.album_id).first();
  if (!album) return json({ error: 'album not found' }, 404);
  if (await albumLocked(env.DB, d.album_id)) {
    return json({ error: 'album is locked — a customer bought it, so no new songs can be added' }, 400);
  }

  const res = await env.DB
    .prepare('INSERT INTO tracks (album_id, track_no, title, price_cents) VALUES (?, ?, ?, ?)')
    .bind(d.album_id, d.track_no, d.title, d.price_cents)
    .run();
  await syncAlbumPrice(env.DB, d.album_id);
  return json({ id: Number(res.meta.last_row_id), status: 'pending' }, 201);
};

export const DELETE: APIRoute = async ({ url, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  const id = Number(url.searchParams.get('id'));
  if (!id) return json({ error: 'id required' }, 400);
  const t = await env.DB.prepare('SELECT album_id FROM tracks WHERE id = ?').bind(id).first<{ album_id: number }>();
  await env.DB.prepare('DELETE FROM tracks WHERE id = ?').bind(id).run();
  if (t) await syncAlbumPrice(env.DB, t.album_id);
  return json({ ok: true });
};
