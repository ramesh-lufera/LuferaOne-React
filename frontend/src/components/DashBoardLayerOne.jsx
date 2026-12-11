/* eslint-disable react/prop-types */
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { Icon } from "@iconify/react";
import { Link } from "react-router-dom";
import AuthBrandingImage from "./AuthBrandingImage";
import { ModuleBreadcrumb } from "./ModulePageHeader";
import { useAccessUser } from "../helper/AccessContext";
import { canAccessPath } from "../helper/moduleAccess";
import useActiveCurrency from "../helper/useActiveCurrency";
import useCompanyBranding from "../helper/useCompanyBranding";
import { api } from "../services/api";
import "./DashBoardLayerOne.css";

const Chart = lazy(() => import("react-apexcharts"));
const timeZone = "Asia/Kolkata";
const calendar = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const displayDate = new Intl.DateTimeFormat("en-IN", { timeZone, dateStyle: "medium" });
const abbreviate = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const emptyRows = [];
const defaultTheme = { main: "#376bdd", focus: "#2555bf", text: "#ffffff" };

function relativeLuminance(hex) {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function readableForeground(background, preferred) {
  const surface = relativeLuminance(background);
  const text = relativeLuminance(preferred);
  const contrast = (Math.max(surface, text) + 0.05) / (Math.min(surface, text) + 0.05);
  if (contrast >= 4.5) return preferred;
  return (surface + 0.05) / 0.05 > 1.05 / (surface + 0.05) ? "#000000" : "#ffffff";
}

function useDashboardTheme() {
  const [theme, setTheme] = useState(defaultTheme);
  useLayoutEffect(() => {
    const body = document.body;
    const update = () => {
      const colors = Object.fromEntries(Object.entries(defaultTheme).map(([name, fallback]) => {
        const value = body.style.getPropertyValue(`--module-theme-${name}`).trim();
        return [name, /^#[0-9a-f]{6}$/i.test(value) ? value : fallback];
      }));
      setTheme((previous) => Object.keys(colors).every((name) => previous[name] === colors[name]) ? previous : colors);
    };
    const observer = new MutationObserver(update);
    observer.observe(body, { attributes: true, attributeFilter: ["style"] });
    update();
    return () => observer.disconnect();
  }, []);
  return theme;
}

function dayKey(value) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = Object.fromEntries(calendar.formatToParts(date).map(({ type, value: part }) => [type, part]));
  return [parts.year, parts.month, parts.day].join("-");
}

function shortDate(value) {
  const key = dayKey(value);
  return key ? displayDate.format(new Date(key + "T12:00:00Z")) : "";
}

function subscriptionMoney(order, fallback) {
  const code = order.currency;
  return /^[A-Z]{3}$/.test(code || "")
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: code }).format(Number(order.total))
    : fallback(Number(order.total));
}

function useFeed(path) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ path, failed: true });
      });
    return () => controller.abort();
  }, [path, attempt]);

  const current = path && result?.path === path ? result : null;
  return {
    data: current?.data,
    rows: current?.data?.data ?? emptyRows,
    failed: current?.failed,
    loading: Boolean(path && !current),
    retry: () => {
      setResult(null);
      setAttempt((count) => count + 1);
    },
  };
}

function FeedMessage({ feed, empty }) {
  if (feed.loading) return <p className="ld-note" role="status">Loading…</p>;
  if (feed.failed) return <p className="ld-note" role="status">Data unavailable. <button className="ld-link" type="button" onClick={feed.retry}>Retry</button></p>;
  return empty ? <p className="ld-note">{empty}</p> : null;
}

function PanelTitle({ title, to, children }) {
  const viewAll = to && <Link className="ld-link" to={to} aria-label={`View all ${title.toLowerCase()}`}>View all <Icon icon="lucide:chevron-right" aria-hidden="true" /></Link>;
  return <header className="ld-panel-head">
    <h2>{title}</h2>
    {viewAll && children ? <div className="ld-panel-head-actions">{viewAll}{children}</div> : viewAll || children}
  </header>;
}

function MarketplaceBanner() {
  const { images, site_title: siteTitle } = useCompanyBranding({ includeTitle: true });
  return <section className="ld-banner" aria-labelledby="ld-marketplace-title">
    <div className="ld-brand">
      <div className="ld-brand-illustration">
        <AuthBrandingImage src={images?.site_logo_url} alt={siteTitle ? "" : "Site logo"} className="ld-brand-mark" />
        {siteTitle && <span className="ld-brand-title">{siteTitle}</span>}
      </div>
    </div>
    <div>
      <h2 id="ld-marketplace-title">Discover the Lufera Marketplace</h2>
      <p>Explore powerful SaaS solutions, website development services, and digital tools designed to help businesses automate, grow, and succeed online.</p>
      <div className="ld-banner-actions">
        <Link to="/external/marketplace">Explore Marketplace</Link>
        <Link to="/subscriptions">View Subscriptions</Link>
      </div>
    </div>
  </section>;
}

function TrendingStats({ users, active, showUsers, today }) {
  const month = today.slice(0, 7);
  const [year, monthNumber] = month.split("-").map(Number);
  const previousMonth = dayKey(new Date(Date.UTC(year, monthNumber - 2, 15))).slice(0, 7);
  const monthlyCount = (rows, field, period) => rows.filter((row) => dayKey(row[field]).startsWith(period)).length;
  const newUsers = monthlyCount(users.rows, "created_at", month);
  const newSubscriptions = monthlyCount(active.rows, "starts_at", month);
  const renewalEnd = dayKey(new Date(Date.now() + 30 * 86400000));
  const cards = [
    ...(showUsers ? [{
      label: "New Users", note: "This month", icon: "user-round", tone: "blue",
      value: newUsers, change: newUsers - monthlyCount(users.rows, "created_at", previousMonth), feed: users,
    }] : []),
    {
      label: "New Subscriptions", note: "This month", icon: "box", tone: "teal",
      value: newSubscriptions, change: newSubscriptions - monthlyCount(active.rows, "starts_at", previousMonth), feed: active,
    },
    {
      label: "Upcoming Renewals", note: "Expiring soon", icon: "calendar-days", tone: "gray",
      value: active.rows.filter((plan) => {
        const expiry = dayKey(plan.expires_at);
        return plan.auto_renewal && expiry >= today && expiry <= renewalEnd;
      }).length, feed: active,
    },
  ];

  return <section aria-labelledby="ld-stats-title">
    <h2 id="ld-stats-title" className="ld-section-title">Trending Stats</h2>
    <div className="ld-stats">
      {cards.map(({ label, note, icon, tone, value, change, feed }) => (
        <article className={`ld-stat ld-stat--${tone}`} key={label}>
          <span className="ld-stat-icon"><Icon icon={`lucide:${icon}`} aria-hidden="true" /></span>
          <div>
            <strong>{feed.data ? value : "—"}</strong>
            <h3>{label}</h3>
            <div className="ld-stat-meta">
              {feed.data && feed.data.last_page === 1 && change != null && (
                <span className={`ld-trend${change < 0 ? " ld-trend--down" : ""}`}>
                  <span className="visually-hidden">Change from last month </span>
                  {change >= 0 ? "+" : ""}{change}
                  <Icon icon={change < 0 ? "lucide:arrow-down" : "lucide:arrow-up"} aria-hidden="true" />
                </span>
              )}
              <small>{note}{feed.data?.last_page > 1 ? " · Loaded records" : ""}</small>
            </div>
            <FeedMessage feed={feed} />
          </div>
        </article>
      ))}
    </div>
  </section>;
}

function invoiceSeries(rows, period, today) {
  const prefix = today.slice(0, period === "month" ? 7 : 4);
  const days = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  const labels = period === "month" ? Array.from({ length: days }, (_, index) => String(index + 1)) : months;
  const values = labels.map(() => 0);
  for (const row of rows) {
    const date = dayKey(row.issued_on);
    if (date.startsWith(prefix)) values[Number(date.slice(period === "month" ? 8 : 5, period === "month" ? 10 : 7)) - 1] += Number(row.total_cents) / 100;
  }
  return { labels, values, total: values.reduce((sum, value) => sum + value, 0) };
}

function RevenueChart({ labels, values, money, currency, color }) {
  const daily = labels.length > 12;
  const options = {
    chart: { toolbar: { show: false }, animations: { enabled: false }, fontFamily: "inherit", foreColor: "#64748b" },
    colors: [color],
    dataLabels: { enabled: false },
    grid: { borderColor: "#8295ad35", strokeDashArray: 3, padding: { left: 8, right: 8 } },
    stroke: { curve: "straight", width: 2.5 },
    fill: { type: "gradient", gradient: { opacityFrom: 0.28, opacityTo: 0.03, stops: [0, 100] } },
    xaxis: {
      categories: labels,
      labels: { rotate: 0, style: { fontSize: "10px" }, formatter: (label) => daily && Number(label) % 5 !== 0 && Number(label) !== 1 ? "" : label },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: { min: 0, max: Math.max(...values) === 0 ? 1 : undefined, tickAmount: 4, labels: { style: { fontSize: "10px" }, formatter: (value) => `${currency?.symbol || ""}${abbreviate.format(value)}` } },
    tooltip: { y: { formatter: money } },
  };
  return <div className="ld-chart">
    <Suspense fallback={<p className="ld-note" role="status">Loading chart…</p>}>
      <Chart options={options} series={[{ name: "Invoiced sales", data: values }]} type="area" height="100%" />
    </Suspense>
  </div>;
}

function RevenuePanel({ invoices, money, currency, today, color }) {
  const [period, setPeriod] = useState("year");
  const { labels, values, total } = invoiceSeries(invoices.rows, period, today);

  return <section className="ld-panel ld-growth">
    <PanelTitle title="Orders Growth">
      <select className="ld-select" aria-label="Orders growth period" value={period} onChange={(event) => setPeriod(event.target.value)}>
        <option value="month">Monthly</option>
        <option value="year">Yearly</option>
      </select>
    </PanelTitle>
    <strong className="ld-growth-total">{invoices.data ? money(total) : "—"}</strong>
    {invoices.data?.last_page > 1 && <p className="ld-note">Based on the latest 50 invoices.</p>}
    <FeedMessage feed={invoices} />
    {invoices.data && <RevenueChart labels={labels} values={values} money={money} currency={currency} color={color} />}
  </section>;
}

function BillingStatistics({ invoices, payments, showInvoices, money }) {
  const paid = payments.rows.reduce((sum, payment) => sum + Number(payment.amount_cents) / 100, 0);
  const bars = invoices.rows.slice(0, 7).reverse().map((invoice) => Number(invoice.total_cents));
  const max = Math.max(...bars, 1);
  const amounts = payments.rows.slice(0, 10).reverse().map((payment) => Number(payment.amount_cents));
  const maxPayment = Math.max(...amounts, 1);
  const points = amounts.map((amount, index) => `${index * 160 / Math.max(amounts.length - 1, 1)},${66 - (amount / maxPayment) * 60}`).join(" ");

  return <section className="ld-panel ld-billing-stats">
    <PanelTitle title="Statistics" to={showInvoices ? "/invoice-list" : "/payment-history"} />
    {showInvoices && <div className="ld-stat-line">
      <div><strong>{invoices.data?.total ?? "—"}</strong><small>Total invoices</small></div>
      <div className="ld-mini-bars" aria-hidden="true">
        {bars.map((value, index) => <span key={index} style={{ height: `${Math.max(8, (value / max) * 100)}%` }} />)}
      </div>
    </div>}
    <div className="ld-stat-line">
      <div>
        <strong>{payments.data ? money(paid) : "—"}</strong>
        <small>{payments.data?.last_page > 1 ? "Received in latest 50 payments" : "Payments received"}</small>
      </div>
      {amounts.length > 1 && (
        <svg className="ld-payment-trend" viewBox="0 0 160 70" aria-hidden="true">
          <polygon points={`0,70 ${points} 160,70`} />
          <polyline points={points} />
        </svg>
      )}
    </div>
    <FeedMessage feed={payments} />
  </section>;
}

function RecentOrders({ feeds, invoices, money }) {
  const [status, setStatus] = useState("");
  const loading = feeds.some((feed) => feed.loading);
  const failed = feeds.find((feed) => feed.failed);
  const records = feeds.flatMap((feed) => feed.rows)
    .filter((order) => !order.can_resume && (!status || order.status === status))
    .sort((left, right) => right.id - left.id)
    .slice(0, 7);
  const invoiceById = new Map(invoices.rows.map((invoice) => [invoice.id, invoice]));

  return <section className="ld-panel">
    <PanelTitle title="Recent Orders" to="/subscriptions">
      <select className="ld-select" aria-label="Recent order status" value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="">All orders</option>
        <option value="pending">Pending</option>
        <option value="active">Active</option>
        <option value="inactive">Inactive</option>
      </select>
    </PanelTitle>
    {loading && <p className="ld-note" role="status">Loading orders…</p>}
    {failed && <FeedMessage feed={failed} />}
    {!loading && !failed && !records.length && <p className="ld-note">No orders yet.</p>}
    {records.length > 0 && <div className="ld-table-wrap">
      <table className="ld-table">
        <thead><tr>{["Items", "Amount", "Invoice", "Expires", "Status", "Action"].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{records.map((order) => {
          const customer = invoiceById.get(order.invoice_id)?.customer_name || order.business_name;
          return <tr key={order.id}>
            <td>
              <span className="ld-customer">
                <span className="ld-avatar" aria-hidden="true">{customer?.trim().slice(0, 2).toUpperCase() || <Icon icon="lucide:user-round" />}</span>
                <span><strong>{order.name}</strong>{customer && <small>{customer}</small>}</span>
              </span>
            </td>
            <td>{subscriptionMoney(order, money)}</td>
            <td>{order.invoice_number || order.checkout_reference}</td>
            <td>{shortDate(order.expires_at) || "—"}</td>
            <td><span className={`ld-status ld-status--${order.status}`}>{order.status_label}</span></td>
            <td>
              <div className="ld-order-actions">
                {order.invoice_id && (
                  <Link className="ld-link" to={`/invoice-preview?id=${encodeURIComponent(order.invoice_id)}`} aria-label={`Open invoice for ${order.name}`}>
                    <Icon icon="lucide:file-text" aria-hidden="true" />
                  </Link>
                )}
                <Link className="ld-link" to="/subscriptions" aria-label="Open subscriptions">
                  <Icon icon="lucide:arrow-up-right" aria-hidden="true" />
                </Link>
              </div>
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </section>;
}

function CatalogImage({ item }) {
  const details = useFeed(item.internal ? item.page_path : null);
  const image = item.image_url || details.data?.[item.type]?.[`${item.type}_image_url`];
  return <AuthBrandingImage src={image} alt="" loading="lazy" className="ld-product-image">
    <span className="ld-product-placeholder"><Icon icon="lucide:package" aria-hidden="true" /></span>
  </AuthBrandingImage>;
}

function useDashboardCatalog(feed, user) {
  const featured = (feed.data?.sliders ?? []).filter((category) => category.items.length);
  const needsInventory = Boolean(feed.failed || (feed.data && !featured.length));
  const productsFeed = useFeed(needsInventory && canAccessPath(user, "/products") ? "/products?per_page=10" : null);
  const packagesFeed = useFeed(needsInventory && canAccessPath(user, "/packages") ? "/packages?per_page=10" : null);
  const inventory = [
    { id: "products", category_name: "Products", type: "product", page_path: "/products", items: productsFeed.rows },
    { id: "packages", category_name: "Packages", type: "package", page_path: "/packages", items: packagesFeed.rows },
  ].filter((category) => category.items.length);
  const categories = (featured.length ? featured : inventory).map((category) => ({
    ...category,
    items: category.items.map((item) => ({
      ...item,
      type: category.type,
      category: item.category_name || category.category_name,
      internal: needsInventory,
    })),
  }));

  return {
    categories,
    needsInventory,
    loading: feed.loading || productsFeed.loading || packagesFeed.loading,
    failedFeed: [productsFeed, packagesFeed, feed].find((source) => source.failed),
  };
}

function FeaturedProducts({ catalog, money }) {
  const [categoryId, setCategoryId] = useState(null);
  const { categories, needsInventory, loading, failedFeed } = catalog;
  const selected = categories.find((category) => category.id === categoryId);
  const items = (selected ? [selected] : categories).flatMap((category) => category.items);
  const onlyProducts = categories.every(({ type }) => type === "product");

  return <section className="ld-featured">
    <PanelTitle title={needsInventory && items.length ? "Catalog Highlights" : onlyProducts ? "Featured Products" : "Featured Marketplace"}>
      {categories.length > 0 && <div className="ld-filters" role="group" aria-label="Product category">
        <button type="button" aria-pressed={!selected} onClick={() => setCategoryId(null)}>All</button>
        {categories.map((category) => <button key={category.id} type="button" aria-pressed={selected?.id === category.id} onClick={() => setCategoryId(category.id)}>{category.category_name}</button>)}
      </div>}
    </PanelTitle>
    {!items.length && <div className="ld-panel">
      {loading ? <p className="ld-note" role="status">Loading catalog…</p> : failedFeed ? (
        <FeedMessage feed={failedFeed} />
      ) : <>
        <p className="ld-note">No items are available to feature yet.</p>
        <Link className="ld-link" to="/external/marketplace">Explore Marketplace <Icon icon="lucide:arrow-up-right" aria-hidden="true" /></Link>
      </>}
    </div>}
    {items.length > 0 && <div className="ld-products">
      {items.slice(0, 4).map((product) => <article key={`${product.type}:${product.id}`} className="ld-product">
        <CatalogImage item={product} />
        <div>
          <strong>{product.title || product.name}</strong>
          <small className="ld-product-category"><Icon icon="lucide:tag" aria-hidden="true" /> {product.category}</small>
          {!product.internal && product.price != null && <p className="ld-product-price">
            <span>Price <b>{money(Number(product.price))}</b></span>
            {Number(product.preview_price) > Number(product.price) && <del>{money(Number(product.preview_price))}</del>}
          </p>}
          <div className="ld-product-actions">
            <Link className="ld-product-action ld-product-action--outline" to={product.page_path} aria-label={`Details for ${product.title || product.name}`}>Details</Link>
            {!product.internal && product.type === "product" && !product.pricing_locked && product.price != null && (
              <Link className="ld-product-action" to={`/cart?${new URLSearchParams({ type: "product", item: product.page_path.split("/").filter(Boolean).at(-1), term: "0" })}`} aria-label={`Buy ${product.title || product.name}`}>Buy Now</Link>
            )}
          </div>
        </div>
      </article>)}
    </div>}
  </section>;
}

function FeaturedCategories({ catalog }) {
  const categories = catalog.categories.slice(0, 2);
  return <section className="ld-panel">
    <PanelTitle title="Marketplace Categories" to="/external/marketplace" />
    <div className="ld-collection">
      <span className="ld-stat-icon"><Icon icon="lucide:store" aria-hidden="true" /></span>
      <div><strong>Lufera Marketplace</strong><small>Products and service packages</small></div>
      <Link className="ld-product-action ld-product-action--outline" to="/external/marketplace">Explore</Link>
    </div>
    {categories.length > 0 && <div className="ld-category-grid">
      {categories.map((category) => (
        <Link key={category.id} className="ld-product" to={category.page_path}>
          <CatalogImage item={{ ...category.items[0], image_url: category.image_url || category.items[0].image_url }} />
          <div><strong>{category.category_name}</strong><small>{category.type === "package" ? "Browse packages" : "Browse products"}</small></div>
        </Link>
      ))}
    </div>}
  </section>;
}

function UserPhoto({ user }) {
  const profile = useFeed(`/users/${encodeURIComponent(user.id)}`);
  return (
    <AuthBrandingImage src={profile.data?.user?.profile_image_url} alt="" className="ld-avatar ld-avatar-photo">
      <span className="ld-avatar" aria-hidden="true">
        {(user.name || user.username || "?").trim().slice(0, 2).toUpperCase()}
      </span>
    </AuthBrandingImage>
  );
}

function NewUsers({ feed }) {
  const users = [...feed.rows]
    .sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)) || right.id - left.id)
    .slice(0, 5);

  return <section className="ld-panel">
    <PanelTitle title="New Users" to="/users-list" />
    <FeedMessage feed={feed} empty={users.length ? "" : "No users found."} />
    {feed.data?.last_page > 1 && <p className="ld-note">Newest among the first 50 users in the directory.</p>}
    <ul className="ld-users">
      {users.map((user) => <li key={user.id}>
        <UserPhoto user={user} />
        <div>
          <strong>{user.name || user.username}</strong>
          <small>{user.username ? `@${user.username}` : user.email}</small>
        </div>
        {user.role && <span className="ld-user-role">{user.role.replaceAll("_", " ")}</span>}
      </li>)}
    </ul>
  </section>;
}

export default function DashBoardLayerOne() {
  const user = useAccessUser();
  const username = user?.username?.replace(/^\p{L}/u, (letter) => letter.toUpperCase());
  const theme = useDashboardTheme();
  const showUsers = canAccessPath(user, "/users-list");
  const showInvoices = canAccessPath(user, "/invoice-list");
  const users = useFeed(showUsers ? "/users?per_page=50" : null);
  const invoices = useFeed(showInvoices ? "/invoices?per_page=50" : null);
  const payments = useFeed(canAccessPath(user, "/payment-history") ? "/payments?per_page=50" : null);
  const active = useFeed("/subscriptions?status=active&per_page=50");
  const pending = useFeed("/subscriptions?status=pending&per_page=50");
  const inactive = useFeed("/subscriptions?status=inactive&per_page=50");
  const marketplace = useFeed("/external/marketplace");
  const catalog = useDashboardCatalog(marketplace, user);
  const { currency, money, error, retry: retryCurrency } = useActiveCurrency();
  const today = dayKey(new Date());

  return <div className="lufera-dashboard" style={{
    "--ld-on-main": readableForeground(theme.main, theme.text),
    "--ld-on-focus": readableForeground(theme.focus, theme.text),
  }}>
    <header className="ld-page-head">
      <h1>Hello{username && ` ${username}`}!</h1>
      <ModuleBreadcrumb title="Overview" />
    </header>
    {error && <p className="ld-note" role="status">Currency unavailable. <button className="ld-link" type="button" onClick={retryCurrency}>Retry</button></p>}
    <div className="ld-layout">
      <div className="ld-main">
        <MarketplaceBanner />
        <TrendingStats users={users} active={active} showUsers={showUsers} today={today} />
        <FeaturedProducts catalog={catalog} money={money} />
        <RecentOrders feeds={[active, pending, inactive]} invoices={invoices} money={money} />
      </div>
      <div className="ld-rail">
        {showInvoices && <RevenuePanel invoices={invoices} money={money} currency={currency} today={today} color={theme.main} />}
        <BillingStatistics invoices={invoices} payments={payments} showInvoices={showInvoices} money={money} />
        <FeaturedCategories catalog={catalog} />
        {showUsers && <NewUsers feed={users} />}
      </div>
    </div>
  </div>;
}
