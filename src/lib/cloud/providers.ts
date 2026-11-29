/** Cloud database adapters. Everything goes over plain REST/fetch —
 *  no heavy SDK, works offline-first and inside the PWA. */

export type ProviderId = 'firebase' | 'supabase' | 'rest' | 'mongodb' | 'airtable' | 'jsonbin' | 'none';

export interface CloudConfig {
  provider: ProviderId;
  /* firebase */
  projectId?: string; apiKey?: string; collectionPrefix?: string;
  /* supabase */
  url?: string; anonKey?: string; schema?: string;
  /* generic rest */
  endpoint?: string; token?: string;
  /* mongodb atlas data api */
  dataApiAppId?: string; dataSource?: string; database?: string;
  /* airtable */
  airtableBaseId?: string;
  /* shared */
  deviceId?: string; deviceName?: string;
}

/** Pure config validation — the wizard shows exactly which fields are
 *  missing before it even tries a connection test. */
export function validateConfig(provider: ProviderId, cfg: CloudConfig): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  const need = (v: any, label: string) => { if (!v || !String(v).trim()) missing.push(label); };
  switch (provider) {
    case 'firebase':
      need(cfg.projectId, 'Project ID'); need(cfg.apiKey, 'Web API key'); break;
    case 'supabase':
      need(cfg.url, 'Project URL'); need(cfg.anonKey, 'Anon key');
      if (cfg.url && !/^https:\/\/.+\.supabase\.co/.test(cfg.url.trim())) missing.push('Project URL format (https://xxxx.supabase.co)');
      break;
    case 'rest':
      need(cfg.endpoint, 'Base endpoint');
      if (cfg.endpoint && !/^https?:\/\//.test(cfg.endpoint.trim())) missing.push('Endpoint format (https://…)');
      break;
    case 'mongodb':
      need(cfg.dataApiAppId, 'App ID (Data API)'); need(cfg.apiKey, 'Data API key');
      need(cfg.dataSource, 'Cluster / data source'); need(cfg.database, 'Database name'); break;
    case 'airtable':
      need(cfg.airtableBaseId, 'Base ID'); need(cfg.token, 'Personal access token'); break;
    default:
      missing.push('Provider');
  }
  return { ok: missing.length === 0, missing };
}

export interface PushResult { ok: boolean; count: number; error?: string; code?: string }
export interface PullResult { ok: boolean; rows: any[]; error?: string; code?: string }

export interface Adapter {
  id: ProviderId;
  label: string;
  test(cfg: CloudConfig): Promise<{ ok: boolean; message: string; code?: string }>;
  push(cfg: CloudConfig, table: string, rows: any[]): Promise<PushResult>;
  pull(cfg: CloudConfig, table: string, since: number): Promise<PullResult>;
  ensure?(cfg: CloudConfig, table: string): Promise<boolean>;
}

const clean = (o: any) => JSON.parse(JSON.stringify(o ?? {}));
const err = (e: any) => (e?.message || String(e)).slice(0, 240);

/* ---------------------------------------------------------------- Firebase */
const fsValue = (v: any): any => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsValue) } };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fsValue(x)])) } };
  return { stringValue: String(v) };
};
const fsParse = (f: any): any => {
  if (!f) return null;
  if ('stringValue' in f) return f.stringValue;
  if ('booleanValue' in f) return f.booleanValue;
  if ('integerValue' in f) return +f.integerValue;
  if ('doubleValue' in f) return f.doubleValue;
  if ('nullValue' in f) return null;
  if ('arrayValue' in f) return (f.arrayValue.values || []).map(fsParse);
  if ('mapValue' in f) return Object.fromEntries(Object.entries(f.mapValue.fields || {}).map(([k, v]) => [k, fsParse(v)]));
  return null;
};

const firebase: Adapter = {
  id: 'firebase', label: 'Firebase (Firestore)',
  async test(cfg) {
    if (!cfg.projectId || !cfg.apiKey) return { ok: false, message: 'Project ID aur Web API key dono chahiye', code: 'CONFIG' };
    try {
      const r = await fetch(`https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/${col(cfg, '_ping')}?pageSize=1&key=${cfg.apiKey}`);
      if (r.ok) return { ok: true, message: 'Firestore se connection ban gaya ✅' };
      const j = await r.json().catch(() => ({}));
      return { ok: false, message: j?.error?.message || `HTTP ${r.status}`, code: String(r.status) };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      let n = 0;
      for (const row of rows) {
        const id = String(row.id);
        const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/${col(cfg, table)}/${encodeURIComponent(id)}?key=${cfg.apiKey}`;
        const body = { fields: { data: fsValue(clean(row)), _syncedAt: fsValue(Date.now()), _device: fsValue(cfg.deviceId || '') } };
        const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!r.ok) { const j = await r.json().catch(() => ({})); return { ok: false, count: n, error: j?.error?.message || `HTTP ${r.status}`, code: String(r.status) }; }
        n++;
      }
      return { ok: true, count: n };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/${col(cfg, table)}?pageSize=300&key=${cfg.apiKey}`;
      const r = await fetch(url);
      if (!r.ok) { const j = await r.json().catch(() => ({})); return { ok: false, rows: [], error: j?.error?.message || `HTTP ${r.status}`, code: String(r.status) }; }
      const j = await r.json();
      const rows = (j.documents || [])
        .map((d: any) => ({ row: fsParse(d.fields?.data), at: fsParse(d.fields?._syncedAt) || 0 }))
        .filter((x: any) => x.row && x.at >= since)
        .map((x: any) => x.row);
      return { ok: true, rows };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};
const col = (cfg: CloudConfig, table: string) => `${cfg.collectionPrefix || 'swiftpos'}_${table}`;

/* ---------------------------------------------------------------- Supabase */
const sbHeaders = (cfg: CloudConfig) => ({
  'Content-Type': 'application/json',
  apikey: cfg.anonKey || '',
  Authorization: `Bearer ${cfg.token || cfg.anonKey || ''}`,
  Prefer: 'resolution=merge-duplicates,return=minimal',
});

const supabase: Adapter = {
  id: 'supabase', label: 'Supabase (Postgres)',
  async test(cfg) {
    if (!cfg.url || !cfg.anonKey) return { ok: false, message: 'Project URL aur anon key chahiye', code: 'CONFIG' };
    try {
      const r = await fetch(`${cfg.url.replace(/\/$/, '')}/rest/v1/swiftpos_sync?select=id&limit=1`, { headers: sbHeaders(cfg) });
      if (r.ok) return { ok: true, message: 'Supabase table mil gaya ✅' };
      if (r.status === 404) return { ok: false, message: 'Table `swiftpos_sync` nahi mila — auto-fix se bana sakte hain', code: 'NO_TABLE' };
      const txt = await r.text();
      return { ok: false, message: txt.slice(0, 200) || `HTTP ${r.status}`, code: String(r.status) };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      const payload = rows.map((row) => ({
        id: `${table}:${row.id}`, table_name: table, row_id: String(row.id),
        data: clean(row), updated_at: row.updatedAt || row.ts || Date.now(),
        device_id: cfg.deviceId || '', deleted: !!row._deleted,
      }));
      const r = await fetch(`${cfg.url!.replace(/\/$/, '')}/rest/v1/swiftpos_sync?on_conflict=id`, {
        method: 'POST', headers: sbHeaders(cfg), body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const txt = await r.text();
        return { ok: false, count: 0, error: txt.slice(0, 200) || `HTTP ${r.status}`, code: r.status === 404 ? 'NO_TABLE' : String(r.status) };
      }
      return { ok: true, count: rows.length };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const u = `${cfg.url!.replace(/\/$/, '')}/rest/v1/swiftpos_sync?select=data,updated_at&table_name=eq.${table}&updated_at=gt.${since}&order=updated_at.asc&limit=500`;
      const r = await fetch(u, { headers: { ...sbHeaders(cfg), Prefer: '' } });
      if (!r.ok) return { ok: false, rows: [], error: `HTTP ${r.status}`, code: r.status === 404 ? 'NO_TABLE' : String(r.status) };
      const j = await r.json();
      return { ok: true, rows: (j || []).map((x: any) => x.data) };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/** SQL the user runs once in Supabase (shown in the UI, copy-paste). */
export const SUPABASE_SQL = `create table if not exists swiftpos_sync (
  id text primary key,
  table_name text not null,
  row_id text not null,
  data jsonb not null,
  updated_at bigint not null default 0,
  device_id text,
  deleted boolean default false
);
create index if not exists swiftpos_sync_tbl on swiftpos_sync (table_name, updated_at);
alter table swiftpos_sync enable row level security;
create policy "swiftpos all" on swiftpos_sync for all using (true) with check (true);
-- Live screens (kitchen / TV board) ke liye realtime on:
alter publication supabase_realtime add table swiftpos_sync;`;

/** Firestore security rules — user apne Firebase console → Firestore →
 *  Rules me paste karta hai. Sirf API-key wale test setup ke liye open
 *  rules; production me auth-based rules ki salah tutorial me di hai. */
export const FIREBASE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // SwiftPOS collections (prefix swiftpos_ by default)
    match /swiftpos_{table}/{doc} {
      allow read, write: if true; // TEST setup — production me apne
      // users ke liye Firebase Auth based rules lagayein (tutorial dekhein)
    }
  }
}`;

/* ------------------------------------------------------------ Generic REST */
const rest: Adapter = {
  id: 'rest', label: 'Custom REST / self-hosted API',
  async test(cfg) {
    if (!cfg.endpoint) return { ok: false, message: 'Endpoint URL chahiye', code: 'CONFIG' };
    try {
      const r = await fetch(join(cfg.endpoint, 'ping'), { headers: authH(cfg) });
      return r.ok ? { ok: true, message: 'API ne jawab de diya ✅' } : { ok: false, message: `HTTP ${r.status}`, code: String(r.status) };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      const r = await fetch(join(cfg.endpoint!, table), { method: 'POST', headers: { 'Content-Type': 'application/json', ...authH(cfg) }, body: JSON.stringify({ rows: rows.map(clean), device: cfg.deviceId }) });
      if (!r.ok) return { ok: false, count: 0, error: `HTTP ${r.status}`, code: String(r.status) };
      return { ok: true, count: rows.length };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const r = await fetch(join(cfg.endpoint!, `${table}?since=${since}`), { headers: authH(cfg) });
      if (!r.ok) return { ok: false, rows: [], error: `HTTP ${r.status}`, code: String(r.status) };
      const j = await r.json();
      return { ok: true, rows: Array.isArray(j) ? j : j.rows || [] };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};
const join = (base: string, path: string) => base.replace(/\/$/, '') + '/' + path;
const authH = (cfg: CloudConfig) => (cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {});

/* ------------------------------------------------- MongoDB Atlas Data API */
const mongoBase = (cfg: CloudConfig) =>
  `https://data.mongodb-api.com/app/${cfg.dataApiAppId}/endpoint/data/v1/action`;
const mongoCall = async (cfg: CloudConfig, action: string, body: any) => {
  const r = await fetch(`${mongoBase(cfg)}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-key': cfg.apiKey || '' },
    body: JSON.stringify({ dataSource: cfg.dataSource, database: cfg.database, collection: 'swiftpos_sync', ...body }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
  return j;
};

const mongodb: Adapter = {
  id: 'mongodb', label: 'MongoDB Atlas (Data API)',
  async test(cfg) {
    const v = validateConfig('mongodb', cfg);
    if (!v.ok) return { ok: false, message: `Ye fields chahiye: ${v.missing.join(', ')}`, code: 'CONFIG' };
    try {
      await mongoCall(cfg, 'findOne', { filter: { id: '_ping' } });
      return { ok: true, message: 'MongoDB Atlas se connection ban gaya ✅' };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      let n = 0;
      for (const row of rows) {
        const doc = {
          id: `${table}:${row.id}`, table_name: table, row_id: String(row.id),
          data: clean(row), updated_at: row.updatedAt || row.ts || Date.now(),
          device_id: cfg.deviceId || '', deleted: !!row._deleted,
        };
        await mongoCall(cfg, 'updateOne', {
          filter: { id: doc.id },
          update: { $set: doc },
          upsert: true,
        });
        n++;
      }
      return { ok: true, count: n };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const j = await mongoCall(cfg, 'find', {
        filter: { table_name: table, updated_at: { $gt: since } },
        sort: { updated_at: 1 }, limit: 500,
      });
      return { ok: true, rows: (j.documents || []).map((d: any) => d.data) };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* ---------------------------------------------------------------- Airtable */
const atBase = (cfg: CloudConfig) => `https://api.airtable.com/v0/${cfg.airtableBaseId}/swiftpos_sync`;
const atHeaders = (cfg: CloudConfig) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${cfg.token || ''}`,
});

const airtable: Adapter = {
  id: 'airtable', label: 'Airtable',
  async test(cfg) {
    const v = validateConfig('airtable', cfg);
    if (!v.ok) return { ok: false, message: `Ye fields chahiye: ${v.missing.join(', ')}`, code: 'CONFIG' };
    try {
      const r = await fetch(`${atBase(cfg)}?maxRecords=1`, { headers: atHeaders(cfg) });
      if (r.ok) return { ok: true, message: 'Airtable base mil gaya ✅' };
      if (r.status === 404 || r.status === 422) return { ok: false, message: 'Table `swiftpos_sync` nahi mila — base me is naam ki table banaiye (tutorial)', code: 'NO_TABLE' };
      const j = await r.json().catch(() => ({}));
      return { ok: false, message: j?.error?.message || `HTTP ${r.status}`, code: String(r.status) };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      // Airtable upsert: max 10 records per call.
      for (let i = 0; i < rows.length; i += 10) {
        const slice = rows.slice(i, i + 10);
        const records = slice.map((row) => ({
          fields: {
            id: `${table}:${row.id}`, table_name: table, row_id: String(row.id),
            data: JSON.stringify(clean(row)), updated_at: row.updatedAt || row.ts || Date.now(),
            device_id: cfg.deviceId || '',
          },
        }));
        const r = await fetch(atBase(cfg), {
          method: 'PATCH', headers: atHeaders(cfg),
          body: JSON.stringify({ performUpsert: { fieldsToMergeOn: ['id'] }, records }),
        });
        if (!r.ok) { const j = await r.json().catch(() => ({})); return { ok: false, count: i, error: j?.error?.message || `HTTP ${r.status}`, code: String(r.status) }; }
      }
      return { ok: true, count: rows.length };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const formula = encodeURIComponent(`AND({table_name}='${table}', {updated_at}>${since})`);
      const r = await fetch(`${atBase(cfg)}?filterByFormula=${formula}&sort%5B0%5D%5Bfield%5D=updated_at&sort%5B0%5D%5Bdirection%5D=asc&pageSize=100`, { headers: atHeaders(cfg) });
      if (!r.ok) return { ok: false, rows: [], error: `HTTP ${r.status}`, code: String(r.status) };
      const j = await r.json();
      const rows = (j.records || []).map((rec: any) => {
        try { return JSON.parse(rec.fields?.data || 'null'); } catch { return null; }
      }).filter(Boolean);
      return { ok: true, rows };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* ------------------------------------------------------------------ export */
export const ADAPTERS: Record<Exclude<ProviderId, 'none' | 'jsonbin'>, Adapter> = { firebase, supabase, rest, mongodb, airtable };
export const getAdapter = (id: ProviderId): Adapter | null =>
  id === 'none' || id === 'jsonbin' ? null : ADAPTERS[id];

/** Which providers can push changes the moment they happen (true realtime).
 *  Baaki providers par live screens 3-second polling se chalti hain —
 *  user ko yehi sach tutorial me bataya gaya hai. */
export const REALTIME_PROVIDERS: ProviderId[] = ['supabase'];

export const PROVIDER_INFO: { id: ProviderId; label: string; emoji: string; blurb: string; fields: { key: keyof CloudConfig; label: string; hint?: string; secret?: boolean }[] }[] = [
  {
    id: 'firebase', label: 'Firebase Firestore', emoji: '🔥',
    blurb: 'Google ka free-tier realtime DB. Sirf Project ID + Web API key chahiye.',
    fields: [
      { key: 'projectId', label: 'Project ID', hint: 'Firebase console → Project settings' },
      { key: 'apiKey', label: 'Web API key', secret: true },
      { key: 'collectionPrefix', label: 'Collection prefix', hint: 'default: swiftpos' },
    ],
  },
  {
    id: 'supabase', label: 'Supabase', emoji: '⚡',
    blurb: 'Postgres + REST. Ek table banaiye (SQL neeche diya hai) aur chalu.',
    fields: [
      { key: 'url', label: 'Project URL', hint: 'https://xxxx.supabase.co' },
      { key: 'anonKey', label: 'Anon / service key', secret: true },
    ],
  },
  {
    id: 'rest', label: 'Custom REST API', emoji: '🛠️',
    blurb: 'Apna server / MySQL / Mongo — POST /:table aur GET /:table?since=… bas.',
    fields: [
      { key: 'endpoint', label: 'Base endpoint', hint: 'https://api.mysite.com/sync' },
      { key: 'token', label: 'Bearer token', secret: true },
    ],
  },
  {
    id: 'mongodb', label: 'MongoDB Atlas', emoji: '🍃',
    blurb: 'Atlas ka free cluster + Data API. Koi server nahi chahiye.',
    fields: [
      { key: 'dataApiAppId', label: 'App ID', hint: 'Atlas → Data API → App ID (data-xxxxx)' },
      { key: 'apiKey', label: 'Data API key', secret: true },
      { key: 'dataSource', label: 'Cluster name', hint: 'jaise Cluster0' },
      { key: 'database', label: 'Database name', hint: 'jaise swiftpos' },
    ],
  },
  {
    id: 'airtable', label: 'Airtable', emoji: '🗂️',
    blurb: 'Spreadsheet jaisa database. Base me `swiftpos_sync` table banaiye.',
    fields: [
      { key: 'airtableBaseId', label: 'Base ID', hint: 'appXXXXXXXXXXXXXX — base ke URL me milta hai' },
      { key: 'token', label: 'Personal access token', secret: true },
    ],
  },
];
