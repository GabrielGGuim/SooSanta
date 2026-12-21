const metaEl = typeof document !== 'undefined' && document.querySelector('meta[name="analytics-endpoint"]');
const META_ENDPOINT = metaEl && metaEl.content ? metaEl.content.trim() : '';
const ENV_ENDPOINT = (import.meta.env && import.meta.env.VITE_ANALYTICS_URL) || '';
const ENDPOINT = (ENV_ENDPOINT || META_ENDPOINT).trim();

const events = [];
const queue = [];
const firedOnce = new Set();
let flushing = false;
let flushTimer = null;

function randomId() {
  try {
    if (crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
  } catch (_) {}
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
function getStored(key, storageName) {
  try {
    const st = window[storageName];
    let v = st.getItem(key);
    if (!v) { v = randomId(); st.setItem(key, v); }
    return v;
  } catch (_) { return randomId(); }
}
const visitorId = getStored('soo_vid', 'localStorage');
const sessionId = getStored('soo_sid', 'sessionStorage');

function scheduleFlush(ms = 250) {
  if (!ENDPOINT || flushTimer) return;
  flushTimer = setTimeout(() => { flushTimer = null; flush(); }, ms);
}

function flush(useBeacon = false) {
  if (!ENDPOINT || flushing || !queue.length) return;
  const batch = queue.slice(0, 50);
  if (useBeacon && navigator.sendBeacon) {
    try {
      const ok = navigator.sendBeacon(ENDPOINT, new Blob([JSON.stringify({ events: batch })], { type: 'application/json' }));
      if (ok) { queue.splice(0, batch.length); return; }
    } catch (_) {}
  }
  flushing = true;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 30000) : null;
  fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events: batch }),
    keepalive: true,
    signal: ctrl ? ctrl.signal : undefined
  }).then(res => {
    if (!res.ok && res.status !== 204) throw new Error(`analytics ${res.status}`);
    queue.splice(0, batch.length);
  }).catch(() => {
    if (queue.length) scheduleFlush(4000);
  }).finally(() => {
    if (timer) clearTimeout(timer);
    flushing = false;
    if (queue.length) scheduleFlush(300);
  });
}

export function initAnalytics() {
  window.__analyticsEvents = events;
  trackEvent('page_view', { path: location.pathname, ref: document.referrer || '' }, { once: false });
  window.addEventListener('pagehide', () => flush(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });
}

export function trackEvent(name, params = {}, { once = true } = {}) {
  if (once && firedOnce.has(name)) return false;
  if (once) firedOnce.add(name);
  events.push({ name, params, time: Date.now() });
  queue.push({ name, params, ts: Date.now(), visitorId, sessionId });
  if (queue.length > 200) queue.splice(0, queue.length - 200);
  scheduleFlush();
  return true;
}

export function getAnalyticsInfo() {
  return { endpoint: ENDPOINT || null, visitorId, events };
}
