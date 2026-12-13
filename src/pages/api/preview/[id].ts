import type { APIRoute } from 'astro';

/**
 * Public: streams a track's 15s preview MP3 from the private R2 bucket.
 * Falls back to a bundled sample when the seed key 'sample/preview.mp3' isn't in R2 yet (dev).
 */
export const GET: APIRoute = async ({ params, locals }) => {
  const env = locals.runtime.env;
  const track = await env.DB
    .prepare('SELECT preview_key FROM tracks WHERE id = ?')
    .bind(Number(params.id))
    .first<{ preview_key: string | null }>();
  if (!track?.preview_key) return new Response('no preview', { status: 404 });

  const obj = await env.BUCKET.get(track.preview_key);
  if (obj) {
    return new Response(obj.body, {
      headers: {
        'content-type': 'audio/mpeg',
        'cache-control': 'public, max-age=3600',
      },
    });
  }
  if (track.preview_key.startsWith('sample/')) {
    return new Response(null, { status: 302, headers: { location: '/sample-preview.mp3' } });
  }
  return new Response('not found', { status: 404 });
};
