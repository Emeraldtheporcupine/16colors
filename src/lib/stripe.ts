import { timingSafeEqual } from './r2';

const API = 'https://api.stripe.com/v1';

function auth(secret: string) {
  return { authorization: `Bearer ${secret}` };
}

export interface CheckoutItem {
  name: string;
  unitAmountCents: number;
  quantity: number;
}

/** Create a Stripe Checkout Session; returns the hosted checkout URL. */
export async function createCheckoutSession(
  env: Env,
  opts: {
    items: CheckoutItem[];
    orderId: number;
    customerEmail?: string;
    successUrl: string;
    cancelUrl: string;
  }
): Promise<{ id: string; url: string }> {
  const body = new URLSearchParams();
  body.set('mode', 'payment');
  body.set('success_url', opts.successUrl);
  body.set('cancel_url', opts.cancelUrl);
  body.set('metadata[order_id]', String(opts.orderId));
  if (opts.customerEmail) body.set('customer_email', opts.customerEmail);
  opts.items.forEach((it, i) => {
    body.set(`line_items[${i}][quantity]`, String(it.quantity));
    body.set(`line_items[${i}][price_data][currency]`, 'usd');
    body.set(`line_items[${i}][price_data][unit_amount]`, String(it.unitAmountCents));
    body.set(`line_items[${i}][price_data][product_data][name]`, it.name);
    body.set(`line_items[${i}][price_data][product_data][tax_code]`, 'txcd_10000000');
  });

  const res = await fetch(`${API}/checkout/sessions`, {
    method: 'POST',
    headers: { ...auth(env.STRIPE_SECRET_KEY), 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = (await res.json()) as { id?: string; url?: string; error?: { message: string } };
  if (!res.ok || !data.id || !data.url) {
    throw new Error(`stripe: ${data.error?.message ?? res.status}`);
  }
  return { id: data.id, url: data.url };
}

/**
 * Verify a Stripe webhook signature (v1 scheme) with WebCrypto.
 * Returns the parsed event or null if the signature is invalid.
 */
export async function verifyWebhook(
  payload: string,
  sigHeader: string | null,
  secret: string
): Promise<Record<string, any> | null> {
  if (!sigHeader) return null;
  const parts = Object.fromEntries(
    sigHeader.split(',').map((kv) => kv.split('=', 2) as [string, string])
  );
  const ts = parts['t'];
  const v1 = parts['v1'];
  if (!ts || !v1) return null;
  // reject events older than 5 minutes
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return null;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ts}.${payload}`));
  const expected = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!timingSafeEqual(expected, v1)) return null;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}
