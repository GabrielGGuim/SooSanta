const meta = typeof document !== 'undefined' && document.querySelector('meta[name="ga4-measurement-id"]');
const META_ID = meta && meta.content ? meta.content.trim() : '';
const ENV_ID = (import.meta.env && import.meta.env.VITE_GA4_ID) || '';
const GA4_ID = (ENV_ID || META_ID).trim();
const VALID_ID = /^G-[A-Z0-9]+$/i.test(GA4_ID);
const firedOnce = new Set();
const events = [];

export function initAnalytics() {
  window.__analyticsEvents = events;
  if (window.__analyticsReady || !VALID_ID) return;
  window.__analyticsReady = true;
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA4_ID)}`;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', GA4_ID, { send_page_view: true });
}

export function trackEvent(name, params = {}, { once = true } = {}) {
  if (once && firedOnce.has(name)) return false;
  if (once) firedOnce.add(name);
  const entry = { name, params, time: Math.round(performance.now()) };
  events.push(entry);
  if (typeof window.gtag === 'function') window.gtag('event', name, params);
  return true;
}

export function getAnalyticsInfo() {
  return { id: VALID_ID ? GA4_ID : null, events };
}
