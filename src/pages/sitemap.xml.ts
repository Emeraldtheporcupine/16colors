import type { APIRoute } from 'astro';
import { listAlbums, listSystems } from '../lib/catalog';

export const GET: APIRoute = async ({ locals, request }) => {
  const origin = new URL(request.url).origin;
  const [systems, albums] = await Promise.all([
    listSystems(locals.runtime.env.DB),
    listAlbums(locals.runtime.env.DB),
  ]);
  const urls = ['/', '/new', '/license', ...systems.map((s) => `/system/${s.slug}`), ...albums.map((a) => `/album/${a.slug}`)];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${origin}${u}</loc></url>`)
    .join('\n')}\n</urlset>`;
  return new Response(body, { headers: { 'content-type': 'application/xml' } });
};
