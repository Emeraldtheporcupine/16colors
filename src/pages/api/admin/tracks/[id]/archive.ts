import type { APIRoute } from 'astro';
import { json, requireAdmin } from '../../../../../lib/auth';
import { syncAlbumPrice } from '../../../../../lib/catalog';

/**
 * Toggle a track between ready and archived.
 * Archiving hides it from the store (listings, checkout, previews)
 * but buyers keep entitlements + downloads; the album price re-syncs.
 */
export const POST: APIRoute = async ({ params, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const id = Number(params.id);
  const t = await env.DB
    .prepare('SELECT id, album_id, status FROM tracks WHERE id = ?')
    .bind(id)
    .first<{ id: number; album_id: number; status: string }>();
  if (!t) return json({ error: 'track not found' }, 404);

  if (t.status === 'archived') {
    // restore to the end of the list
    const max = await env.DB
      .prepare("SELECT COALESCE(MAX(track_no), 0) m FROM tracks WHERE album_id = ? AND status != 'archived'")
      .bind(t.album_id)
      .first<{ m: number }>();
    await env.DB
      .prepare("UPDATE tracks SET status = 'ready', track_no = ? WHERE id = ?")
      .bind((max?.m ?? 0) + 1, id)
      .run();
  } else if (t.status === 'ready') {
    // park archived + remaining rows at unique negatives (UNIQUE(album_id,
    // track_no)), then assign compacted finals — same two-phase as reorder.
    const rest = await env.DB
      .prepare("SELECT id FROM tracks WHERE album_id = ? AND status != 'archived' AND id != ? ORDER BY track_no")
      .bind(t.album_id, id)
      .all<{ id: number }>();
    const ids = rest.results.map((r) => r.id);
    await env.DB.batch([
      env.DB.prepare("UPDATE tracks SET status = 'archived', track_no = ? WHERE id = ?").bind(-id, id),
      ...ids.map((rid) => env.DB.prepare('UPDATE tracks SET track_no = -id WHERE id = ?').bind(rid)),
      ...ids.map((rid, i) => env.DB.prepare('UPDATE tracks SET track_no = ? WHERE id = ?').bind(i + 1, rid)),
    ]);
  } else {
    return json({ error: `can't archive a track that's ${t.status}` }, 400);
  }

  await syncAlbumPrice(env.DB, t.album_id);
  return json({ ok: true });
};
