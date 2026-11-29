#!/usr/bin/env node
/**
 * SwiftPOS Pro — Local Server Pack (zero-dependency, Node 18+).
 *
 * Ek hi process do kaam karta hai:
 *  1) Built web app ko statically serve karta hai (SPA fallback + PWA headers),
 *     taaki dukaan ki saari devices sirf local WiFi par app khol saken — internet ZERO.
 *  2) SwiftPOS REST bridge API deta hai (swiftpos_sync model):
 *        GET  /api/ping
 *        POST /api/:table        { rows: [...], device: "..." }
 *        GET  /api/:table?since=<ms>
 *     (Root-level /ping, /:table bhi supported hain — docs/bridge wali shakal.)
 *     App me Cloud → Custom REST choose karke endpoint:
 *        http://<is-PC-ka-IP>:8787/api
 *
 * Data is server ke folder ke BAHAR rehta hai (default: pack folder ke
 * sibling `swiftpos-data/`), taaki naya pack download karke purana replace
 * karne par dukaan ka data na ude. Badalna ho to env SWIFTPOS_DATA_DIR.
 *
 * Optional: SWIFTPOS_TOKEN set karne par API par Bearer token lagega.
 * Port: env PORT (default 8787).
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT || 8787);
const TOKEN = process.env.SWIFTPOS_TOKEN || '';
const APP_DIR = path.join(__dirname, '..', 'app');
const DATA_DIR = process.env.SWIFTPOS_DATA_DIR
  ? path.resolve(process.env.SWIFTPOS_DATA_DIR)
  : path.resolve(__dirname, '..', '..', 'swiftpos-data');
const DATA_FILE = path.join(DATA_DIR, 'swiftpos-data.json');
const LATEST_JSON_URL = process.env.SWIFTPOS_LATEST_URL
  || 'https://github.com/jackbhai/swiftpos-pro/releases/latest/download/latest.json';

let PACK_VERSION = '0.0.0';
try { PACK_VERSION = fs.readFileSync(path.join(__dirname, '..', 'VERSION'), 'utf8').trim(); } catch { /* dev run */ }

/* ------------------------------------------------------------------ store */
fs.mkdirSync(DATA_DIR, { recursive: true });
let data = {};
try { data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { data = {}; }
let saveTimer = null;
const save = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(DATA_FILE, JSON.stringify(data)); } catch (e) { console.error('data save failed:', e.message); }
  }, 150);
};
const store = {
  upsert(table, rows, device) {
    const tbl = (data[table] = data[table] || {});
    let n = 0;
    for (const row of rows || []) {
      if (!row || row.id == null) continue;
      tbl[`${table}:${row.id}`] = {
        id: `${table}:${row.id}`, table_name: table, row_id: String(row.id),
        data: row, updated_at: row.updatedAt || row.ts || Date.now(),
        device_id: device || '', deleted: !!row._deleted,
      };
      n++;
    }
    if (n) save();
    return n;
  },
  since(table, ms) {
    const tbl = data[table] || {};
    return Object.values(tbl)
      .filter((r) => r.updated_at > ms)
      .sort((a, b) => a.updated_at - b.updated_at)
      .slice(0, 500)
      .map((r) => r.data);
  },
};

/* ------------------------------------------------------- update check */
let updateNotice = null; // { version, url } when a newer release exists
const cmpVer = (a, b) => {
  const pa = String(a).replace(/^v/, '').split('.').map(Number);
  const pb = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
  return 0;
};
async function checkUpdate() {
  try {
    const r = await fetch(LATEST_JSON_URL, { redirect: 'follow', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return;
    const j = await r.json();
    if (j && j.version && cmpVer(j.version, PACK_VERSION) > 0) {
      updateNotice = { version: j.version, url: (j.assets && j.assets.server) || j.url || '' };
      console.log(`\n  ⬆ UPDATE uplabdh hai: v${j.version} (aapka: v${PACK_VERSION}) — status page dekho: /__status\n`);
    }
  } catch { /* offline hai to chup — dukaan ka kaam nahi rukta */ }
}

/* ------------------------------------------------------------ static app */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp',
  '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};
function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname).replace(/^\/+/, '');
  if (!rel) rel = 'index.html';
  let file = path.normalize(path.join(APP_DIR, rel));
  if (!file.startsWith(APP_DIR)) { res.writeHead(403); return res.end('forbidden'); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // SPA fallback — par asli asset missing ho to 404 hi sahi (warna SW gadbad)
    if (/\.[a-z0-9]{2,5}$/i.test(rel)) { res.writeHead(404); return res.end('not found'); }
    file = path.join(APP_DIR, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('App abhi pack me nahi hai — pehle build-pack chalao.'); }
  }
  const ext = path.extname(file).toLowerCase();
  const base = path.basename(file);
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
  if (base === 'sw.js' || base === 'index.html' || base === 'manifest.webmanifest') headers['Cache-Control'] = 'no-cache';
  else if (file.includes(`${path.sep}assets${path.sep}`)) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  headers['Content-Length'] = fs.statSync(file).size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

/* ----------------------------------------------------------------- http */
const lanUrls = () => {
  const out = [];
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const i of ifaces || []) if (i.family === 'IPv4' && !i.internal) out.push(`http://${i.address}:${PORT}`);
  }
  return out;
};
const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  const url = new URL(req.url, 'http://x');
  const pathname = url.pathname;

  if (pathname === '/__status') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><meta charset="utf-8"><title>SwiftPOS Server</title>
<body style="font-family:system-ui;background:#0b0b0e;color:#eee;padding:24px;max-width:640px;margin:auto">
<h1>SwiftPOS Pro — Local Server</h1>
<p>Version: <b>v${PACK_VERSION}</b> · Port: <b>${PORT}</b> · Data: <code>${DATA_DIR}</code></p>
${updateNotice ? `<p style="background:#3a2b00;padding:12px;border-radius:8px">⬆ <b>Update uplabdh hai: v${updateNotice.version}</b>${updateNotice.url ? ` — <a style="color:#ffd34d" href="${updateNotice.url}">naya pack download karo</a>` : ''}<br>Pack replace karne par data safe rahega (data is folder ke bahar hai).</p>` : '<p>✅ Koi update nahi — aap latest par ho.</p>'}
<h3>Dukaan ki devices par ye kholo:</h3>
${lanUrls().map((u) => `<p><a style="color:#6ee7ff" href="${u}">${u}</a></p>`).join('')}
<p>App me Cloud sync ke liye endpoint: <code>${(lanUrls()[0] || `http://localhost:${PORT}`)}/api</code> (provider: Custom REST)</p>
</body>`);
  }

  // API: /api/ping, /api/:table  +  root /ping, /:table (bridge-compatible)
  const apiMatch = pathname.match(/^\/(?:api\/)?([A-Za-z0-9_]+)$/);
  const isApi = apiMatch && (pathname.startsWith('/api/') || apiMatch[1] === 'ping' || req.method === 'POST' || url.searchParams.has('since'));
  if (isApi) {
    const table = apiMatch[1];
    if (TOKEN && (req.headers.authorization || '') !== `Bearer ${TOKEN}`) return json(res, 401, { error: 'unauthorized' });
    if (table === 'ping') return json(res, 200, { ok: true, app: 'swiftpos', version: PACK_VERSION });
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const count = store.upsert(table, parsed.rows || [], parsed.device);
          json(res, 200, { ok: true, count });
        } catch (e) { json(res, 400, { error: String(e) }); }
      });
      return;
    }
    if (req.method === 'GET') return json(res, 200, store.since(table, Number(url.searchParams.get('since') || 0)));
    return json(res, 405, { error: 'method not allowed' });
  }

  if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, pathname);
  res.writeHead(405); res.end();
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('──────────────────────────────────────────────────');
  console.log(`  SwiftPOS Pro Local Server  v${PACK_VERSION}`);
  console.log(`  Data folder: ${DATA_DIR}`);
  console.log('  Dukaan ki devices par browser me ye kholo:');
  for (const u of lanUrls()) console.log(`    Billing / koi bhi device: ${u}`);
  console.log(`    Isi PC par:               http://localhost:${PORT}`);
  console.log(`    Server status / update:   http://localhost:${PORT}/__status`);
  console.log('  Band karne ke liye: Ctrl+C');
  console.log('──────────────────────────────────────────────────');
  checkUpdate();
  setInterval(checkUpdate, 6 * 60 * 60 * 1000).unref();
});
