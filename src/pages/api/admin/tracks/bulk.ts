import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../../lib/auth';
import { albumLocked, syncAlbumPrice } from '../../../../lib/catalog';

const BulkIn = z.object({
  album_id: z.number().int().positive(),
  titles: z.array(z.string().min(1)).min(1).max(100),
});

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = BulkIn.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);
  const { album_id, titles } = parsed.data;

  const album = await env.DB.prepare('SELECT id FROM albums WHERE id = ?').bind(album_id).first();
  if (!album) return json({ error: 'album not found' }, 404);
  if (await albumLocked(env.DB, album_id)) {
    return json({ error: 'album is locked — a customer bought it, so no new songs can be added' }, 400);
  }

  const max = await env.DB
    .prepare('SELECT COALESCE(MAX(track_no), 0) m FROM tracks WHERE album_id = ?')
    .bind(album_id)
    .first<{ m: number }>();

  const results = await env.DB.batch(
    titles.map((title, i) =>
      env.DB
        .prepare('INSERT INTO tracks (album_id, track_no, title, price_cents) VALUES (?, ?, ?, ?)')
        .bind(album_id, (max?.m ?? 0) + i + 1, title, 99)
    )
  );
  await syncAlbumPrice(env.DB, album_id);
  return json({ ids: results.map((r) => Number(r.meta.last_row_id)) }, 201);
};
