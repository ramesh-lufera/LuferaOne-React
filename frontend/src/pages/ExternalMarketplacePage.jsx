/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Modal } from 'react-bootstrap';
import SignInLayer from '../components/SignInLayer';
import useCompanyBranding from '../helper/useCompanyBranding';
import { getToken } from '../helper/auth';
import { api } from '../services/api';
import './ExternalMarketplacePage.css';

const durationLength = (value) => {
  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)\s*(day|week|month|year)s?$/i);
  if (!match) return Number.POSITIVE_INFINITY;
  return Number(match[1]) * { day: 1, week: 7, month: 30, year: 365 }[match[2].toLowerCase()];
};
const cartPath = (item, type, duration) => {
  const filename = item.page_path.split('/').filter(Boolean).pop();
  const term = type === 'package' ? Math.max(0, item.durations?.findIndex((entry) => entry.duration === duration) ?? 0) : 0;
  return `/cart?${new URLSearchParams({ type, item: filename, term })}`;
};
const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value));

export default function ExternalMarketplacePage() {
  const branding = useCompanyBranding();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [activeSlide, setActiveSlide] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    if (!getToken()) { setSessionChecked(true); return () => controller.abort(); }
    api('/user', { signal: controller.signal }).then(() => { if (!controller.signal.aborted) setSignedIn(true); })
      .catch(() => {}).finally(() => { if (!controller.signal.aborted) setSessionChecked(true); });
    return () => controller.abort();
  }, [location.key]);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api('/external/marketplace', { signal: controller.signal }).then((result) => { if (!controller.signal.aborted) setData(result); }).catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [attempt, signedIn]);
  const slides = data?.banners?.flatMap((banner) => banner.slides) ?? [];
  const index = activeSlide % (slides.length || 1);
  const slide = slides[index];
  useEffect(() => {
    if (!playing || hovered || slides.length < 2 || !signedIn) return undefined;
    const timer = setInterval(() => setActiveSlide((value) => value + 1), 4500);
    return () => clearInterval(timer);
  }, [playing, hovered, slides.length, signedIn]);
  return <div className="external-marketplace">
    <div inert={sessionChecked && !signedIn ? '' : undefined} className={sessionChecked && !signedIn ? 'marketplace-locked' : ''}>
      <header className="marketplace-header"><div className="marketplace-container marketplace-navbar">
        <Link to="/external/marketplace" className="marketplace-brand">{branding.logo_url ? <img src={branding.logo_url} alt="Lufera Infotech" /> : 'Lufera Infotech'}</Link>
        <button className="marketplace-menu-toggle" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>☰</button>
        <nav className={menuOpen ? 'is-open' : ''} aria-label="Main navigation">
          <a target="_blank" rel="noopener noreferrer" href="https://luferatech.com/">Home</a><a target="_blank" rel="noopener noreferrer" href="https://luferatech.com/about/">About</a>
          <details><summary>Products</summary><div>{['One', 'Sheets', 'IDX', 'Cart', 'Web', 'Core'].map((name) => <a key={name} target="_blank" rel="noopener noreferrer" href={`https://${name.toLowerCase()}.luferatech.com/`}>Lufera{name}</a>)}</div></details>
          <a target="_blank" rel="noopener noreferrer" href="https://luferatech.com/contact/">Contact Us</a>
        </nav>
        <div className="marketplace-header-actions">
          <details className="marketplace-notifications"><summary aria-label="Notifications"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" /><path d="M10 21h4" /></svg></summary><div><strong>Notifications</strong><p>Visit your dashboard for account updates.</p><Link to="/">Open dashboard →</Link></div></details>
          <Link className="marketplace-button" to={signedIn ? '/' : '/sign-in?returnTo=%2Fexternal%2Fmarketplace'}>{signedIn ? 'Dashboard' : 'Login'}</Link>
        </div>
      </div></header>
      <main className="marketplace-container">
        <h1 className="visually-hidden">Marketplace</h1>
        {error ? <p role="alert">{error} <button onClick={() => setAttempt((value) => value + 1)}>Try again</button></p> : !data ? <p role="status">Loading marketplace…</p> : <>
          {slide && <section className="marketplace-hero-section" aria-label="Marketplace banners" aria-roledescription="carousel" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
            <div className="marketplace-hero-viewport"><div className="marketplace-hero-track" style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}>
              {slides.map((banner, i) => <div key={i} className={`marketplace-hero hero-variant-${i % 3}`} aria-hidden={i !== index} inert={i !== index ? '' : undefined}>
                <svg className="marketplace-hero-art" viewBox="0 0 1296 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="7" opacity=".10"><circle cx="955" cy="67" r="57" /><path d="m996 109 49 48" strokeLinecap="round" /></g><path d="m875 326 65-50 66 25 65-88 62-35 77-91" fill="none" stroke="currentColor" strokeWidth="5" opacity=".12" /><path d="m1193 83 25 7-17 19" fill="currentColor" opacity=".12" /><g fill="none" stroke="currentColor" opacity=".14"><path d="M48 148h65v-49M319 360v-42h86" /><circle cx="48" cy="148" r="3" fill="currentColor" /><circle cx="113" cy="99" r="3" fill="currentColor" /><circle cx="405" cy="318" r="3" fill="currentColor" /></g><g fill="currentColor" opacity=".12">{[0, 1, 2, 3].flatMap((row) => [0, 1, 2, 3].map((col) => <circle key={`${row}-${col}`} cx={72 + col * 24} cy={294 + row * 24} r="2.5" />))}</g></svg>
                <div className="marketplace-hero-media"><img src={banner.image_url} alt="" /></div>
                <div className="marketplace-hero-copy"><h2>{banner.title}</h2><p>{banner.description}</p><a className="marketplace-button" href={banner.button_link}>{banner.button_text}</a></div>
              </div>)}
            </div></div>
            {slides.length > 1 && <div className="marketplace-hero-controls"><button aria-label="Previous banner" onClick={() => setActiveSlide((value) => (value - 1 + slides.length) % slides.length)}>‹</button><div className="marketplace-hero-pagination">{slides.map((_, i) => <button key={i} className={i === index ? 'active' : ''} aria-label={`Go to banner ${i + 1}`} aria-current={i === index ? 'true' : undefined} onClick={() => setActiveSlide(i)} />)}<button className="marketplace-play" aria-label={playing ? 'Pause slideshow' : 'Play slideshow'} onClick={() => setPlaying(!playing)}><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">{playing ? <><rect x="3" y="3" width="4" height="10" rx="1" /><rect x="9" y="3" width="4" height="10" rx="1" /></> : <path d="M5 2.5v11L13 8Z" />}</svg></button><span className="visually-hidden" aria-live="polite">{index + 1} / {slides.length}</span></div><button aria-label="Next banner" onClick={() => setActiveSlide((value) => (value + 1) % slides.length)}>›</button></div>}
          </section>}
          <div id="marketplace-products">{data.sliders?.map((category) => <CategorySection key={category.id} category={category} />)}</div>
          {!data.sliders?.length && !slides.length && <p>No marketplace items available.</p>}
        </>}
      </main>
      <footer className="marketplace-footer marketplace-container"><p>© {new Date().getFullYear()} Lufera Infotech</p><nav aria-label="Legal links"><Link to="/privacy-policy">Privacy Policy</Link><Link to="/terms-condition">Terms and Conditions</Link></nav></footer>
    </div>
    <Modal show={sessionChecked && !signedIn} backdrop="static" keyboard={false} centered scrollable size="xl" className="marketplace-sign-in" aria-label="Sign in to marketplace"><Modal.Body><SignInLayer returnPath="/external/marketplace" onAuthenticated={() => setSignedIn(true)} /></Modal.Body></Modal>
  </div>;
}

function CategorySection({ category }) {
  const track = useRef(null);
  const [duration, setDuration] = useState('');
  const items = category.items ?? [];
  const featuredLayout = category.type === 'product' && Number(category.slider) === 3;
  const compactLayout = category.type === 'product' && Number(category.slider) === 2;
  const headerNavigation = featuredLayout || compactLayout;
  const durations = [...new Set(items.flatMap((item) => (item.durations ?? []).map((entry) => entry.duration)))].sort((a, b) => durationLength(a) - durationLength(b) || String(a).localeCompare(String(b), undefined, { numeric: true }));
  const selectedDuration = durations.includes(duration) ? duration : durations[0];
  const visibleItems = category.type === 'package'
    ? items.filter((item) => item.durations?.some((entry) => entry.duration === selectedDuration))
    : items;
  useEffect(() => {
    if (track.current) track.current.scrollLeft = 0;
  }, [selectedDuration]);
  useEffect(() => {
    const element = track.current;
    if (!element || category.type !== 'package') return undefined;
    const updateArrowPosition = () => {
      if (element.querySelector('[data-expanded="true"]')) return;
      const height = element.getBoundingClientRect().height;
      if (height) element.parentElement.style.setProperty('--marketplace-arrow-center', `${element.offsetTop + height / 2}px`);
    };
    updateArrowPosition();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(updateArrowPosition);
    observer.observe(element);
    return () => observer.disconnect();
  }, [category.type, selectedDuration, visibleItems.length]);
  const scroll = (direction) => {
    const element = track.current;
    if (!element) return;
    const card = element.firstElementChild;
    const step = card ? card.getBoundingClientRect().width + parseFloat(getComputedStyle(element).columnGap || '0') : element.clientWidth;
    element.scrollBy({ left: direction * step, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  return <section className={`marketplace-category marketplace-layout-${category.type === 'package' ? 'package' : category.slider || 1}`} aria-label={category.category_name}>
    <div className="marketplace-category-intro"><h3><Link to={category.page_path}>{category.category_name}</Link></h3><div className="marketplace-decoration" aria-hidden="true"><span /><i /><i /><i /><span /></div>
      {category.image_url && <div className="marketplace-category-image"><img src={category.image_url} alt={category.category_name} /></div>}
      <div className="marketplace-category-bottom"><div>{category.description && <>{headerNavigation && <h4 className="marketplace-featured-description-label">Description</h4>}<p>{category.description}</p></>}</div>{headerNavigation && visibleItems.length > 1 && <div className="marketplace-category-arrows"><button aria-label={`Previous ${category.category_name}`} onClick={() => scroll(-1)}>‹</button><button aria-label={`Next ${category.category_name}`} onClick={() => scroll(1)}>›</button></div>}</div>
    </div>
    {durations.length > 1 && <div className="marketplace-duration-tabs" role="group" aria-label={`${category.category_name} duration`}>{durations.map((value) => <button key={value} aria-pressed={value === selectedDuration} onClick={() => setDuration(value)}>{value}</button>)}</div>}
    <div className="marketplace-catalog-slider">{!headerNavigation && visibleItems.length > (category.type === 'package' ? 3 : 1) && <div className="marketplace-category-arrows"><button aria-label={`Previous ${category.category_name}`} onClick={() => scroll(-1)}>←</button><button aria-label={`Next ${category.category_name}`} onClick={() => scroll(1)}>›</button></div>}
    <div className="marketplace-catalog-track" ref={track} tabIndex={visibleItems.length ? 0 : undefined} aria-label={`${category.category_name} items`}>
      {visibleItems.map((item, index) => category.type === 'package' ? <PricingCard key={item.id} item={item} duration={selectedDuration} highlighted={index % 3 === 1} /> : <CatalogCard key={item.id} item={item} duration={selectedDuration} categoryName={category.category_name} featured={featuredLayout} compact={compactLayout} />)}
    </div>
    </div>
    {!visibleItems.length && <p className="marketplace-category-empty">{category.requires_login ? 'Sign in to explore this category.' : 'No items available in this category yet.'}</p>}
  </section>;
}

function CatalogCard({ item, duration, categoryName, featured, compact }) {
  if (compact) return <CompactProductCard item={item} />;
  if (featured) return <FeaturedProductCard item={item} categoryName={categoryName} />;
  const variant = item.durations?.find((entry) => entry.duration === duration);
  const price = item.type === 'package' ? variant?.price : item.price;
  const oldPrice = item.type === 'package' ? variant?.preview_price : item.preview_price;
  const unavailable = item.type === 'package' && !variant && !item.pricing_locked;
  return <article className="marketplace-catalog-card">
    {item.type !== 'package' && <img className="marketplace-card-image" src={item.banner_url || item.image_url} alt="" loading="lazy" />}
    <div className="marketplace-card-content">
      {item.type !== 'package' && <img className="marketplace-card-thumb" src={item.image_url} alt="" loading="lazy" />}
      <div><h3><Link to={item.page_path}>{item.type === 'package' ? item.title : item.name}</Link></h3><p>{item.type === 'package' ? item.subtitle : item.short_description}</p>
      {item.pricing_locked ? <p>Sign in to view pricing</p> : unavailable ? <p>Unavailable for {duration}</p> : price != null && <div className="marketplace-price">{oldPrice != null && oldPrice !== '' && <del>{money(oldPrice)}</del>}<strong className="marketplace-current-price">{money(price)}</strong>{variant && <span> / {variant.duration}</span>}</div>}
      <div className="marketplace-card-actions"><Link className="marketplace-button" to={item.page_path}>View More</Link><a className="marketplace-button marketplace-button-outline" href={`mailto:info@luferatech.com?subject=${encodeURIComponent(`Purchase enquiry: ${item.name}${variant ? ` (${variant.duration})` : ''}`)}`}>Enquire Now</a></div>
      {item.type === 'package' ? <ul>{item.inclusions?.slice(0, 5).map((feature, i) => <li key={i}>✓ {feature}</li>)}</ul> : <p className="marketplace-card-meta">{categoryName}{item.tags && ` · ${item.tags}`}</p>}
      </div>
    </div>
  </article>;
}

function PricingCard({ item, duration, highlighted }) {
  const [expanded, setExpanded] = useState(false);
  const variant = item.durations?.find((entry) => entry.duration === duration);
  const features = [
    ...(item.inclusions ?? []).map((text) => ({ text, included: true })),
    ...(item.exclusions ?? []).map((text) => ({ text, included: false })),
  ];
  const period = variant?.duration?.replace(/^1\s+/, '').replace(/^(\d+\s+)?([a-z])/, (_, prefix = '', first) => prefix + first.toUpperCase());
  const price = (value) => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return <article className={`marketplace-catalog-card marketplace-pricing-card${highlighted ? ' is-highlighted' : ''}`} data-expanded={expanded}>
    <h3>{item.title || item.name}</h3>
    <p className="marketplace-plan-subtitle">{item.subtitle}</p>
    <div className="marketplace-plan-price">
      {item.pricing_locked ? <p>Sign in to view pricing</p> : !variant ? <p>Unavailable for {duration}</p> : <>
        <div className="marketplace-plan-old-price">{variant.preview_price != null && variant.preview_price !== '' && <del>₹{price(variant.preview_price)}</del>}</div>
        <div className="marketplace-plan-price-row"><strong className="marketplace-current-price">₹ {price(variant.price)}</strong><span>/{period}</span></div>
      </>}
    </div>
    <Link className="marketplace-choose-plan" to={cartPath(item, 'package', duration)}>Choose Package <span aria-hidden="true"><i className="fa-solid fa-arrow-up-right-from-square" /></span></Link>
    <ul className="marketplace-plan-features">{(expanded ? features : features.slice(0, 5)).map((feature, index) => <li key={index}><span className={`marketplace-plan-check${feature.included ? '' : ' is-excluded'}`} aria-label={feature.included ? 'Included' : 'Excluded'}><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{feature.included ? <path d="m4 8 2.5 2.5L12 5" /> : <path d="m5 5 6 6m0-6-6 6" />}</svg></span><span>{feature.text}</span></li>)}</ul>
    <button type="button" className="marketplace-plan-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show Less' : 'Show More'}</button>
  </article>;
}

function FeaturedProductCard({ item, categoryName }) {
  return <article className="marketplace-catalog-card marketplace-featured-product">
    <img className="marketplace-card-image" src={item.image_url || item.banner_url} alt={item.name} loading="lazy" />
    <div className="marketplace-card-content"><div>
      <h3><Link to={item.page_path}>{item.name}</Link></h3>
      {item.pricing_locked ? <p>Sign in to view pricing</p> : <div className="marketplace-featured-price"><strong className="marketplace-current-price">{money(item.price)}</strong>{item.preview_price != null && item.preview_price !== '' && <del>{money(item.preview_price)}</del>}</div>}
      <p className="marketplace-featured-summary">{item.short_description}</p>
      <div className="marketplace-product-meta"><strong>Category :</strong><span>{categoryName}</span></div>
      <div className="marketplace-product-meta"><strong>Tags :</strong><span>{item.tags || '—'}</span></div>
      <div className="marketplace-card-actions"><Link className="marketplace-button" to={cartPath(item, 'product')}>Buy Now</Link><Link className="marketplace-button" to={item.page_path}>View More</Link></div>
    </div></div>
  </article>;
}

function CompactProductCard({ item }) {
  const price = (value) => Number(value).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
  return <article className="marketplace-catalog-card marketplace-compact-product">
    <img className="marketplace-card-image" src={item.image_url || item.banner_url} alt={item.name} loading="lazy" />
    <div className="marketplace-card-content"><div>
      <h3><Link to={item.page_path}>{item.name}</Link></h3>
      <p className="marketplace-compact-summary">{item.short_description}</p>
      {item.pricing_locked ? <p>Sign in to view pricing</p> : <div className="marketplace-compact-price"><strong className="marketplace-current-price">{price(item.price)}</strong>{item.preview_price != null && item.preview_price !== '' && <del>{price(item.preview_price)}</del>}</div>}
      <div className="marketplace-card-actions"><Link className="marketplace-button" to={cartPath(item, 'product')}>Buy Now</Link><Link className="marketplace-button" to={item.page_path}>View More</Link></div>
    </div></div>
  </article>;
}
