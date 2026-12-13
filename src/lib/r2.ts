import { AwsClient } from 'aws4fetch';

const R2_HOST = (accountId: string) => `${accountId}.r2.cloudflarestorage.com`;

function client(env: Env): AwsClient {
  return new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: 's3',
    region: 'auto',
  });
}

/** Presigned PUT URL so the browser can upload a big file straight to R2. */
export async function presignPut(
  env: Env,
  bucket: string,
  key: string,
  expiresIn = 900
): Promise<string> {
  const url = new URL(`https://${R2_HOST(env.R2_ACCOUNT_ID)}/${bucket}/${key}`);
  url.searchParams.set('X-Amz-Expires', String(expiresIn));
  const signed = await client(env).sign(url, { method: 'PUT', aws: { signQuery: true } });
  return signed.url.toString();
}

/** HMAC-SHA256 hex of a string — used for the GHA job-complete callback. */
export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}
