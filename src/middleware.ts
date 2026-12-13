import { defineMiddleware } from 'astro:middleware';
import { getUser } from './lib/auth';

/** Loads the session user into locals on every request; redirects www to apex. */
export const onRequest = defineMiddleware(async (context, next) => {
  const url = new URL(context.request.url);
  if (url.hostname === 'www.16colors.com') {
    url.hostname = '16colors.com';
    return context.redirect(url.toString(), 301);
  }
  const env = context.locals.runtime?.env;
  context.locals.user = env ? await getUser(context.request, env.DB) : null;
  return next();
});
