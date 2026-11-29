#!/usr/bin/env node
/**
 * SwiftPOS Pro — REST bridge (Node.js, zero dependencies, Node 18+).
 * Default storage: ek JSON file (chhoti dukaan ke liye kaafi).
 * MySQL/PostgreSQL chahiye to `store` object ki jagah apni query layer
 * lagao — interface sirf do kaam hai: upsert(rows) aur since(table, ms).
 *
 * Chalana:
 *   BRIDGE_TOKEN=mera-secret node bridge.js        # port 8787
 *   PORT=9000 BRIDGE_TOKEN=... node bridge.js
 *
 * Endpoints: GET /ping · POST /:table · GET /:table?since=<ms>
 * Poora spec: docs/DATABASE.md
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8787;
const TOKEN = process.env.BRIDGE_TOKEN || '';
const FILE = process.env.BRIDGE_FILE || path.join(__dirname, 'swiftpos-data.json');

if (!TOKEN) { console.error('BRIDGE_TOKEN env zaroori hai'); process.exit(1); }

let data = {};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { data = {}; }
const save = () => fs.writeFileSync(FILE, JSON.stringify(data));

const store = {
  upsert(table, rows, device) {
    const tbl = (data[table] = data[table] || {});
    let n = 0;
    for (const row of rows) {
      if (!row || row.id == null) continue;
      tbl[`${table}:${row.id}`] = {
        id: `${table}:${row.id}`, table_name: table, row_id: String(row.id),
        data: row, updated_at: row.updatedAt || row.ts || Date.now(),
        device_id: device || '', deleted: !!row._deleted,
      };
      n++;
    }
    save();
    return n;
  },
  // Pagination contract: { rows, cursor, hasMore } — cursor = aakhri row ka
  // updated_at; client hasMore jab tak true hai, cursor se aage pull karta
  // rahta hai. Ek pull me PAGE se zyada rows kabhi mat do.
  since(table, ms) {
    const PAGE = 500;
    const tbl = data[table] || {};
    const all = Object.values(tbl)
      .filter((r) => r.updated_at > ms)
      .sort((a, b) => a.updated_at - b.updated_at);
    const page = all.slice(0, PAGE);
    return {
      rows: page.map((r) => r.data),
      cursor: page.length ? page[page.length - 1].updated_at : ms,
      hasMore: all.length > PAGE,
    };
  },
};

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if ((req.headers.authorization || '') !== `Bearer ${TOKEN}`) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'unauthorized' }));
  }
  const url = new URL(req.url, 'http://x');
  const table = url.pathname.replace(/\//g, '');
  const json = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

  if (table === 'ping') return json(200, { ok: true });
  if (!/^[A-Za-z0-9_]+$/.test(table)) return json(400, { error: 'bad table' });

  if (req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const count = store.upsert(table, parsed.rows || [], parsed.device);
        json(200, { ok: true, count });
      } catch (e) { json(400, { error: String(e) }); }
    });
    return;
  }
  if (req.method === 'GET') return json(200, store.since(table, +(url.searchParams.get('since') || 0)));
  return json(405, { error: 'method not allowed' });
});

server.listen(PORT, () => console.log(`SwiftPOS bridge chal raha hai → http://0.0.0.0:${PORT}/sync`));
