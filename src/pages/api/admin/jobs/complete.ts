import type { APIRoute } from 'astro';
import { z } from 'zod';
import { json } from '../../../../lib/auth';
import { hmacSha256Hex, timingSafeEqual } from '../../../../lib/r2';

const Body = z.object({
  job_id: z.number().int().positive(),
  track_id: z.number().int().positive(),
  job_token: z.string(),
  status: z.enum(['done', 'failed']),
  duration_s: z.number().optional(),
  error: z.string().optional(),
});

/**
 * Callback hit by the GitHub Action when transcoding finishes.
 * Auth = HMAC token the Worker itself generated at dispatch time
 * (stateless: sig = HMAC(secret, "job:{id}:track:{tid}")).
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);
  const d = parsed.data;

  const expected = await hmacSha256Hex(env.JOB_CALLBACK_SECRET, `job:${d.job_id}:track:${d.track_id}`);
  if (!timingSafeEqual(expected, d.job_token)) return json({ error: 'bad token' }, 403);

  const job = await env.DB.prepare('SELECT status FROM jobs WHERE id = ? AND track_id = ?').bind(d.job_id, d.track_id).first<{ status: string }>();
  if (!job) return json({ error: 'unknown job' }, 404);

  if (d.status === 'done') {
    await env.DB.batch([
      env.DB.prepare("UPDATE jobs SET status = 'done', updated_at = datetime('now') WHERE id = ?").bind(d.job_id),
      env.DB.prepare(
        `UPDATE tracks SET status = 'ready', error = NULL,
           ready_at = datetime('now'),
           flac_key = 'flac/' || id || '.flac',
           mp3_key = 'mp3/' || id || '.mp3',
           preview_key = 'previews/' || id || '.mp3',
           duration_s = COALESCE(?, duration_s)
         WHERE id = ?`
      ).bind(d.duration_s ?? null, d.track_id),
    ]);
  } else {
    await env.DB.batch([
      env.DB.prepare("UPDATE jobs SET status = 'failed', detail = ?, updated_at = datetime('now') WHERE id = ?").bind(d.error ?? 'unknown', d.job_id),
      env.DB.prepare("UPDATE tracks SET status = 'failed', error = ? WHERE id = ?").bind(d.error ?? 'transcode failed', d.track_id),
    ]);
  }
  return json({ ok: true });
};
