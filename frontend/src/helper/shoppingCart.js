export const CART_CHANGE_EVENT = 'shopping-cart-changed';
export const CART_CHECKOUT_SAVED_EVENT = 'web-cart-checkout-saved';
export const CART_KEY = 'lufera-shopping-cart';
const keyFor = (entry) => `${entry.kind}:${entry.filename}`;
export function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((e) => e && ['packages', 'products'].includes(e.kind) && typeof e.filename === 'string' && e.filename && Number.isInteger(e.selected) && e.selected >= 0)
      .filter((e, i, all) => all.findIndex((other) => keyFor(other) === keyFor(e)) === i) : [];
  } catch { return []; }
}
export function saveCart(entries) {
  try { localStorage.setItem(CART_KEY, JSON.stringify(entries)); window.dispatchEvent(new Event(CART_CHANGE_EVENT)); } catch { /* Storage may be disabled; keep the cart usable. */ }
}

export function restoreAccountCart(userId, items) {
  const ownerKey = `${CART_KEY}-owner`;
  const owner = localStorage.getItem(ownerKey);
  const local = !owner ? readCart() : [];
  const merged = new Map(items.map((item) => [keyFor(item), item]));
  local.forEach((item) => merged.set(keyFor(item), item));
  localStorage.setItem(ownerKey, String(userId));
  saveCart([...merged.values()]);
}
