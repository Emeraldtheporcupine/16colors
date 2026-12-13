import type { APIRoute } from 'astro';

/**
 * Public: streams a track's 15s preview MP3 from the private R2 bucket.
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
  return new Response('not found', { status: 404 });
};
