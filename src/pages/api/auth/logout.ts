import type { APIRoute } from 'astro';
import { clearSessionCookie, destroySession, json } from '../../../lib/auth';

export const POST: APIRoute = async ({ request, locals }) => {
  await destroySession(request, locals.runtime.env.DB);
  return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie() });
};
