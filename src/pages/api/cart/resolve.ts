import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json } from '../../../lib/auth';

const Body = z.object({
  items: z.array(z.object({ type: z.enum(['album', 'track']), id: z.number().int().positive() })),
});

/** Turns cart item ids into display names + authoritative prices. */
export const POST: APIRoute = async ({ request, locals }) => {
  const db = locals.runtime.env.DB;
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);

  const items = [];
  let total = 0;
  for (const it of parsed.data.items) {
    if (it.type === 'album') {
      const a = await db
        .prepare("SELECT id, title, price_cents FROM albums WHERE id = ? AND is_published = 1 AND is_wip = 0 AND kind != 'singles'")
        .bind(it.id)
        .first<{ id: number; title: string; price_cents: number }>();
      if (a) {
        items.push({ type: 'album', id: a.id, name: `${a.title} — Full Album`, price_cents: a.price_cents });
        total += a.price_cents;
      }
    } else {
      const t = await db
        .prepare(
          `SELECT t.id, t.title, t.price_cents, a.title AS album_title
           FROM tracks t JOIN albums a ON a.id = t.album_id
           WHERE t.id = ? AND t.status = 'ready' AND a.is_published = 1`
        )
        .bind(it.id)
        .first<{ id: number; title: string; price_cents: number; album_title: string }>();
      if (t) {
        items.push({ type: 'track', id: t.id, name: t.title, album_title: t.album_title, price_cents: t.price_cents });
        total += t.price_cents;
      }
    }
  }
  return json({ items, total_cents: total });
};
