/** Client-side helpers shared by the admin pages (presign -> R2 PUT -> follow-up call). */

export interface SignedPut {
  url: string;
  key: string;
}

export async function presign(body: Record<string, unknown>): Promise<SignedPut> {
  const res = await fetch('/api/admin/upload-url', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as any;
  if (!res.ok) throw new Error(data.error);
  return data;
}

export async function putFile(url: string, file: File): Promise<void> {
  const put = await fetch(url, { method: 'PUT', body: file, headers: { 'content-type': file.type } });
  if (!put.ok) throw new Error(`R2 PUT ${put.status}`);
}

export async function pollJob(jobId: number, btn: HTMLButtonElement): Promise<void> {
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    const { job } = (await (await fetch(`/api/admin/jobs/${jobId}`)).json()) as any;
    btn.textContent = job.status.toUpperCase();
    if (job.status === 'done' || job.status === 'failed') {
      setTimeout(() => location.reload(), 1200);
      return;
    }
  }
}

/** Pick a FLAC -> presign -> PUT -> dispatch transcode -> poll job status. */
export function uploadFlac(btn: HTMLButtonElement, input: HTMLInputElement, trackId: number): void {
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      btn.disabled = true;
      btn.textContent = 'SIGNING…';
      const statusEl = btn.closest('.tr')?.querySelector('[data-status]');
      if (statusEl) statusEl.innerHTML = 'status: <b>processing</b>';
      const { url } = await presign({ kind: 'flac', trackId });
      btn.textContent = 'UPLOADING…';
      await putFile(url, file);
      btn.textContent = 'DISPATCHING…';
      const proc = await fetch(`/api/admin/tracks/${trackId}/process`, { method: 'POST' });
      const data = (await proc.json()) as any;
      if (!proc.ok) throw new Error(data.error);
      btn.textContent = 'QUEUED';
      await pollJob(data.job_id, btn);
    } catch (err) {
      btn.textContent = 'FAILED — retry?';
      btn.disabled = false;
      alert((err as Error).message);
    }
  };
  input.click();
}

/** Pick an image -> presign -> PUT -> PATCH the entity's cover_key. */
export function uploadCover(
  btn: HTMLButtonElement,
  input: HTMLInputElement,
  target: { systemId?: number; albumId?: number },
  patchUrl: string,
): void {
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      btn.disabled = true;
      btn.textContent = 'SIGNING…';
      const { url, key } = await presign({ kind: 'cover', ...target });
      btn.textContent = 'UPLOADING…';
      await putFile(url, file);
      const res = await fetch(patchUrl, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cover_key: key }),
      });
      if (!res.ok) throw new Error(((await res.json()) as any).error);
      btn.textContent = 'DONE';
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      btn.textContent = 'FAILED — retry?';
      btn.disabled = false;
      alert((err as Error).message);
    }
  };
  input.click();
}
