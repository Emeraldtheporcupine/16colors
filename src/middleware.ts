import { defineMiddleware } from 'astro:middleware';
import { getUser } from './lib/auth';

/** Loads the session user into locals on every request. */
export const onRequest = defineMiddleware(async (context, next) => {
  const env = context.locals.runtime?.env;
  context.locals.user = env ? await getUser(context.request, env.DB) : null;
  return next();
});
