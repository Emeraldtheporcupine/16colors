import type { APIRoute } from 'astro';
import { json, requireAdmin } from '../../../../lib/auth';

/** Admin polls this to watch a transcode job. Also sweeps stale jobs. */
export const GET: APIRoute = async ({ params, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  // jobs stuck in processing >30min are presumed dead (GHA never called back)
  await env.DB
    .prepare(
      `UPDATE jobs SET status = 'failed', detail = 'timed out (no callback)', updated_at = datetime('now')
       WHERE status IN ('queued','processing') AND created_at < datetime('now', '-30 minutes')`
    )
    .run();
  await env.DB
    .prepare(
      `UPDATE tracks SET status = 'failed', error = 'transcode timed out'
       WHERE status = 'processing' AND id IN (SELECT track_id FROM jobs WHERE status = 'failed' AND detail LIKE '%timed out%')`
    )
    .run();

  const job = await env.DB
    .prepare('SELECT * FROM jobs WHERE id = ?')
    .bind(Number(params.id))
    .first();
  if (!job) return json({ error: 'not found' }, 404);
  return json({ job });
};
