import type { APIRoute } from 'astro';
import { json, requireAdmin } from '../../../../../lib/auth';
import { hmacSha256Hex } from '../../../../../lib/r2';

/**
 * Queue a transcode job for a track whose FLAC is already in R2 at
 * incoming/{trackId}.flac. Creates a jobs row, then fires a GitHub
 * repository_dispatch which runs .github/workflows/transcode.yml.
 */
export const POST: APIRoute = async ({ params, request, locals }) => {
  const env = locals.runtime.env;
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const trackId = Number(params.id);
  const track = await env.DB.prepare('SELECT id, status FROM tracks WHERE id = ?').bind(trackId).first<{ id: number; status: string }>();
  if (!track) return json({ error: 'track not found' }, 404);

  // verify the FLAC actually landed in R2
  const head = await env.BUCKET.head(`incoming/${trackId}.flac`);
  if (!head) return json({ error: 'no FLAC uploaded yet (incoming/' + trackId + '.flac missing)' }, 400);

  const job = await env.DB
    .prepare("INSERT INTO jobs (track_id, type, status) VALUES (?, 'transcode', 'queued')")
    .bind(trackId)
    .run();
  const jobId = Number(job.meta.last_row_id);
  await env.DB.prepare("UPDATE tracks SET status = 'processing', error = NULL WHERE id = ?").bind(trackId).run();

  const token = await hmacSha256Hex(env.JOB_CALLBACK_SECRET, `job:${jobId}:track:${trackId}`);

  const res = await fetch(`https://api.github.com/repos/${env.GH_REPO}/dispatches`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.GH_TOKEN}`,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
      'user-agent': 'sixteen-colors-worker',
    },
    body: JSON.stringify({
      event_type: 'transcode',
      client_payload: {
        job_id: jobId,
        track_id: trackId,
        r2_key: `incoming/${trackId}.flac`,
        callback_url: `${env.WORKER_ORIGIN || env.SITE_URL || new URL(request.url).origin}/api/admin/jobs/complete`,
        job_token: token,
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    await env.DB.prepare("UPDATE jobs SET status = 'failed', detail = ? WHERE id = ?").bind(`dispatch ${res.status}: ${text.slice(0, 300)}`, jobId).run();
    await env.DB.prepare("UPDATE tracks SET status = 'failed', error = 'dispatch failed' WHERE id = ?").bind(trackId).run();
    return json({ error: `GitHub dispatch failed (${res.status})` }, 502);
  }

  return json({ ok: true, job_id: jobId });
};
