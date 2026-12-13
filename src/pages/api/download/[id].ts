import type { APIRoute } from 'astro';
import { getUser } from '../../../lib/auth';
import { ownsTrack } from '../../../lib/catalog';

/**
 * Gated download: requires sign-in + an entitlement for this track
 * (or its album). Streams the file from private R2 through the Worker,
 * so every request is re-authenticated — no shareable URLs.
 */
export const GET: APIRoute = async ({ params, url, request, locals }) => {
  const env = locals.runtime.env;
  const user = await getUser(request, env.DB);
  if (!user) return new Response('sign-in required', { status: 401 });

  const trackId = Number(params.id);
  if (!trackId || !(await ownsTrack(env.DB, user.id, trackId))) {
    return new Response('not purchased', { status: 403 });
  }

  const format = url.searchParams.get('format') === 'flac' ? 'flac' : 'mp3';
  const track = await env.DB
    .prepare(
      `SELECT t.title, t.track_no, t.flac_key, t.mp3_key, a.slug AS album_slug
       FROM tracks t JOIN albums a ON a.id = t.album_id WHERE t.id = ?`
    )
    .bind(trackId)
    .first<{ title: string; track_no: number; flac_key: string | null; mp3_key: string | null; album_slug: string }>();
  if (!track) return new Response('not found', { status: 404 });

  const key = format === 'flac' ? track.flac_key : track.mp3_key;
  if (!key) return new Response(`${format.toUpperCase()} not available`, { status: 404 });

  const obj = await env.BUCKET.get(key);
  if (!obj) return new Response('file missing', { status: 404 });

  const fname = `${track.album_slug}-${String(track.track_no).padStart(2, '0')}-${track.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${format}`;
  return new Response(obj.body, {
    headers: {
      'content-type': format === 'flac' ? 'audio/flac' : 'audio/mpeg',
      'content-disposition': `attachment; filename="${fname}"`,
      'cache-control': 'private, no-store',
    },
  });
};
