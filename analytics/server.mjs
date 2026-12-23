import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 8787);
const DATABASE_URL = process.env.DATABASE_URL || '';
const STATS_KEY = process.env.STATS_KEY || '';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';
const MAX_BODY = 64 * 1024;
const MAX_BATCH = 50;
const NAME_RE = /^[a-z0-9_]{1,48}$/;

let pool = null;
let memory = [];
let dbReady = false;

const FUNNEL = [
  ['page_view', 'Abriu o site'],
  ['game_started', 'Começou a jogar'],
  ['gift_room_entered', 'Entrou na sala dos presentes'],
  ['gift_found', 'Encontrou o presente'],
  ['gift_opened', 'Abriu o presente'],
  ['video_started', 'Começou o vídeo'],
  ['video_half', 'Chegou à metade do vídeo'],
  ['video_completed', 'Terminou o vídeo']
];
const LABELS = Object.fromEntries(FUNNEL);
LABELS.video_replayed = 'Assistiu de novo';

async function initDb() {
  if (!DATABASE_URL) { dbReady = true; return; }
  const pg = await import('pg');
  pool = new pg.default.Pool({
    connectionString: DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS soo_events (
      id bigserial PRIMARY KEY,
      visitor_id text NOT NULL,
      session_id text,
      name text NOT NULL,
      params jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS soo_events_name_idx ON soo_events (name);
    CREATE INDEX IF NOT EXISTS soo_events_visitor_idx ON soo_events (visitor_id);
  `);
  dbReady = true;
}

function cleanEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim();
  if (!NAME_RE.test(name)) return null;
  const visitorId = String(raw.visitorId || raw.visitor_id || '').slice(0, 80) || 'anon';
  const sessionId = raw.sessionId || raw.session_id ? String(raw.sessionId || raw.session_id).slice(0, 80) : null;
  let params = raw.params && typeof raw.params === 'object' ? raw.params : {};
  try {
    params = JSON.parse(JSON.stringify(params));
    if (JSON.stringify(params).length > 1000) params = {};
  } catch (_) { params = {}; }
  return { name, visitorId, sessionId, params, ts: raw.ts ? new Date(Number(raw.ts)) : new Date() };
}

async function saveEvents(list) {
  if (pool) {
    for (const e of list) {
      await pool.query(
        'INSERT INTO soo_events (visitor_id, session_id, name, params, created_at) VALUES ($1,$2,$3,$4,$5)',
        [e.visitorId, e.sessionId, e.name, e.params, isNaN(e.ts) ? new Date() : e.ts]
      );
    }
  } else {
    for (const e of list) memory.push({ ...e, created_at: isNaN(e.ts) ? new Date() : e.ts });
    if (memory.length > 5000) memory = memory.slice(-5000);
  }
}

async function getStats() {
  if (pool) {
    const totalsRes = await pool.query(
      'SELECT name, COUNT(*)::int AS total, COUNT(DISTINCT visitor_id)::int AS visitors FROM soo_events GROUP BY name'
    );
    const recentRes = await pool.query(
      'SELECT visitor_id, name, params, created_at FROM soo_events ORDER BY id DESC LIMIT 80'
    );
    return { totals: totalsRes.rows, recent: recentRes.rows };
  }
  const totalsMap = {};
  for (const e of memory) {
    const t = (totalsMap[e.name] ||= { name: e.name, total: 0, visitors: new Set() });
    t.total++; t.visitors.add(e.visitorId);
  }
  return {
    totals: Object.values(totalsMap).map(t => ({ name: t.name, total: t.total, visitors: t.visitors.size })),
    recent: memory.slice(-80).reverse().map(e => ({ visitor_id: e.visitorId, name: e.name, params: e.params, created_at: e.created_at }))
  };
}

function json(res, status, data, extra = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extra
  });
  res.end(body);
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Vary', 'Origin');
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtTime(d) {
  try { return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(d)); }
  catch (_) { return String(d); }
}

function renderStats(stats) {
  const byName = Object.fromEntries(stats.totals.map(t => [t.name, t]));
  const visits = byName.page_view?.visitors || 0;
  const steps = FUNNEL.map(([name, label], i) => {
    const row = byName[name] || { total: 0, visitors: 0 };
    const pct = visits > 0 ? Math.round((row.visitors / visits) * 100) : 0;
    return `<div class="step"><div class="num">${row.total}</div><div class="meta"><div class="label">${esc(label)}</div><div class="sub">${row.visitors} pessoa(s) · ${pct}% dos visitantes</div><code>${esc(name)}</code></div></div>`;
  }).join('');
  const replay = byName.video_replayed || { total: 0, visitors: 0 };
  const rows = stats.recent.map(e => `<tr><td>${esc(fmtTime(e.created_at))}</td><td><code>${esc(String(e.visitor_id).slice(0, 8))}</code></td><td>${esc(LABELS[e.name] || e.name)} <code>${esc(e.name)}</code></td><td><code>${esc(JSON.stringify(e.params || {}))}</code></td></tr>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="30"><title>Analytics — Soo's Christmas Gift</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:24px 16px;background:#0c1018;color:#f2ecdf;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
.wrap{max-width:920px;margin:0 auto}h1{font-family:Georgia,serif;font-weight:500;font-size:28px;margin:0 0 4px;color:#ffe2a6}p.sub{color:#a9b1bf;margin:0 0 22px;font-size:13px}
.grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));margin-bottom:26px}
.step{display:flex;gap:14px;align-items:center;padding:14px 16px;border-radius:14px;background:#151b27;border:1px solid #232d40}
.num{font-size:30px;font-weight:700;color:#ffd88f;min-width:54px;text-align:center}
.label{font-weight:600;font-size:15px}.sub{color:#9aa7b8;font-size:12px;margin:2px 0 4px}code{font-size:11px;color:#8fdcb4;background:#0f1a16;padding:2px 5px;border-radius:5px}
h2{font-size:16px;margin:0 0 10px;color:#ffe2a6}.tablebox{overflow-x:auto;background:#151b27;border:1px solid #232d40;border-radius:14px}
table{border-collapse:collapse;width:100%;font-size:12px}th,td{padding:8px 10px;text-align:left;border-bottom:1px solid #222b3b;white-space:nowrap}th{color:#9aa7b8;font-weight:600}td{color:#d8dee8}
.small{color:#8b94a3;font-size:12px;margin-top:16px}
</style></head><body><div class="wrap">
<h1>🎄 Analytics — Soo's Christmas Gift</h1><p class="sub">${visits} visitante(s) únicos · atualiza sozinho a cada 30s · ${esc(fmtTime(new Date()))}</p>
<div class="grid">${steps}<div class="step"><div class="num">${replay.total}</div><div class="meta"><div class="label">Assistiu de novo</div><div class="sub">${replay.visitors} pessoa(s)</div><code>video_replayed</code></div></div></div>
<h2>Eventos recentes</h2><div class="tablebox"><table><thead><tr><th>Quando</th><th>Visitante</th><th>Evento</th><th>Detalhes</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Nenhum evento ainda.</td></tr>'}</tbody></table></div>
<p class="small">Este painel é somente leitura. Os dados ficam no Postgres do Render.</p>
</div></body></html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    cors(res);
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if (url.pathname === '/health') { json(res, 200, { ok: true, db: Boolean(pool), ready: dbReady }); return; }
    if ((url.pathname === '/v1/pulse' || url.pathname === '/api/events') && req.method === 'POST') {
      if (!dbReady) { json(res, 503, { error: 'starting' }); return; }
      let payload;
      try { payload = JSON.parse(await readBody(req)); } catch (_) { json(res, 400, { error: 'invalid json' }); return; }
      const rawList = Array.isArray(payload?.events) ? payload.events : [payload];
      const cleaned = rawList.slice(0, MAX_BATCH).map(cleanEvent).filter(Boolean);
      if (!cleaned.length) { json(res, 400, { error: 'no valid events' }); return; }
      await saveEvents(cleaned);
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    if (url.pathname === '/api/stats' || url.pathname === '/stats') {
      const key = url.searchParams.get('key') || req.headers['x-stats-key'] || '';
      if (!STATS_KEY || key !== STATS_KEY) { json(res, 401, { error: 'unauthorized' }); return; }
      if (!dbReady) { json(res, 503, { error: 'starting' }); return; }
      const stats = await getStats();
      if (url.pathname === '/stats') {
        const html = renderStats(stats);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(html);
      } else {
        json(res, 200, stats);
      }
      return;
    }
    json(res, 404, { error: 'not found' });
  } catch (err) {
    console.error(err);
    try { json(res, 500, { error: 'server error' }); } catch (_) { res.destroy(); }
  }
});

initDb().then(() => {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Soo analytics listening on :${PORT} (db: ${pool ? 'postgres' : 'memory'})`);
  });
}).catch(err => {
  console.error('DB init failed:', err);
  process.exit(1);
});
