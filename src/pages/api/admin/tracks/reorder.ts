import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../../lib/auth';

const Reorder = z.object({
  album_id: z.number().int().positive(),
  ids: z.array(z.number().int().positive()).min(1),
});

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = Reorder.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);
  const { album_id, ids } = parsed.data;

  // UNIQUE(album_id, track_no) means naive renumbering collides mid-batch —
  // pass 1 parks every row at a unique negative, pass 2 assigns finals.
  await env.DB.batch([
    ...ids.map((id, i) =>
      env.DB.prepare('UPDATE tracks SET track_no = ? WHERE id = ? AND album_id = ?').bind(-(i + 1), id, album_id)
    ),
    ...ids.map((id, i) =>
      env.DB.prepare('UPDATE tracks SET track_no = ? WHERE id = ? AND album_id = ?').bind(i + 1, id, album_id)
    ),
  ]);
  return json({ ok: true });
};
