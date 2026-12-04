/** Cloud database adapters. Everything goes over plain REST/fetch —
 * no heavy SDK, works offline-first and inside the PWA. */

export type ProviderId = 'firebase' | 'supabase' | 'rest' | 'mongodb' | 'airtable' | 'jsonbin' | 'none'
  | 'pocketbase' | 'turso' | 'upstash' | 'appwrite' | 'nocodb' | 'baserow';

export interface CloudConfig {
  provider: ProviderId;
  /* firebase */
  projectId?: string; apiKey?: string; collectionPrefix?: string;
  /* supabase */
  url?: string; anonKey?: string; schema?: string;
  /** Dukaan ka GUPT shop-token (sirf Supabase) — sync table ki RLS
   * policy har request me `x-shop-token` header me yahi mangti hai.
   * Ye token dukaan ke apne devices + pairing QR me jata hai, GUEST
   * QR me KABHI NAHI (encodeQrCfg ise jaanboojh kar chhodta hai). */
  shopToken?: string;
  /** Screen token (doosra darja): sirf live orders (+ screens
   * registry) — sales/customers/PIN par isse access NAHI milta.
   * Pairing ke baad screen devices par sirf yahi rakha jata hai. */
  screenToken?: string;
  /* generic rest */
  endpoint?: string; token?: string;
  /* mongodb atlas data api */
  dataApiAppId?: string; dataSource?: string; database?: string;
  /* airtable */
  airtableBaseId?: string;
  /* appwrite / nocodb / baserow (Phase G DB presets) */
  databaseId?: string; collectionId?: string; tableId?: string; ncProjectId?: string;
  /* shared */
  deviceId?: string; deviceName?: string;
}

/** Pure config validation — the wizard shows exactly which fields are
 * missing before it even tries a connection test. */
export function validateConfig(provider: ProviderId, cfg: CloudConfig): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  const need = (v: any, label: string) => { if (!v || !String(v).trim()) missing.push(label); };
  switch (provider) {
    case 'firebase':
      need(cfg.projectId, 'Project ID'); need(cfg.apiKey, 'Web API key'); break;
    case 'supabase':
      need(cfg.url, 'Project URL'); need(cfg.anonKey, 'Anon key');
      if (cfg.url && !/^https:\/\/.+\.supabase\.co/.test(normalizeSbUrl(cfg.url))) missing.push('Project URL format (https://xxxx.supabase.co)');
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
    case 'pocketbase':
      need(cfg.url, 'PocketBase URL');
      if (cfg.url && !/^https?:\/\//.test(cfg.url.trim())) missing.push('URL format (https://…)'); break;
    case 'turso':
      need(cfg.url, 'Database URL (libsql://…)'); need(cfg.token, 'Auth token'); break;
    case 'upstash':
      need(cfg.url, 'Redis REST URL'); need(cfg.token, 'REST token'); break;
    case 'appwrite':
      need(cfg.url, 'API endpoint'); need(cfg.projectId, 'Project ID'); need(cfg.apiKey, 'API key');
      need(cfg.databaseId, 'Database ID'); need(cfg.collectionId, 'Collection ID'); break;
    case 'nocodb':
      need(cfg.endpoint, 'NocoDB URL'); need(cfg.token, 'API token (xc-token)');
      need(cfg.ncProjectId, 'Base / project ID'); need(cfg.tableId, 'swiftpos_sync table ID'); break;
    case 'baserow':
      need(cfg.endpoint, 'Baserow URL'); need(cfg.token, 'Database token'); need(cfg.tableId, 'swiftpos_sync table ID'); break;
    default:
      missing.push('Provider');
  }
  return { ok: missing.length === 0, missing };
}

export interface PushResult { ok: boolean; count: number; error?: string; code?: string }
/** Pull contract (pagination): adapter ek page (max ~500 rows) lautaata hai.
 * `cursor` = is page ki aakhri row ka SERVER-side updated_at — engine use hi
 * save karta hai, device ki ghadi (Date.now) kabhi cursor nahi banti.
 * `hasMore` true ho to engine cursor se aage dobara pull karta hai.
 * Jo provider cursor nahi de sakta, wo sirf rows lautaaye — engine tab
 * rows ke sabse bade rowTime ko cursor maan kar aage badhta hai. */
export interface PullResult { ok: boolean; rows: any[]; cursor?: number; hasMore?: boolean; error?: string; code?: string }

/** Page result banane ka ek sa helper: rows pehle se updated_at ascending
 * hone chahiye; aakhri ka at hi cursor hai. */
const paged = (rows: any[], ats: number[], limit: number): PullResult => ({
  ok: true,
  rows,
  cursor: ats.length ? ats[ats.length - 1] : undefined,
  hasMore: rows.length >= limit,
});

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
      if (r.ok) return { ok: true, message: 'Firestore se connection ban gaya ' };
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
      const docs = j.documents || [];
      const pairs = docs
        .map((d: any) => ({ row: fsParse(d.fields?.data), at: fsParse(d.fields?._syncedAt) || 0 }))
        .filter((x: any) => x.row && (since > 0 ? x.at > since : x.at >= since))
        .sort((a: any, b: any) => a.at - b.at);
      return {
        ok: true, rows: pairs.map((x: any) => x.row),
        cursor: pairs.length ? pairs[pairs.length - 1].at : undefined,
        // Poora page (300 docs) aaya ho to shayad aur bhi hain — engine
        // cursor se aage dobara mangega; cursor na badhe to engine ruk jayega.
        hasMore: docs.length >= 300,
      };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};
const col = (cfg: CloudConfig, table: string) => `${cfg.collectionPrefix || 'swiftpos'}_${table}`;

/* ---------------------------------------------------------------- Supabase */
/* Key ke do roop, aur unka bartav bilkul alag hai (Supabase docs +
 * supabase-js MIGRATION.md se pakka):
 * - Legacy keys (eyJ…): asal JWT hain — apikey + Authorization Bearer
 *   dono me jati hain, pehle ki tarah chalte rahenge.
 * - Nayi keys (sb_publishable_… / sb_secret_…): JWT NAHI hain. Inhe
 *   Authorization Bearer me bhejne par PostgREST inhe JWT samajh kar
 *   verify karta hai aur 401 de deta hai — apikey header sahi hone ke
 *   bawjood. supabase-js khud ab sb_ keys ko Bearer me NAHI bhejta;
 *   gateway apikey-only request svikar karta hai.
 * Isliye niyam: sb_ key sirf `apikey` header me; `Authorization` me sirf
 * asal JWT (legacy key ya user ka access token) jayega. */
const isSbKey = (k?: string) => /^sb_(publishable|secret)_/.test((k || '').trim());
const isJwtKey = (k?: string) => (k || '').trim().startsWith('eyJ');

/** Owner kabhi-kabhi dashboard wala URL (supabase.com/dashboard/project/<ref>)
 * ya /rest/v1/ tak ka path chipka deta hai — dono ko asal project URL
 * (https://<ref>.supabase.co) me badal do, warna har request 404/401 maregi. */
export function normalizeSbUrl(raw?: string): string {
  let u = (raw || '').trim().replace(/\/+$/, '');
  const dash = u.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (dash) return `https://${dash[1]}.supabase.co`;
  u = u.replace(/\/(rest|auth|storage|realtime)\/v\d+$/, '');
  return u.replace(/\/+$/, '');
}
const sbBase = (cfg: CloudConfig) => normalizeSbUrl(cfg.url);
const sbKey = (cfg: CloudConfig) => (cfg.anonKey || '').trim();

const sbHeaders = (cfg: CloudConfig) => {
  const key = sbKey(cfg);
  const bearer = (cfg.token || '').trim() || key;
  const h: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: key,
    Prefer: 'resolution=merge-duplicates,return=minimal',
  };
  // Bearer me sirf JWT — sb_ key kabhi nahi (upar wala note dekho).
  if (isJwtKey(bearer)) h.Authorization = `Bearer ${bearer}`;
  // Dukaan ka gupt token — RLS policy (swiftpos_token_ok) har sync
  // request par yahi jaanchti hai. Guest cfg me ye field hoti hi
  // nahi, isliye guest ke paas ye header kabhi jata hi nahi.
  if (cfg.shopToken) h['x-shop-token'] = cfg.shopToken;
  else if (cfg.screenToken) h['x-screen-token'] = cfg.screenToken;
  return h;
};

/** Naya gupt shop-token banao (32 hex — crypto se, andaz nahi). */
export function generateShopToken(): string {
  try {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  }
}

/** RLS se likhna band hai — iska pakka chinh (Postgres 42501 /
 * "row-level security" wala PostgREST jawab). */
export const sbIsRlsError = (status: number, txt: string) =>
  (status === 401 || status === 403) && /row-level security|42501/i.test(txt || '');

/** Connection test ka dusra hissa: ek khaas PROBE row likh kar turant
 * mita do. SELECT-only test RLS-band project par jhootha pass deta tha
 * (padhna khaali 200, likhna 401) — probe wahi haalat yahi pakad leta
 * hai aur ilaaj (Repair SQL) wala code deta hai. Probe kisi asal table
 * ka data nahi chhedti: uska table_name '__probe__' hai, pull hamesha
 * asal table_name se filter karta hai, aur DELETE best-effort turant
 * chalta hai (delete fail bhi ho to ek bekaar probe row hi bachegi). */
async function sbWriteProbe(cfg: CloudConfig, base: string, authMsg: string): Promise<{ ok: boolean; message: string; code?: string }> {
  const probeId = `__probe__:${cfg.deviceId || 'dev'}:${Date.now()}`;
  const prow = {
    id: probeId, table_name: '__probe__', row_id: probeId,
    data: { probe: true }, updated_at: Date.now(),
    device_id: cfg.deviceId || '', deleted: false,
  };
  let pr: Response;
  try {
    pr = await fetch(`${base}/rest/v1/swiftpos_sync?on_conflict=id`, {
      method: 'POST', headers: sbHeaders(cfg), body: JSON.stringify([prow]),
    });
  } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  if (pr.ok) {
    try {
      await fetch(`${base}/rest/v1/swiftpos_sync?id=eq.${encodeURIComponent(probeId)}`, {
        method: 'DELETE', headers: { ...sbHeaders(cfg), Prefer: 'return=minimal' },
      });
    } catch { /* safai best-effort hai — probe row reh bhi jaye to pull me kabhi nahi aati */ }
    return { ok: true, message: 'Supabase jud gaya — padhna aur likhna dono asal me chal raha hai ' };
  }
  const txt = await pr.text().catch(() => '');
  if (pr.status === 404) {
    if (/42P01|PGRST205|swiftpos_sync/i.test(txt)) {
      return { ok: false, code: 'SETUP', message: 'URL aur key bilkul sahi hain — bas ek kadam baki hai: table `swiftpos_sync` banana hai. App khud table nahi bana sakta (uske liye Supabase ka SQL Editor chahiye) — neeche diya SQL wahan ek baar chalaiye, phir yahan "Phir se test karo" dabaiye.' };
    }
    return { ok: false, message: 'Is URL par Supabase project nahi mila — Project URL dobara check kijiye (Supabase → Settings → API wala).', code: '404' };
  }
  if (sbIsRlsError(pr.status, txt)) {
    return { ok: false, code: 'WRITE_BLOCKED', message: 'URL, key aur table — teeno sahi hain, aur padhna bhi chal raha hai. Par cloud par LIKHNE ki ijazat band hai (Supabase ki RLS policy). Do aam wajah hain: (1) policy nahi lagi — aksar pehle SQL ke beech me ruk jane se; ilaaj: neeche diya poora Repair SQL Supabase → SQL Editor me ek baar chalaiye (data nahi mitega). (2) Dukaan ka shop-token DB me set hai par app me dala hua token usse nahi milta — Cloud page par wahi token daliye jo SQL chalate samay set kiya tha. Phir "Phir se test karo" dabaiye.' };
  }
  if (pr.status === 401 || pr.status === 403) {
    if (/secret api key required/i.test(txt)) {
      return { ok: false, code: 'SERVER', message: 'Supabase server ne is pate par publishable key se jaanch karne se mana kar diya (401) — ye key ki galti nahi hai. Project dashboard me "Active" hai na, dekhiye aur thodi der baad phir test kijiye.' };
    }
    return { ok: false, message: authMsg, code: 'AUTH' };
  }
  if (pr.status === 400) {
    return { ok: false, code: 'SCHEMA', message: 'Table bani hai par uska dhacha (columns) is app ke dhache se nahi milta — isiliye likhna fail ho raha hai. Ilaaj: neeche diya poora Repair SQL Supabase → SQL Editor me ek baar chalaiye — jo columns gayab hain wo jud jayenge, purana data nahi mitega. Phir "Phir se test karo" dabaiye.' };
  }
  return { ok: false, message: txt.slice(0, 200) || `HTTP ${pr.status}`, code: String(pr.status) };
}

const supabase: Adapter = {
  id: 'supabase', label: 'Supabase (Postgres)',
  async test(cfg) {
    if (!cfg.url || !sbKey(cfg)) return { ok: false, message: 'Project URL aur anon key chahiye', code: 'CONFIG' };
    const base = sbBase(cfg);
    // AUTH par owner ko dosh mat do — publishable key sahi hote hue bhi
    // server mana kar sakta hai (project paused ho, ya URL dusre project
    // ka ho). Sandesh wahi do jaanch sujhaye jo asal me kaam ki hain.
    const authMsg = isSbKey(sbKey(cfg))
      ? 'Key Publishable hai, par Supabase server ne mana kar diya (401). Key galat hona zaroori nahi — ye do jaanch kijiye: (1) Supabase dashboard me ye project "Active" hai na? Paused project ki key kaam nahi karti — project kholte hi restore ho jata hai. (2) URL aur key EK HI project ke hain na? Dono Settings → API wale page se dobara copy kijiye. Pakka kijiye key "Publishable" wali hi hai, "Secret" wali nahi.'
      : 'Key sahi nahi hai — Supabase ne mana kar diya. Publishable / anon key dobara copy karke daliye (service_role / Secret wali nahi).';
    try {
      // Key ki parakh SIRF asal table wale pate se hoti hai — REST root
      // (/rest/v1/) se KABHI nahi. Live Supabase project par fetch se
      // sabit (Dec 2026): root pata publishable key par hamesha 401 deta
      // hai — "Secret API key required — Only secret API keys can be used
      // for this endpoint" — sahi key par bhi, kyunki Supabase ne root
      // (OpenAPI) pate ko sirf secret keys ke liye band kar diya hai.
      // Pichla test root ke 401 ko AUTH bana deta tha, isliye owner ki
      // bilkul sahi key "galat" dikhti thi. Table wale pate par wahi key
      // bilkul chalti hai (apikey-only bhi, dono headers ke saath bhi) —
      // isliye teeno haalatein (Connected / SETUP / AUTH) ab table ke
      // jawab se hi banti hain.
      const r = await fetch(`${base}/rest/v1/swiftpos_sync?select=id&limit=1`, { headers: sbHeaders(cfg) });
      if (r.ok) {
        // SELECT pass matlab sirf PADHNA chal raha hai. Sync ko LIKHNA
        // padta hai — aur RLS on hote hue policy gayab ho to PostgREST
        // SELECT par khaali 200 deta hai (koi row dikhti hi nahi) par
        // INSERT par 401 "row-level security" mar deta hai. Owner ke
        // phone par bilkul yahi hua (Dec 2026): test "Connected", sync
        // 0/429, har push fail. Isliye test ab ek chhoti PROBE row likh
        // kar turant mita kar bhi parkhta hai — "Connected" ka matlab
        // ab: padhna + likhna dono asal me chal raha hai. Probe row ka
        // table_name '__probe__' hai — kisi asal table ke pull me wo
        // kabhi nahi aati, aur safai (DELETE) best-effort turant hoti hai.
        return await sbWriteProbe(cfg, base, authMsg);
      }
      const txt = await r.text().catch(() => '');
      if (r.status === 404) {
        // Table gayab ke pakke chinh: Postgres 42P01 / PostgREST PGRST205.
        // Ye "galti" nahi — ek baar ka setup baki hai (code SETUP).
        if (/42P01|PGRST205|swiftpos_sync/i.test(txt)) {
          return { ok: false, code: 'SETUP', message: 'URL aur key bilkul sahi hain — bas ek kadam baki hai: table `swiftpos_sync` banana hai. App khud table nahi bana sakta (uske liye Supabase ka SQL Editor chahiye) — neeche diya SQL wahan ek baar chalaiye, phir yahan "Phir se test karo" dabaiye.' };
        }
        // Table-chinh ke bina 404 = is pate par project hi nahi mila
        // (galat ref/host) — NOTFOUND wali imaandaar haalat.
        return { ok: false, message: 'Is URL par Supabase project nahi mila — Project URL dobara check kijiye (Supabase → Settings → API wala).', code: '404' };
      }
      if (r.status === 401 || r.status === 403) {
        // "Secret API key required" wala 401 kisi pate ki pabandi hai,
        // key ke galat hone ka saboot NAHI — use AUTH kabhi mat banao
        // (root par to har sahi publishable key yahi khati hai).
        if (/secret api key required/i.test(txt)) {
          return { ok: false, code: 'SERVER', message: 'Supabase server ne is pate par publishable key se jaanch karne se mana kar diya (401) — ye key ki galti nahi hai. Project dashboard me "Active" hai na, dekhiye aur thodi der baad phir test kijiye.' };
        }
        // Table wale pate par asal key-nakaarna ("No API key found",
        // invalid key/JWT) — yahi asal AUTH hai.
        return { ok: false, message: authMsg, code: 'AUTH' };
      }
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
      const r = await fetch(`${sbBase(cfg)}/rest/v1/swiftpos_sync?on_conflict=id`, {
        method: 'POST', headers: sbHeaders(cfg), body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const txt = await r.text();
        // Asal wajah ko code me badlo taaki UI/doctor saade shabdon me
        // ilaaj bata sake: RLS (likhne ki ijazat band) sabse aam hai —
        // use aam '401' (key galat) kehna owner ko galat raaste bhejta tha.
        let code = String(r.status);
        if (r.status === 404) code = 'NO_TABLE';
        else if (sbIsRlsError(r.status, txt)) code = 'RLS';
        else if (r.status === 400) code = 'SCHEMA';
        return { ok: false, count: 0, error: txt.slice(0, 200) || `HTTP ${r.status}`, code };
      }
      return { ok: true, count: rows.length };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const u = `${sbBase(cfg)}/rest/v1/swiftpos_sync?select=data,updated_at&table_name=eq.${table}&updated_at=gt.${since}&order=updated_at.asc&limit=500`;
      const r = await fetch(u, { headers: { ...sbHeaders(cfg), Prefer: '' } });
      if (!r.ok) return { ok: false, rows: [], error: `HTTP ${r.status}`, code: r.status === 404 ? 'NO_TABLE' : String(r.status) };
      const j = await r.json();
      return paged((j || []).map((x: any) => x.data), (j || []).map((x: any) => Number(x.updated_at) || 0), 500);
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* =====================================================================
 * GUEST ke band raste (Supabase) — suraksha sudhaar (Dec 2026 deep
 * review). Pehle guest bhi `swiftpos_sync` hi chhoota tha — aur us
 * table par policy khuli (using true) thi, matlab table-QR scan
 * karne wala koi bhi graahak publishable key se POORA dukaan-data
 * (sales, customers, staff PIN hashes) padh/badalsakta tha. Ab:
 *  - `swiftpos_guest_menu`  — published snapshot; anon sirf SELECT.
 *  - `swiftpos_guest_orders` — anon sirf INSERT; apna order padhna
 *    sirf per-order gupt token (x-order-token header) se; POS
 *    (shop-token) sab padh/badalsakta hai.
 *  - `swiftpos_guest_feedback` / `swiftpos_guest_views` — anon sirf
 *    INSERT; padhna sirf shop-token se.
 *  - `swiftpos_sync` ab shop-token ke bina band hai (policy
 *    swiftpos_token_ok() par — neeche SQL dekho).
 * Guest cfg me shopToken HOTA HI NAHI — ye saare guest function
 * sirf apikey (+ order-token) bhejte hain. POS wale function
 * shop-token bhejte hain. Purane setup (nayi tables nahi bani) par
 * 404 mile to caller purane raste par girta hai (migration).
 * ===================================================================== */
const sbGuestBase = (cfg: CloudConfig) => sbBase(cfg);
const sbAnonHeaders = (cfg: CloudConfig) => {
  const h: Record<string, string> = { 'Content-Type': 'application/json', apikey: sbKey(cfg) };
  if (isJwtKey(sbKey(cfg))) h.Authorization = `Bearer ${sbKey(cfg)}`;
  return h;
};
const sbShopHeaders = (cfg: CloudConfig) => ({ ...sbAnonHeaders(cfg), ...(cfg.shopToken ? { 'x-shop-token': cfg.shopToken } : {}), ...(cfg.screenToken ? { 'x-screen-token': cfg.screenToken } : {}) });

export interface SbGuestResult { ok: boolean; status: number; rows?: any[] }

async function sbGuestReq(cfg: CloudConfig, table: string, init: RequestInit, headers: Record<string, string>): Promise<SbGuestResult> {
  try {
    const r = await fetch(`${sbGuestBase(cfg)}/rest/v1/${table}`, { ...init, headers: { ...headers, ...(init.headers as any) } });
    if (!r.ok) return { ok: false, status: r.status };
    const txt = await r.text().catch(() => '');
    let rows: any[] = [];
    try { const j = txt ? JSON.parse(txt) : []; rows = Array.isArray(j) ? j : []; } catch { /* khaali jawab */ }
    return { ok: true, status: r.status, rows };
  } catch { return { ok: false, status: 0 }; }
}

/** POS: published menu nayi guest table me (shop-token lazmi). */
export async function sbGuestPublishMenu(cfg: CloudConfig, snap: any): Promise<SbGuestResult> {
  return sbGuestReq(cfg, 'swiftpos_guest_menu?on_conflict=id', {
    method: 'POST',
    body: JSON.stringify([{ id: 'menu', data: snap, updated_at: snap?.ts || Date.now() }]),
  }, { ...sbShopHeaders(cfg), Prefer: 'resolution=merge-duplicates,return=minimal' });
}

/** Guest: published menu padho — sirf apikey, koi token nahi. */
export async function sbGuestFetchMenu(cfg: CloudConfig): Promise<any | null> {
  const r = await sbGuestReq(cfg, 'swiftpos_guest_menu?select=data&id=eq.menu&limit=1', { method: 'GET' }, sbAnonHeaders(cfg));
  if (!r.ok) return null;
  return r.rows?.[0]?.data ?? null;
}

/** Guest: order dalna — sirf apikey; order ke saath uska per-order
 * gupt token bhi bandha jata hai (status padhne ki chaabi). */
export async function sbGuestSubmitOrder(cfg: CloudConfig, lo: any, orderToken: string): Promise<SbGuestResult> {
  return sbGuestReq(cfg, 'swiftpos_guest_orders?on_conflict=id', {
    method: 'POST',
    body: JSON.stringify([{ id: lo.id, data: lo, updated_at: lo.updatedAt || lo.ts || Date.now(), order_token: orderToken }]),
  }, { ...sbAnonHeaders(cfg), Prefer: 'resolution=merge-duplicates,return=minimal' });
}

/** Guest: SIRF apna order — id + apna order-token dono chahiye.
 * Dusre ke order par token nahi milega to RLS khaali jawab degi. */
export async function sbGuestFetchOrder(cfg: CloudConfig, orderId: string, orderToken: string): Promise<any | null> {
  if (!orderToken) return null;
  const r = await sbGuestReq(cfg, `swiftpos_guest_orders?select=data&id=eq.${encodeURIComponent(orderId)}&limit=1`,
    { method: 'GET' }, { ...sbAnonHeaders(cfg), 'x-order-token': orderToken });
  if (!r.ok) return null;
  return r.rows?.[0]?.data ?? null;
}

/** POS: saare guest orders (shop-token) — live feed ke liye. */
export async function sbGuestPullOrders(cfg: CloudConfig, since = 0): Promise<any[]> {
  const r = await sbGuestReq(cfg, `swiftpos_guest_orders?select=data,updated_at&updated_at=gt.${since}&order=updated_at.asc&limit=500`,
    { method: 'GET' }, sbShopHeaders(cfg));
  if (!r.ok) return [];
  return (r.rows || []).map((x: any) => x.data).filter(Boolean);
}

/** POS: guest order ki haalat wapas likho (status aadi) — order ka
 * token barkarar rakha jata hai taaki guest padhta rahe. */
export async function sbGuestUpdateOrder(cfg: CloudConfig, lo: any): Promise<SbGuestResult> {
  return sbGuestReq(cfg, 'swiftpos_guest_orders?on_conflict=id', {
    method: 'POST',
    body: JSON.stringify([{ id: lo.id, data: lo, updated_at: lo.updatedAt || Date.now(), order_token: lo.guestToken || '' }]),
  }, { ...sbShopHeaders(cfg), Prefer: 'resolution=merge-duplicates,return=minimal' });
}

/** Guest: feedback / menu-view ginati — sirf INSERT (apikey). */
export async function sbGuestInsertRow(cfg: CloudConfig, table: 'swiftpos_guest_feedback' | 'swiftpos_guest_views' | 'swiftpos_guest_calls', row: any): Promise<SbGuestResult> {
  return sbGuestReq(cfg, `${table}?on_conflict=id`, {
    method: 'POST', body: JSON.stringify([row]),
  }, { ...sbAnonHeaders(cfg), Prefer: 'resolution=merge-duplicates,return=minimal' });
}

/** POS: guest waiter-calls padho (shop-token ya screen-token —
 * counter/kitchen screens bhi dekh sakti hain). */
export async function sbGuestPullCalls(cfg: CloudConfig, since = 0): Promise<any[]> {
  const r = await sbGuestReq(cfg, `swiftpos_guest_calls?select=data,updated_at&updated_at=gt.${since}&order=updated_at.asc&limit=200`,
    { method: 'GET' }, sbShopHeaders(cfg));
  if (!r.ok) return [];
  return (r.rows || []).map((x: any) => x.data).filter(Boolean);
}

/** POS: waiter-call ki haalat badlo (ho gaya) — sirf shop/screen token. */
export async function sbGuestUpdateCall(cfg: CloudConfig, call: any): Promise<SbGuestResult> {
  return sbGuestReq(cfg, 'swiftpos_guest_calls?on_conflict=id', {
    method: 'POST',
    body: JSON.stringify([{ id: call.id, data: call, updated_at: call.doneAt || call.ts || Date.now() }]),
  }, { ...sbShopHeaders(cfg), Prefer: 'resolution=merge-duplicates,return=minimal' });
}

/** POS: guest feedback padho (shop-token). */
export async function sbGuestPullFeedback(cfg: CloudConfig): Promise<any[]> {
  const r = await sbGuestReq(cfg, 'swiftpos_guest_feedback?select=data&order=updated_at.desc&limit=500', { method: 'GET' }, sbShopHeaders(cfg));
  if (!r.ok) return [];
  return (r.rows || []).map((x: any) => x.data).filter(Boolean);
}

/** POS: guest-order ginati/sehat (shop-token) — kul + taaza samay. */
export async function sbGuestOrdersHealth(cfg: CloudConfig): Promise<{ count: number; latestTs: number } | null> {
  const r = await sbGuestReq(cfg, 'swiftpos_guest_orders?select=data', { method: 'GET' }, sbShopHeaders(cfg));
  if (!r.ok) return null;
  const rows = (r.rows || []).map((x: any) => x.data).filter(Boolean);
  return { count: rows.length, latestTs: rows.reduce((m: number, o: any) => Math.max(m, o?.ts || 0), 0) };
}

/** Setup SQL — user Supabase → SQL Editor me ek baar chalata hai
 * (shown in the UI, copy-paste). Ye sirf setup nahi, ILAaj bhi hai:
 * aadha chala hua purana setup (table ban gaya par policy reh gayi,
 * ya purana dhacha) bhi isse theek ho jata hai.
 * Columns bilkul wahi hain jo is adapter ke push/pull istemal karte hain
 * (tests/supabase-setup.test.ts is drift ko band karta hai). Poora block
 * idempotent hai — dobara chalane par bhi error nahi ayega aur purana
 * data nahi mitega (create/alter dono "if not exists" wale hain).
 *
 * SURAKSHA (Dec 2026 sudhaar): pehle `swiftpos_sync` par khuli policy
 * (using true) thi — table-QR me gayi publishable key se koi bhi
 * graahak POORA data padh/badalsakta tha. Ab teen bandishen hain:
 *  1) `swiftpos_sync` (dukaan ka asal data — sales/customers/PIN
 *     hashes) sirf dukaan ke GUPT shop-token (x-shop-token header)
 *     se khulta hai. Token swiftpos_config me rehta hai; wo table
 *     khud kisi ke liye padhne yogya nahi (koi policy nahi) — jaanch
 *     security-definer function swiftpos_token_ok() karta hai.
 *     MIGRATION SEEMAA: jab tak config me token set nahi hota,
 *     function purani khuli haalat deta hai (warna purane setup
 *     bina chetaavni ke toot jate) — token set hote hi bandish
 *     sakht ho jati hai. App token set karne tak chetaavni deta hai.
 *  2) Guest ke liye alag tables: menu sirf-padho, orders sirf-dalo
 *     (+ apna order apne token se padho), feedback/views sirf-dalo.
 *  3) Guest tables par likhna/badlav sirf shop-token se. */
export const SUPABASE_SQL = `create table if not exists swiftpos_sync (
  id text primary key,
  table_name text not null,
  row_id text not null,
  data jsonb not null,
  updated_at bigint not null default 0,
  device_id text,
  deleted boolean default false
);
-- Repair: purani bani table me koi column gayab ho to jod do (data safe)
alter table swiftpos_sync add column if not exists table_name text not null default '';
alter table swiftpos_sync add column if not exists row_id text not null default '';
alter table swiftpos_sync add column if not exists data jsonb not null default '{}'::jsonb;
alter table swiftpos_sync add column if not exists updated_at bigint not null default 0;
alter table swiftpos_sync add column if not exists device_id text;
alter table swiftpos_sync add column if not exists deleted boolean default false;
create index if not exists swiftpos_sync_tbl on swiftpos_sync (table_name, updated_at);
alter table swiftpos_sync enable row level security;
-- ===== Dukaan ka gupt token: config table + jaanch function =====
create table if not exists swiftpos_config (
  key text primary key,
  value text not null
);
alter table swiftpos_config enable row level security;
-- swiftpos_config par jaanboojh kar KOI policy nahi: publishable key
-- se wo na padhi ja sakti hai na badli — sirf neeche wala
-- security-definer function use andar se padhta hai.
create or replace function public.swiftpos_token_ok()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    -- Token set hi nahi hua (purana setup): migration ki khuli haalat.
    not exists (select 1 from swiftpos_config where key = 'shop_token')
    or exists (
      select 1 from swiftpos_config
      where key = 'shop_token'
        and value = ((current_setting('request.headers', true)::json ->> 'x-shop-token'))
    );
$$;
-- Sync table ab token ke bina band hai (khuli policy hatao):
drop policy if exists "swiftpos all" on swiftpos_sync;
drop policy if exists "swiftpos token" on swiftpos_sync;
create policy "swiftpos token" on swiftpos_sync for all
  using (public.swiftpos_token_ok()) with check (public.swiftpos_token_ok());
-- ===== Doosra darja: SCREEN token (kitchen / TV / counter screens) =====
-- Screens bina PIN khulti hain, isliye unke paas dukaan ka full token
-- nahi rakha jata. Screen token se swiftpos_sync me SIRF live orders
-- (table_name = 'orders') aur screens registry (table_name =
-- 'screens') padhna/likhna milta hai — sales, customers, staff (PIN
-- hashes) par isse koi access NAHI. Screen token set na ho to
-- swiftpos_screen_ok() hamesha false (band darwaza, migration
-- bridge yahan jaanboojh kar nahi hai).
create or replace function public.swiftpos_screen_ok()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from swiftpos_config
    where key = 'screen_token'
      and value = ((current_setting('request.headers', true)::json ->> 'x-screen-token'))
  );
$$;
drop policy if exists "swiftpos screen orders" on swiftpos_sync;
create policy "swiftpos screen orders" on swiftpos_sync for select
  using (table_name in ('orders', 'screens') and public.swiftpos_screen_ok());
drop policy if exists "swiftpos screen orders write" on swiftpos_sync;
create policy "swiftpos screen orders write" on swiftpos_sync for insert
  with check (table_name in ('orders', 'screens') and public.swiftpos_screen_ok());
drop policy if exists "swiftpos screen orders update" on swiftpos_sync;
create policy "swiftpos screen orders update" on swiftpos_sync for update
  using (table_name in ('orders', 'screens') and public.swiftpos_screen_ok())
  with check (table_name in ('orders', 'screens') and public.swiftpos_screen_ok());
-- ===== Guest ke alag band raste =====
create table if not exists swiftpos_guest_menu (
  id text primary key,
  data jsonb not null,
  updated_at bigint not null default 0
);
alter table swiftpos_guest_menu enable row level security;
drop policy if exists "guest menu read" on swiftpos_guest_menu;
create policy "guest menu read" on swiftpos_guest_menu for select using (true);
drop policy if exists "guest menu write" on swiftpos_guest_menu;
create policy "guest menu write" on swiftpos_guest_menu for insert
  with check (public.swiftpos_token_ok());
drop policy if exists "guest menu update" on swiftpos_guest_menu;
create policy "guest menu update" on swiftpos_guest_menu for update
  using (public.swiftpos_token_ok()) with check (public.swiftpos_token_ok());
drop policy if exists "guest menu delete" on swiftpos_guest_menu;
create policy "guest menu delete" on swiftpos_guest_menu for delete
  using (public.swiftpos_token_ok());
create table if not exists swiftpos_guest_orders (
  id text primary key,
  data jsonb not null,
  updated_at bigint not null default 0,
  order_token text not null default ''
);
alter table swiftpos_guest_orders enable row level security;
drop policy if exists "guest order insert" on swiftpos_guest_orders;
create policy "guest order insert" on swiftpos_guest_orders for insert with check (true);
drop policy if exists "guest order read own" on swiftpos_guest_orders;
create policy "guest order read own" on swiftpos_guest_orders for select
  using (order_token <> '' and order_token = ((current_setting('request.headers', true)::json ->> 'x-order-token')));
drop policy if exists "guest order read shop" on swiftpos_guest_orders;
create policy "guest order read shop" on swiftpos_guest_orders for select
  using (public.swiftpos_token_ok());
drop policy if exists "guest order update shop" on swiftpos_guest_orders;
create policy "guest order update shop" on swiftpos_guest_orders for update
  using (public.swiftpos_token_ok()) with check (public.swiftpos_token_ok());
drop policy if exists "guest order delete shop" on swiftpos_guest_orders;
create policy "guest order delete shop" on swiftpos_guest_orders for delete
  using (public.swiftpos_token_ok());
-- Screen token: guest orders bhi padhna + haalat badalna mile
-- (kitchen screen wahi se kaam karti hai) — baaki sab band.
drop policy if exists "guest order read screen" on swiftpos_guest_orders;
create policy "guest order read screen" on swiftpos_guest_orders for select
  using (public.swiftpos_screen_ok());
drop policy if exists "guest order update screen" on swiftpos_guest_orders;
create policy "guest order update screen" on swiftpos_guest_orders for update
  using (public.swiftpos_screen_ok()) with check (public.swiftpos_screen_ok());
create table if not exists swiftpos_guest_feedback (
  id text primary key,
  data jsonb not null,
  updated_at bigint not null default 0
);
alter table swiftpos_guest_feedback enable row level security;
drop policy if exists "guest feedback insert" on swiftpos_guest_feedback;
create policy "guest feedback insert" on swiftpos_guest_feedback for insert with check (true);
drop policy if exists "guest feedback read shop" on swiftpos_guest_feedback;
create policy "guest feedback read shop" on swiftpos_guest_feedback for select
  using (public.swiftpos_token_ok());
create table if not exists swiftpos_guest_views (
  id text primary key,
  data jsonb not null,
  updated_at bigint not null default 0
);
alter table swiftpos_guest_views enable row level security;
drop policy if exists "guest views insert" on swiftpos_guest_views;
create policy "guest views insert" on swiftpos_guest_views for insert with check (true);
drop policy if exists "guest views read shop" on swiftpos_guest_views;
create policy "guest views read shop" on swiftpos_guest_views for select
  using (public.swiftpos_token_ok());
-- Waiter-calls (Phase 4): guest sirf DAL sakta hai (paani/bill/waiter
-- bulao); padhna/badlav sirf shop-token ya screen-token se — guest
-- dusro ki calls na padh sakta hai na badal sakta hai.
create table if not exists swiftpos_guest_calls (
  id text primary key,
  data jsonb not null,
  updated_at bigint not null default 0
);
alter table swiftpos_guest_calls enable row level security;
drop policy if exists "guest calls insert" on swiftpos_guest_calls;
create policy "guest calls insert" on swiftpos_guest_calls for insert with check (true);
drop policy if exists "guest calls read shop" on swiftpos_guest_calls;
create policy "guest calls read shop" on swiftpos_guest_calls for select
  using (public.swiftpos_token_ok() or public.swiftpos_screen_ok());
drop policy if exists "guest calls write shop" on swiftpos_guest_calls;
create policy "guest calls write shop" on swiftpos_guest_calls for insert
  with check (public.swiftpos_token_ok() or public.swiftpos_screen_ok());
drop policy if exists "guest calls update shop" on swiftpos_guest_calls;
create policy "guest calls update shop" on swiftpos_guest_calls for update
  using (public.swiftpos_token_ok() or public.swiftpos_screen_ok())
  with check (public.swiftpos_token_ok() or public.swiftpos_screen_ok());
-- Live screens (kitchen / TV board) ke liye realtime on:
do $$ begin
  alter publication supabase_realtime add table swiftpos_sync;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table swiftpos_guest_orders;
exception when duplicate_object then null;
end $$;`;

/** Setup SQL + dukaan ke token ko config me set karne wala kadam —
 * wizard yahi poora block dikhata hai jab token bana ho. Token SQL
 * Editor me chalane par hi DB me set hota hai (app publishable key
 * se config table ko chhu hi nahi sakta — yahi bandish hai). */
export function supabaseSqlWithToken(token?: string, screenToken?: string): string {
  const t = (token || '').trim();
  const st = (screenToken || '').trim();
  if (!t && !st) return SUPABASE_SQL;
  let out = SUPABASE_SQL;
  if (t) out += `
-- ===== Dukaan ka gupt shop-token set karo (ye token app me bhi yahi hona chahiye) =====
insert into swiftpos_config (key, value) values ('shop_token', '${t.replace(/'/g, "''")}')
on conflict (key) do update set value = excluded.value;`;
  if (st) out += `
-- ===== Screen token (sirf live orders — kitchen/TV screens ke liye) =====
insert into swiftpos_config (key, value) values ('screen_token', '${st.replace(/'/g, "''")}')
on conflict (key) do update set value = excluded.value;`;
  return out;
}

/** Firestore security rules — user apne Firebase console → Firestore →
 * Rules me paste karta hai. IMAANDAARI: Firebase ka web API key koi
 * pehchan (auth) nahi deta — bina Firebase Auth ke rules me "dukaan"
 * aur "graahak" alag principal hain hi nahi. Isliye yahan jo bandish
 * lag sakti hai wo sirf OPERATION ki hai: guest collections me menu
 * sirf padha jayega, orders sirf banege (padhna/badlav band), baaki
 * sync collections pehle jaise khule rahenge. Poori alag-bandish ke
 * liye Supabase (shop-token) ya Firebase Auth chahiye — app ka
 * sujhaya rasta Supabase hai. */
export const FIREBASE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Guest menu: koi bhi sirf PADH sakta hai (published menu public hai)
    match /swiftpos_qrMenu/{doc} {
      allow read: if true;
      allow write: if true; // publish POS se hota hai — bina Auth ke
      // isse alag karna sambhav nahi (upar wala note dekhein)
    }
    // Guest orders: banana khula, padhna/badlav is rules-set me band
    // karne par POS bhi nahi padh payega (bina Auth ke sab ek hi
    // principal hain) — isliye yahan khula rakha hai; asal bandish
    // chahiye to Supabase shop-token wala rasta apnayein.
    match /swiftpos_{table}/{doc} {
      allow read, write: if true;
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
      return r.ok ? { ok: true, message: 'API ne jawab de diya ' } : { ok: false, message: `HTTP ${r.status}`, code: String(r.status) };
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
      // Naya bridge envelope: { rows, cursor, hasMore } — cursor SERVER ka hai.
      if (!Array.isArray(j) && j && Array.isArray(j.rows)) {
        return { ok: true, rows: j.rows, cursor: typeof j.cursor === 'number' ? j.cursor : undefined, hasMore: !!j.hasMore };
      }
      // Purana bridge sirf array deta hai — pagination nahi; engine fallback
      // (rows ka max rowTime) se chalega, aur 500-wali seema wahi rahegi.
      return { ok: true, rows: Array.isArray(j) ? j : [] };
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
      return { ok: true, message: 'MongoDB Atlas se connection ban gaya ' };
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
      const docs = j.documents || [];
      return paged(docs.map((d: any) => d.data), docs.map((d: any) => Number(d.updated_at) || 0), 500);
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
      if (r.ok) return { ok: true, message: 'Airtable base mil gaya ' };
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
      const pairs = (j.records || []).map((rec: any) => {
        try { return { row: JSON.parse(rec.fields?.data || 'null'), at: Number(rec.fields?.updated_at) || 0 }; } catch { return null; }
      }).filter((x: any) => x && x.row);
      return {
        ok: true, rows: pairs.map((x: any) => x.row),
        cursor: pairs.length ? Math.max(...pairs.map((x: any) => x.at)) : undefined,
        hasMore: !!j.offset, // Airtable offset de to aur pages hain
      };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* ------------------------------------------------------- Phase G presets
 * PocketBase / Turso / Upstash / Appwrite / NocoDB / Baserow — sab REST par
 * chalte hain aur sab ek hi `swiftpos_sync` model istemal karte hain:
 * har row = { key: "table:id", table_name, row_id, data, updated_at }. */
const syncRow = (cfg: CloudConfig, table: string, row: any) => ({
  key: `${table}:${row.id}`, table_name: table, row_id: String(row.id),
  data: clean(row), updated_at: row.updatedAt || row.ts || Date.now(),
  device_id: cfg.deviceId || '', deleted: !!row._deleted,
});
const base = (u?: string) => (u || '').replace(/\/$/, '');

/* ------------------------------------------------------------- PocketBase */
const pbHeaders = (cfg: CloudConfig) => ({ 'Content-Type': 'application/json', ...(cfg.token ? { Authorization: cfg.token } : {}) });
const pbColl = (cfg: CloudConfig) => `${base(cfg.url)}/api/collections/swiftpos_sync/records`;
const pocketbase: Adapter = {
  id: 'pocketbase', label: 'PocketBase',
  async test(cfg) {
    const v = validateConfig('pocketbase', cfg); if (!v.ok) return { ok: false, message: `Ye chahiye: ${v.missing.join(', ')}`, code: 'CONFIG' };
    try {
      const h = await fetch(`${base(cfg.url)}/api/health`);
      if (!h.ok) return { ok: false, message: `PocketBase server nahi mila (HTTP ${h.status})`, code: String(h.status) };
      const r = await fetch(`${pbColl(cfg)}?perPage=1`, { headers: pbHeaders(cfg) });
      if (r.ok) return { ok: true, message: 'PocketBase + swiftpos_sync collection mil gaya ' };
      if (r.status === 404) return { ok: false, message: 'Collection `swiftpos_sync` nahi mila — tutorial ke steps se banaiye', code: 'NO_TABLE' };
      return { ok: false, message: `HTTP ${r.status}`, code: String(r.status) };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      let n = 0;
      for (const row of rows) {
        const rec = syncRow(cfg, table, row);
        const q = await fetch(`${pbColl(cfg)}?filter=${encodeURIComponent(`key="${rec.key.replace(/"/g, '')}"`)}&perPage=1`, { headers: pbHeaders(cfg) });
        const found = q.ok ? (await q.json())?.items?.[0] : null;
        const r = await fetch(found ? `${pbColl(cfg)}/${found.id}` : pbColl(cfg), {
          method: found ? 'PATCH' : 'POST', headers: pbHeaders(cfg), body: JSON.stringify(rec),
        });
        if (!r.ok) return { ok: false, count: n, error: `HTTP ${r.status}`, code: String(r.status) };
        n++;
      }
      return { ok: true, count: n };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const filter = encodeURIComponent(`table_name="${table}" && updated_at>${since}`);
      const r = await fetch(`${pbColl(cfg)}?filter=${filter}&sort=updated_at&perPage=500`, { headers: pbHeaders(cfg) });
      if (!r.ok) return { ok: false, rows: [], error: `HTTP ${r.status}`, code: String(r.status) };
      const j = await r.json();
      const items = (j.items || []).filter((x: any) => x.data);
      return {
        ok: true, rows: items.map((x: any) => x.data),
        cursor: items.length ? Number(items[items.length - 1].updated_at) || undefined : undefined,
        hasMore: typeof j.totalPages === 'number' && typeof j.page === 'number' ? j.page < j.totalPages : items.length >= 500,
      };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* ------------------------------------------------------------------ Turso */
const tursoExec = async (cfg: CloudConfig, stmts: { sql: string; args?: any[] }[]) => {
  const url = base(cfg.url).replace(/^libsql:\/\//, 'https://');
  const r = await fetch(`${url}/v2/pipeline`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.token}` },
    body: JSON.stringify({ requests: [...stmts.map((s) => ({ type: 'execute', stmt: { sql: s.sql, args: (s.args || []).map((a) => a === null || a === undefined ? { type: 'null' } : typeof a === 'number' ? { type: 'float', value: a } : { type: 'text', value: String(a) }) } })), { type: 'close' }] }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const bad = (j.results || []).find((x: any) => x.type === 'error');
  if (bad) throw new Error(bad.error?.message || 'SQL error');
  return j;
};
const TURSO_DDL = `CREATE TABLE IF NOT EXISTS swiftpos_sync (id TEXT PRIMARY KEY, table_name TEXT, row_id TEXT, data TEXT, updated_at INTEGER, device_id TEXT, deleted INTEGER)`;
const turso: Adapter = {
  id: 'turso', label: 'Turso (libSQL)',
  async test(cfg) {
    const v = validateConfig('turso', cfg); if (!v.ok) return { ok: false, message: `Ye chahiye: ${v.missing.join(', ')}`, code: 'CONFIG' };
    try { await tursoExec(cfg, [{ sql: 'SELECT 1' }]); return { ok: true, message: 'Turso database mil gaya (table sync par khud ban jayega)' }; }
    catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async ensure(cfg) { try { await tursoExec(cfg, [{ sql: TURSO_DDL }]); return true; } catch { return false; } },
  async push(cfg, table, rows) {
    try {
      await tursoExec(cfg, [{ sql: TURSO_DDL }]);
      const stmts = rows.map((row) => { const r = syncRow(cfg, table, row); return { sql: `INSERT INTO swiftpos_sync (id, table_name, row_id, data, updated_at, device_id, deleted) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, deleted=excluded.deleted`, args: [r.key, r.table_name, r.row_id, JSON.stringify(r.data), r.updated_at, r.device_id, r.deleted ? 1 : 0] }; });
      if (stmts.length) await tursoExec(cfg, stmts);
      return { ok: true, count: rows.length };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const j = await tursoExec(cfg, [{ sql: `SELECT data, updated_at FROM swiftpos_sync WHERE table_name = ? AND updated_at > ? ORDER BY updated_at ASC LIMIT 500`, args: [table, since] }]);
      const res = j.results?.[0]?.response?.result;
      const raw = res?.rows || [];
      const rows = raw.map((r: any) => { try { return JSON.parse(r[0]?.value || 'null'); } catch { return null; } }).filter(Boolean);
      return {
        ok: true, rows,
        cursor: raw.length ? Number(raw[raw.length - 1][1]?.value) || undefined : undefined,
        hasMore: raw.length >= 500,
      };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* ---------------------------------------------------------------- Upstash */
const upstashCmd = async (cfg: CloudConfig, cmd: any[]) => {
  const r = await fetch(base(cfg.url), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.token}` }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
};
const upstash: Adapter = {
  id: 'upstash', label: 'Upstash Redis',
  async test(cfg) {
    const v = validateConfig('upstash', cfg); if (!v.ok) return { ok: false, message: `Ye chahiye: ${v.missing.join(', ')}`, code: 'CONFIG' };
    try { const p = await upstashCmd(cfg, ['PING']); return { ok: p === 'PONG', message: p === 'PONG' ? 'Upstash Redis mil gaya ' : 'Ajeeb jawab mila' }; }
    catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      for (const row of rows) {
        const rec = syncRow(cfg, table, row);
        await upstashCmd(cfg, ['SET', `sp:${rec.key}`, JSON.stringify({ row: rec.data, at: rec.updated_at })]);
        await upstashCmd(cfg, ['SADD', `sp:idx:${table}`, `sp:${rec.key}`]);
      }
      return { ok: true, count: rows.length };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const keys: string[] = (await upstashCmd(cfg, ['SMEMBERS', `sp:idx:${table}`])) || [];
      if (!keys.length) return { ok: true, rows: [] };
      const vals: any[] = (await upstashCmd(cfg, ['MGET', ...keys.slice(0, 500)])) || [];
      const pairs = vals.map((v) => { try { const o = JSON.parse(v || 'null'); return o && o.at > since ? o : null; } catch { return null; } })
        .filter(Boolean)
        .sort((a: any, b: any) => a.at - b.at)
        .slice(0, 500);
      return {
        ok: true, rows: pairs.map((o: any) => o.row),
        cursor: pairs.length ? pairs[pairs.length - 1].at : undefined,
        // 500 se zyada keys hon to pehle 500 ke baad wale agle pull me
        // (cursor se aage wale) aayenge.
        hasMore: keys.length > 500,
      };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* --------------------------------------------------------------- Appwrite */
const awHeaders = (cfg: CloudConfig) => ({ 'Content-Type': 'application/json', 'X-Appwrite-Project': cfg.projectId || '', 'X-Appwrite-Key': cfg.apiKey || '' });
const awDocs = (cfg: CloudConfig) => `${base(cfg.url)}/databases/${cfg.databaseId}/collections/${cfg.collectionId}/documents`;
const appwrite: Adapter = {
  id: 'appwrite', label: 'Appwrite',
  async test(cfg) {
    const v = validateConfig('appwrite', cfg); if (!v.ok) return { ok: false, message: `Ye chahiye: ${v.missing.join(', ')}`, code: 'CONFIG' };
    try {
      const r = await fetch(`${awDocs(cfg)}?queries[]=${encodeURIComponent('limit(1)')}`, { headers: awHeaders(cfg) });
      if (r.ok) return { ok: true, message: 'Appwrite collection mil gaya ' };
      if (r.status === 404) return { ok: false, message: 'Database/collection nahi mila — ID dobara check kijiye (tutorial)', code: 'NO_TABLE' };
      if (r.status === 401) return { ok: false, message: 'API key galat hai ya documents.read/create scope nahi diya', code: '401' };
      return { ok: false, message: `HTTP ${r.status}`, code: String(r.status) };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      let n = 0;
      for (const row of rows) {
        const rec = syncRow(cfg, table, row);
        const q = encodeURIComponent(`equal("key", ["${rec.key.replace(/"/g, '')}"])`);
        const lr = await fetch(`${awDocs(cfg)}?queries[]=${q}`, { headers: awHeaders(cfg) });
        const found = lr.ok ? (await lr.json())?.documents?.[0] : null;
        const data = { key: rec.key, table_name: rec.table_name, row_id: rec.row_id, data: JSON.stringify(rec.data), updated_at: rec.updated_at, deleted: rec.deleted };
        const r = found
          ? await fetch(`${awDocs(cfg)}/${found.$id}`, { method: 'PATCH', headers: awHeaders(cfg), body: JSON.stringify({ data }) })
          : await fetch(awDocs(cfg), { method: 'POST', headers: awHeaders(cfg), body: JSON.stringify({ documentId: 'unique()', data }) });
        if (!r.ok) return { ok: false, count: n, error: `HTTP ${r.status}`, code: String(r.status) };
        n++;
      }
      return { ok: true, count: n };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const q1 = encodeURIComponent(`equal("table_name", ["${table}"])`);
      const q2 = encodeURIComponent(`greaterThan("updated_at", ${since})`);
      const q3 = encodeURIComponent('orderAsc("updated_at")');
      const q4 = encodeURIComponent('limit(500)');
      const r = await fetch(`${awDocs(cfg)}?queries[]=${q1}&queries[]=${q2}&queries[]=${q3}&queries[]=${q4}`, { headers: awHeaders(cfg) });
      if (!r.ok) return { ok: false, rows: [], error: `HTTP ${r.status}`, code: String(r.status) };
      const j = await r.json();
      const docs = j.documents || [];
      const rows = docs.map((d: any) => { try { return JSON.parse(d.data || 'null'); } catch { return null; } }).filter(Boolean);
      return {
        ok: true, rows,
        cursor: docs.length ? Number(docs[docs.length - 1].updated_at) || undefined : undefined,
        hasMore: docs.length >= 500,
      };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* ----------------------------------------------------------------- NocoDB */
const ncHeaders = (cfg: CloudConfig) => ({ 'Content-Type': 'application/json', 'xc-token': cfg.token || '' });
const ncRows = (cfg: CloudConfig) => `${base(cfg.endpoint)}/api/v1/db/data/noco/${cfg.ncProjectId}/${cfg.tableId}`;
const nocodb: Adapter = {
  id: 'nocodb', label: 'NocoDB',
  async test(cfg) {
    const v = validateConfig('nocodb', cfg); if (!v.ok) return { ok: false, message: `Ye chahiye: ${v.missing.join(', ')}`, code: 'CONFIG' };
    try {
      const r = await fetch(`${ncRows(cfg)}?limit=1`, { headers: ncHeaders(cfg) });
      if (r.ok) return { ok: true, message: 'NocoDB table mil gaya ' };
      if (r.status === 404) return { ok: false, message: 'Base/table ID nahi mila — tutorial se ID copy kijiye', code: 'NO_TABLE' };
      if (r.status === 401) return { ok: false, message: 'API token galat hai', code: '401' };
      return { ok: false, message: `HTTP ${r.status}`, code: String(r.status) };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      let n = 0;
      for (const row of rows) {
        const rec = syncRow(cfg, table, row);
        const fields = { key: rec.key, table_name: rec.table_name, row_id: rec.row_id, data: JSON.stringify(rec.data), updated_at: rec.updated_at, device_id: rec.device_id, deleted: rec.deleted ? 1 : 0 };
        const lr = await fetch(`${ncRows(cfg)}?where=${encodeURIComponent(`(key,eq,${rec.key})`)}&limit=1`, { headers: ncHeaders(cfg) });
        const found = lr.ok ? (await lr.json())?.list?.[0] : null;
        const r = found
          ? await fetch(ncRows(cfg), { method: 'PATCH', headers: ncHeaders(cfg), body: JSON.stringify({ ...fields, Id: found.Id }) })
          : await fetch(ncRows(cfg), { method: 'POST', headers: ncHeaders(cfg), body: JSON.stringify(fields) });
        if (!r.ok) return { ok: false, count: n, error: `HTTP ${r.status}`, code: String(r.status) };
        n++;
      }
      return { ok: true, count: n };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const where = encodeURIComponent(`(table_name,eq,${table})~and(updated_at,gt,${since})`);
      const r = await fetch(`${ncRows(cfg)}?where=${where}&sort=updated_at&limit=500`, { headers: ncHeaders(cfg) });
      if (!r.ok) return { ok: false, rows: [], error: `HTTP ${r.status}`, code: String(r.status) };
      const j = await r.json();
      const list = j.list || [];
      const rows = list.map((x: any) => { try { return JSON.parse(x.data || 'null'); } catch { return null; } }).filter(Boolean);
      return {
        ok: true, rows,
        cursor: list.length ? Number(list[list.length - 1].updated_at) || undefined : undefined,
        hasMore: j.pageInfo ? !!j.pageInfo.isNextPage : list.length >= 500,
      };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* ---------------------------------------------------------------- Baserow */
const brHeaders = (cfg: CloudConfig) => ({ 'Content-Type': 'application/json', Authorization: `Token ${cfg.token}` });
const brRows = (cfg: CloudConfig) => `${base(cfg.endpoint)}/api/database/rows/table/${cfg.tableId}/`;
const baserow: Adapter = {
  id: 'baserow', label: 'Baserow',
  async test(cfg) {
    const v = validateConfig('baserow', cfg); if (!v.ok) return { ok: false, message: `Ye chahiye: ${v.missing.join(', ')}`, code: 'CONFIG' };
    try {
      const r = await fetch(`${brRows(cfg)}?user_field_names=true&size=1`, { headers: brHeaders(cfg) });
      if (r.ok) return { ok: true, message: 'Baserow table mil gaya ' };
      if (r.status === 404) return { ok: false, message: 'Table ID nahi mila — table ke URL se ID copy kijiye', code: 'NO_TABLE' };
      if (r.status === 401) return { ok: false, message: 'Database token galat hai', code: '401' };
      return { ok: false, message: `HTTP ${r.status}`, code: String(r.status) };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
  async push(cfg, table, rows) {
    try {
      let n = 0;
      for (const row of rows) {
        const rec = syncRow(cfg, table, row);
        const fields = { key: rec.key, table_name: rec.table_name, row_id: rec.row_id, data: JSON.stringify(rec.data), updated_at: rec.updated_at, device_id: rec.device_id, deleted: rec.deleted };
        const lr = await fetch(`${brRows(cfg)}?user_field_names=true&search=${encodeURIComponent(rec.key)}&size=5`, { headers: brHeaders(cfg) });
        const found = lr.ok ? ((await lr.json())?.results || []).find((x: any) => x.key === rec.key) : null;
        const r = found
          ? await fetch(`${brRows(cfg)}${found.id}/?user_field_names=true`, { method: 'PATCH', headers: brHeaders(cfg), body: JSON.stringify(fields) })
          : await fetch(`${brRows(cfg)}?user_field_names=true`, { method: 'POST', headers: brHeaders(cfg), body: JSON.stringify(fields) });
        if (!r.ok) return { ok: false, count: n, error: `HTTP ${r.status}`, code: String(r.status) };
        n++;
      }
      return { ok: true, count: n };
    } catch (e) { return { ok: false, count: 0, error: err(e), code: 'NETWORK' }; }
  },
  async pull(cfg, table, since) {
    try {
      const rows: any[] = [];
      const ats: number[] = [];
      let url: string | null = `${brRows(cfg)}?user_field_names=true&size=200`;
      while (url && rows.length < 500) {
        const r: Response = await fetch(url, { headers: brHeaders(cfg) });
        if (!r.ok) return { ok: false, rows: [], error: `HTTP ${r.status}`, code: String(r.status) };
        const j: any = await r.json();
        for (const x of j.results || []) {
          if (x.table_name === table && Number(x.updated_at) > since) {
            try { const d = JSON.parse(x.data || 'null'); if (d) { rows.push(d); ats.push(Number(x.updated_at) || 0); } } catch { /* skip */ }
          }
        }
        url = j.next || null;
      }
      return {
        ok: true, rows,
        cursor: ats.length ? Math.max(...ats) : undefined,
        hasMore: rows.length >= 500,
      };
    } catch (e) { return { ok: false, rows: [], error: err(e), code: 'NETWORK' }; }
  },
};

/* ------------------------------------------------------------------ export */
export const ADAPTERS: Record<Exclude<ProviderId, 'none' | 'jsonbin'>, Adapter> = { firebase, supabase, rest, mongodb, airtable, pocketbase, turso, upstash, appwrite, nocodb, baserow };
export const getAdapter = (id: ProviderId): Adapter | null =>
  id === 'none' || id === 'jsonbin' ? null : ADAPTERS[id];

/** Which providers can push changes the moment they happen (true realtime).
 * Baaki providers par live screens 3-second polling se chalti hain —
 * user ko yehi sach tutorial me bataya gaya hai. */
export const REALTIME_PROVIDERS: ProviderId[] = ['supabase'];

export const PROVIDER_INFO: { id: ProviderId; label: string; brand: string; blurb: string; fields: { key: keyof CloudConfig; label: string; hint?: string; secret?: boolean }[] }[] = [
  {
    id: 'firebase', label: 'Firebase Firestore', brand: 'firebase',
    blurb: 'Google ka free-tier realtime DB. Sirf Project ID + Web API key chahiye.',
    fields: [
      { key: 'projectId', label: 'Project ID', hint: 'Firebase console → Project settings' },
      { key: 'apiKey', label: 'Web API key', secret: true },
      { key: 'collectionPrefix', label: 'Collection prefix', hint: 'default: swiftpos' },
    ],
  },
  {
    id: 'supabase', label: 'Supabase', brand: 'supabase',
    blurb: 'Postgres + REST. Ek table banaiye (SQL neeche diya hai) aur chalu.',
    fields: [
      { key: 'url', label: 'Project URL', hint: 'https://xxxx.supabase.co' },
      { key: 'anonKey', label: 'Anon / service key', secret: true },
    ],
  },
  {
    id: 'rest', label: 'Custom REST API', brand: 'rest',
    blurb: 'Apna server / MySQL / Mongo — POST /:table aur GET /:table?since=… bas.',
    fields: [
      { key: 'endpoint', label: 'Base endpoint', hint: 'https://api.mysite.com/sync' },
      { key: 'token', label: 'Bearer token', secret: true },
    ],
  },
  {
    id: 'mongodb', label: 'MongoDB Atlas', brand: 'mongodb',
    blurb: 'Atlas ka free cluster + Data API. Koi server nahi chahiye.',
    fields: [
      { key: 'dataApiAppId', label: 'App ID', hint: 'Atlas → Data API → App ID (data-xxxxx)' },
      { key: 'apiKey', label: 'Data API key', secret: true },
      { key: 'dataSource', label: 'Cluster name', hint: 'jaise Cluster0' },
      { key: 'database', label: 'Database name', hint: 'jaise swiftpos' },
    ],
  },
  {
    id: 'airtable', label: 'Airtable', brand: 'airtable',
    blurb: 'Spreadsheet jaisa database. Base me `swiftpos_sync` table banaiye.',
    fields: [
      { key: 'airtableBaseId', label: 'Base ID', hint: 'appXXXXXXXXXXXXXX — base ke URL me milta hai' },
      { key: 'token', label: 'Personal access token', secret: true },
    ],
  },
  {
    id: 'pocketbase', label: 'PocketBase', brand: 'pocketbase',
    blurb: 'Ek file wala apna server DB — free, self-host. `swiftpos_sync` collection banaiye (tutorial).',
    fields: [
      { key: 'url', label: 'PocketBase URL', hint: 'https://pb.mysite.com' },
      { key: 'token', label: 'Auth token (optional)', secret: true, hint: 'Public rules hon to khali chhod sakte hain' },
    ],
  },
  {
    id: 'turso', label: 'Turso (libSQL)', brand: 'turso',
    blurb: 'Serverless SQLite — generous free tier. Table sync par khud ban jata hai.',
    fields: [
      { key: 'url', label: 'Database URL', hint: 'libsql://your-db-xxxx.turso.io' },
      { key: 'token', label: 'Auth token', secret: true },
    ],
  },
  {
    id: 'upstash', label: 'Upstash Redis', brand: 'upstash',
    blurb: 'Serverless Redis — REST URL + token se chalta hai, koi server nahi.',
    fields: [
      { key: 'url', label: 'Redis REST URL', hint: 'https://xxxx.upstash.io' },
      { key: 'token', label: 'REST token', secret: true },
    ],
  },
  {
    id: 'appwrite', label: 'Appwrite', brand: 'appwrite',
    blurb: 'Open-source backend. Database + `swiftpos_sync` collection + API key chahiye.',
    fields: [
      { key: 'url', label: 'API endpoint', hint: 'https://cloud.appwrite.io/v1 ya apna server' },
      { key: 'projectId', label: 'Project ID' },
      { key: 'apiKey', label: 'API key', secret: true },
      { key: 'databaseId', label: 'Database ID' },
      { key: 'collectionId', label: 'Collection ID' },
    ],
  },
  {
    id: 'nocodb', label: 'NocoDB', brand: 'nocodb',
    blurb: 'Spreadsheet jaisa open-source DB. `swiftpos_sync` table ka ID chahiye.',
    fields: [
      { key: 'endpoint', label: 'NocoDB URL', hint: 'https://app.nocodb.com ya apna server' },
      { key: 'token', label: 'API token (xc-token)', secret: true },
      { key: 'ncProjectId', label: 'Base / project ID' },
      { key: 'tableId', label: 'swiftpos_sync table ID' },
    ],
  },
  {
    id: 'baserow', label: 'Baserow', brand: 'baserow',
    blurb: 'Open-source Airtable alternative. `swiftpos_sync` table + database token chahiye.',
    fields: [
      { key: 'endpoint', label: 'Baserow URL', hint: 'https://baserow.io ya apna server' },
      { key: 'token', label: 'Database token', secret: true },
      { key: 'tableId', label: 'swiftpos_sync table ID', hint: 'Table kholiye — URL me number dikhega' },
    ],
  },
];
