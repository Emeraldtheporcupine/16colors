import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json, requireAdmin } from '../../../../lib/auth';

const Reorder = z.object({
  ids: z.array(z.number().int().positive()).min(1),
});

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const parsed = Reorder.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);

  await env.DB.batch(
    parsed.data.ids.map((id, i) =>
      env.DB.prepare('UPDATE systems SET sort_order = ? WHERE id = ?').bind(i + 1, id)
    )
  );
  return json({ ok: true });
};
