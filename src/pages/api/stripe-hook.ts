import type { APIRoute } from 'astro';
import { json } from '../../lib/auth';
import { verifyWebhook } from '../../lib/stripe';

/**
 * Stripe webhook. On checkout.session.completed:
 * mark the order paid and grant entitlements for every item.
 * Idempotent via orders.stripe_session_id UNIQUE + status check.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const payload = await request.text();
  const event = await verifyWebhook(
    payload,
    request.headers.get('stripe-signature'),
    env.STRIPE_WEBHOOK_SECRET
  );
  if (!event) return json({ error: 'bad signature' }, 400);

  if (event.type !== 'checkout.session.completed') return json({ ok: true, ignored: event.type });

  const session = event.data?.object as { id?: string; metadata?: { order_id?: string } };
  const orderId = Number(session?.metadata?.order_id);
  if (!orderId) return json({ error: 'no order_id' }, 400);

  const order = await env.DB
    .prepare('SELECT id, user_id, status FROM orders WHERE id = ? AND stripe_session_id = ?')
    .bind(orderId, session.id)
    .first<{ id: number; user_id: number; status: string }>();
  if (!order) return json({ error: 'unknown order' }, 404);
  if (order.status === 'paid') return json({ ok: true, already: true });

  const { results: items } = await env.DB
    .prepare('SELECT item_type, album_id, track_id FROM order_items WHERE order_id = ?')
    .bind(orderId)
    .all<{ item_type: string; album_id: number | null; track_id: number | null }>();

  const batch = [
    env.DB.prepare("UPDATE orders SET status = 'paid' WHERE id = ?").bind(orderId),
    ...items.map((it) =>
      env.DB.prepare('INSERT INTO entitlements (user_id, album_id, track_id, order_id) VALUES (?, ?, ?, ?)').bind(
        order.user_id,
        it.item_type === 'album' ? it.album_id : null,
        it.item_type === 'track' ? it.track_id : null,
        orderId
      )
    ),
  ];
  await env.DB.batch(batch);
  return json({ ok: true, granted: items.length });
};
