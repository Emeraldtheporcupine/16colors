import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../lib/auth';
import { presignPut } from '../../../lib/r2';

const Body = z.object({
  kind: z.enum(['flac', 'cover']),
  trackId: z.number().int().positive().optional(),
  albumId: z.number().int().positive().optional(),
  systemId: z.number().int().positive().optional(),
});

/**
 * Returns a presigned R2 PUT URL so the admin browser can upload
 * big FLAC masters (and cover images) directly to the private bucket.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);

  let key: string;
  if (parsed.data.kind === 'flac') {
    if (!parsed.data.trackId) return json({ error: 'trackId required' }, 400);
    key = `incoming/${parsed.data.trackId}.flac`;
  } else if (parsed.data.systemId) {
    key = `covers/system-${parsed.data.systemId}.png`;
  } else {
    if (!parsed.data.albumId) return json({ error: 'albumId or systemId required' }, 400);
    key = `covers/${parsed.data.albumId}.png`;
  }

  try {
    const url = await presignPut(env, 'sixteen-colors', key);
    return json({ url, key });
  } catch (e) {
    return json({ error: `presign failed: ${(e as Error).message}` }, 500);
  }
};
