import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react/dist/iconify.js';
import { CART_CHANGE_EVENT, CART_KEY, readCart } from '../helper/shoppingCart';
import './TopbarCartLink.css';

export default function TopbarCartLink() {
  const [count, setCount] = useState(() => readCart().length);
  useEffect(() => {
    const refresh = () => setCount(readCart().length);
    const storageChanged = (event) => {
      if (event.key === CART_KEY || event.key === null) refresh();
    };
    refresh();
    window.addEventListener(CART_CHANGE_EVENT, refresh);
    window.addEventListener('storage', storageChanged);
    return () => {
      window.removeEventListener(CART_CHANGE_EVENT, refresh);
      window.removeEventListener('storage', storageChanged);
    };
  }, []);
  if (count <= 0) return null;

  return <Link to="/cart" className="topbar-cart-link w-40-px h-40-px bg-neutral-200 rounded-circle d-flex justify-content-center align-items-center" aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`} title="View cart">
    <Icon icon="solar:cart-large-2-outline" className="text-primary-light text-xl" aria-hidden="true" />
    <span className="topbar-cart-count" aria-hidden="true">{count > 99 ? '99+' : count}</span>
  </Link>;
}
