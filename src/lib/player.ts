// Global preview player: one shared <audio>, sticky now-playing bar,
// play/pause toggling on every .pl[data-preview] button.

const audio = () => document.getElementById('np-audio') as HTMLAudioElement | null;
const bar = () => document.getElementById('np');
const barBtn = () => document.getElementById('np-toggle');
const barTitle = () => document.getElementById('np-title');
const barBuy = () => document.getElementById('np-buy') as HTMLAnchorElement | null;

let currentBtn: HTMLButtonElement | null = null;
let currentTrackId: number | null = null;

type State = 'paused' | 'playing' | 'loading';

/** Reset every preview button, then mark the active one. */
function setStates(state: State) {
  document
    .querySelectorAll<HTMLButtonElement>('[data-preview]')
    .forEach((b) => b.setAttribute('data-state', 'paused'));
  currentBtn?.setAttribute('data-state', state);
  barBtn()?.setAttribute('data-state', state);
}

document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-preview]');
  const isBarToggle = !!(e.target as HTMLElement).closest('#np-toggle');
  if (!btn && !isBarToggle) return;

  const el = audio();
  if (!el) return;

  if (isBarToggle) {
    el.paused ? el.play() : el.pause();
    return;
  }
  if (!btn) return;

  if (btn === currentBtn) {
    el.paused ? el.play() : el.pause();
    return;
  }

  // new track — hard-stop the old one first
  el.pause();
  el.currentTime = 0;
  currentBtn = btn;
  currentTrackId = Number(btn.dataset.trackId) || null;
  setStates('loading');
  el.src = btn.dataset.preview!;
  el.play().catch(() => setStates('paused'));
  bar()?.classList.add('on');
  if (barTitle()) barTitle()!.textContent = btn.dataset.title ?? '';
  const buy = barBuy();
  if (buy && currentTrackId) {
    buy.style.display = '';
    buy.setAttribute('data-cart-add', `track:${currentTrackId}`);
    buy.textContent = btn.dataset.price ?? 'Buy';
  }
});

// keep button states in sync with the element
document.addEventListener('DOMContentLoaded', () => {
  const el = audio();
  if (!el) return;
  el.addEventListener('playing', () => setStates('playing'));
  el.addEventListener('pause', () => setStates('paused'));
  el.addEventListener('ended', () => setStates('paused'));
});
