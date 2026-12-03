const CART_KEY = 'lufera-shopping-cart';
const keyFor = (entry) => `${entry.kind}:${entry.filename}`;
export function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((e) => e && ['packages', 'products'].includes(e.kind) && typeof e.filename === 'string' && e.filename && Number.isInteger(e.selected) && e.selected >= 0)
      .filter((e, i, all) => all.findIndex((other) => keyFor(other) === keyFor(e)) === i) : [];
  } catch { return []; }
}
export function saveCart(entries) {
  try { localStorage.setItem(CART_KEY, JSON.stringify(entries)); } catch { /* Storage may be disabled; keep the cart usable. */ }
}
