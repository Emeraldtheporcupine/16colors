import type { APIRoute } from 'astro';
import { createSession, json, sessionCookie, upsertUser, verifyGoogleCredential } from '../../../lib/auth';
import { z } from 'zod';

const Body = z.object({ credential: z.string().min(10) });

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);
  if (!env.GOOGLE_CLIENT_ID) return json({ error: 'auth not configured' }, 500);

  try {
    const claims = await verifyGoogleCredential(parsed.data.credential, env.GOOGLE_CLIENT_ID);
    const user = await upsertUser(env.DB, claims);
    const token = await createSession(env.DB, user.id);
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie(token) });
  } catch (e) {
    return json({ error: `sign-in failed: ${(e as Error).message}` }, 401);
  }
};
