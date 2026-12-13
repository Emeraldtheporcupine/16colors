import type { APIRoute } from 'astro';

/** Public cover images (cover art is not secret — previews are). */
export const GET: APIRoute = async ({ url, locals }) => {
  const key = url.searchParams.get('key') ?? '';
  // only allow keys inside the covers/ prefix
  if (!/^covers\/[\w./-]+$/.test(key)) return new Response('bad key', { status: 400 });
  const obj = await locals.runtime.env.BUCKET.get(key);
  if (!obj) return new Response('not found', { status: 404 });
  return new Response(obj.body, {
    headers: {
      'content-type': obj.httpMetadata?.contentType ?? 'image/png',
      'cache-control': 'public, max-age=86400',
    },
  });
};
