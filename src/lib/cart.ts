// Client-side cart (localStorage). Server re-prices everything at checkout.

export interface CartEntry {
  type: 'album' | 'track';
  id: number;
}

const KEY = 's16_cart';

export function getCart(): CartEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setCart(items: CartEntry[]) {
  localStorage.setItem(KEY, JSON.stringify(items));
  updateCount();
}

export function addToCart(entry: CartEntry): boolean {
  const items = getCart();
  if (items.some((i) => i.type === entry.type && i.id === entry.id)) return false;
  items.push(entry);
  setCart(items);
  return true;
}

export function removeFromCart(type: string, id: number) {
  setCart(getCart().filter((i) => !(i.type === type && i.id === id)));
}

export function updateCount() {
  const el = document.getElementById('cart-count');
  if (el) el.textContent = String(getCart().length);
}

// Delegated handler for every [data-cart-add="type:id"] button.
document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-cart-add]');
  if (!btn) return;
  const [type, id] = (btn.dataset.cartAdd ?? '').split(':');
  if (!type || !id) return;
  const added = addToCart({ type: type as CartEntry['type'], id: Number(id) });
  const orig = btn.dataset.price ?? btn.textContent ?? '';
  btn.textContent = added ? 'ADDED' : 'IN CART';
  setTimeout(() => (btn.textContent = orig), 1200);
});

updateCount();
