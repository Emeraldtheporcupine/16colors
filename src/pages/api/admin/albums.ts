import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../lib/auth';

const AlbumIn = z.object({
  system_id: z.number().int().positive(),
  slug: z.string().regex(/^[a-z0-9-]+$/, 'slug: lowercase letters, numbers, dashes'),
  title: z.string().min(1),
  description: z.string().default(''),
  price_cents: z.number().int().min(0),
  cover_class: z.string().regex(/^c[1-6]$/).default('c1'),
  cover_key: z.string().nullable().optional(),
  is_published: z.boolean().default(false),
  kind: z.enum(['game', 'theme']).default('game'),
});

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = AlbumIn.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? 'bad request' }, 400);
  const d = parsed.data;

  try {
    const res = await env.DB
      .prepare(
        `INSERT INTO albums (system_id, slug, title, description, price_cents, cover_class, cover_key, is_published, kind)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(d.system_id, d.slug, d.title, d.description, d.price_cents, d.cover_class, d.cover_key ?? null, d.is_published ? 1 : 0, d.kind)
      .run();
    return json({ id: Number(res.meta.last_row_id) }, 201);
  } catch (e) {
    return json({ error: String((e as Error).message) }, 400);
  }
};
