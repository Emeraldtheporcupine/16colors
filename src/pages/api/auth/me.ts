import type { APIRoute } from 'astro';
import { getUser, json } from '../../../lib/auth';

export const GET: APIRoute = async ({ request, locals }) => {
  const user = await getUser(request, locals.runtime.env.DB);
  return json({ user: user ? { email: user.email, name: user.name, is_admin: !!user.is_admin } : null });
};
