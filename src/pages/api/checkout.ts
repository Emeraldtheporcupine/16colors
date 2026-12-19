import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireUser } from '../../lib/auth';
import { createCheckoutSession, type CheckoutItem } from '../../lib/stripe';

const Body = z.object({
  items: z
    .array(z.object({ type: z.enum(['album', 'track']), id: z.number().int().positive() }))
    .min(1)
    .max(50),
});

/**
 * Creates an order + Stripe Checkout Session from the client's cart.
 * Prices always come from D1 — the client never sets them.
 */
export const POST: APIRoute = async ({ request, locals, url }) => {
  const env = locals.runtime.env;
  // Checkout gate: while CHECKOUT_GATE is set, only requests carrying
  // ?gate=<value> may create sessions. Unset it entirely when live.
  if (env.CHECKOUT_GATE && url.searchParams.get('gate') !== env.CHECKOUT_GATE) {
    return json({ error: 'checkout not open yet' }, 403);
  }
  const user = await requireUser(request, env);
  if (user instanceof Response) return user;

  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);

  // Resolve items against the DB (published + ready only)
  const lineItems: CheckoutItem[] = [];
  const orderRows: { item_type: string; album_id: number | null; track_id: number | null; price_cents: number }[] = [];
  for (const it of parsed.data.items) {
    if (it.type === 'album') {
      const a = await env.DB
        .prepare("SELECT id, title, price_cents FROM albums WHERE id = ? AND is_published = 1 AND is_wip = 0 AND kind != 'singles'")
        .bind(it.id)
        .first<{ id: number; title: string; price_cents: number }>();
      if (a) {
        lineItems.push({ name: `${a.title} — Full Album (FLAC + MP3)`, unitAmountCents: a.price_cents, quantity: 1 });
        orderRows.push({ item_type: 'album', album_id: a.id, track_id: null, price_cents: a.price_cents });
      }
    } else {
      const t = await env.DB
        .prepare(
          `SELECT t.id, t.title, t.price_cents, a.title AS album_title
           FROM tracks t JOIN albums a ON a.id = t.album_id
           WHERE t.id = ? AND t.status = 'ready' AND a.is_published = 1`
        )
        .bind(it.id)
        .first<{ id: number; title: string; price_cents: number; album_title: string }>();
      if (t) {
        lineItems.push({ name: `${t.album_title} — ${t.title} (FLAC + MP3)`, unitAmountCents: t.price_cents, quantity: 1 });
        orderRows.push({ item_type: 'track', album_id: null, track_id: t.id, price_cents: t.price_cents });
      }
    }
  }
  if (!orderRows.length) return json({ error: 'cart has no purchasable items' }, 400);

  // Skip already-owned items? For v1: allow repurchase harmlessly (entitlement insert is idempotent-ish).
  const total = orderRows.reduce((s, r) => s + r.price_cents, 0);
  if (total <= 0) return json({ error: 'empty order' }, 400);

  const order = await env.DB
    .prepare('INSERT INTO orders (user_id, total_cents) VALUES (?, ?)')
    .bind(user.id, total)
    .run();
  const orderId = Number(order.meta.last_row_id);
  for (const r of orderRows) {
    await env.DB
      .prepare('INSERT INTO order_items (order_id, item_type, album_id, track_id, price_cents) VALUES (?, ?, ?, ?, ?)')
      .bind(orderId, r.item_type, r.album_id, r.track_id, r.price_cents)
      .run();
  }

  const base = env.SITE_URL || new URL(request.url).origin;
  try {
    const session = await createCheckoutSession(env, {
      items: lineItems,
      orderId,
      customerEmail: user.email,
      successUrl: `${base}/checkout/success`,
      cancelUrl: `${base}/checkout/cancel`,
    });
    await env.DB
      .prepare('UPDATE orders SET stripe_session_id = ? WHERE id = ?')
      .bind(session.id, orderId)
      .run();
    return json({ url: session.url });
  } catch (e) {
    await env.DB.prepare("UPDATE orders SET status = 'failed' WHERE id = ?").bind(orderId).run();
    return json({ error: (e as Error).message }, 502);
  }
};
