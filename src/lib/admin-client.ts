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

/**
 * Autosave for edit-forms: saves ~800ms after typing pauses, immediately
 * on select/checkbox change and on blur. Enter already submits forms
 * with a submit control, so it saves too.
 */
export function autosave(formSel: string, delay = 800): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let target: HTMLFormElement | undefined;
  const submit = (f: HTMLFormElement) => {
    clearTimeout(timer);
    timer = undefined;
    f.requestSubmit();
  };

  document.addEventListener('input', (e) => {
    const el = e.target as HTMLElement;
    const form = el.closest?.(formSel) as HTMLFormElement | null;
    if (!form || !el.matches('input, textarea')) return;
    target = form;
    clearTimeout(timer);
    timer = setTimeout(() => submit(target!), delay);
  });

  document.addEventListener('change', (e) => {
    const el = e.target as HTMLElement;
    const form = el.closest?.(formSel) as HTMLFormElement | null;
    if (form && el.matches('select, input[type="checkbox"]')) submit(form);
  });

  document.addEventListener('focusout', (e) => {
    const el = e.target as HTMLElement;
    const form = el.closest?.(formSel) as HTMLFormElement | null;
    if (form && el.matches('input, select, textarea')) submit(form);
  });
}

/**
 * Grip-drag reordering for rows marked with a .grip handle and data-rid.
 * On drop, posts the new id order to the endpoint.
 */
export function dragReorder(opts: {
  endpoint: string;
  payload?: (ids: number[]) => Record<string, unknown>;
  after?: (ids: number[]) => void;
}): void {
  let dragRow: HTMLElement | null = null;
  const rows = () => [...document.querySelectorAll<HTMLElement>('.tr[data-rid]')];

  document.addEventListener('dragstart', (e) => {
    const t = e.target as HTMLElement;
    if (!t.closest?.('.grip')) return;
    dragRow = t.closest<HTMLElement>('.tr[data-rid]');
    dragRow?.classList.add('dragging');
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });

  document.addEventListener('dragover', (e) => {
    if (!dragRow) return;
    const row = (e.target as HTMLElement).closest?.('.tr[data-rid]') as HTMLElement | null;
    if (!row || row === dragRow) return;
    e.preventDefault();
    for (const r of rows()) r.classList.remove('drop-before', 'drop-after');
    const rect = row.getBoundingClientRect();
    row.classList.add(e.clientY < rect.top + rect.height / 2 ? 'drop-before' : 'drop-after');
  });

  document.addEventListener('drop', async (e) => {
    if (!dragRow) return;
    const row = (e.target as HTMLElement).closest?.('.tr[data-rid]') as HTMLElement | null;
    if (!row || row === dragRow) return;
    e.preventDefault();
    const rect = row.getBoundingClientRect();
    const parent = row.parentNode;
    if (!parent) return;
    if (e.clientY < rect.top + rect.height / 2) parent.insertBefore(dragRow, row);
    else parent.insertBefore(dragRow, row.nextSibling);
    for (const r of rows()) r.classList.remove('drop-before', 'drop-after');
    const ids = rows().map((r) => Number(r.dataset.rid));
    const res = await fetch(opts.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(opts.payload ? opts.payload(ids) : { ids }),
    });
    if (res.ok) opts.after?.(ids);
    else { alert(`Reorder failed: ${((await res.json()) as any).error}`); location.reload(); }
  });

  document.addEventListener('dragend', () => {
    dragRow?.classList.remove('dragging');
    dragRow = null;
    for (const r of rows()) r.classList.remove('drop-before', 'drop-after');
  });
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
