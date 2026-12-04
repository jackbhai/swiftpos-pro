import { describe, it, expect, vi, afterEach } from 'vitest';
import { getAdapter, SUPABASE_SQL, type CloudConfig } from '../src/lib/cloud/providers';
import { diagnose } from '../src/lib/cloud/doctor';
import { integrationById } from '../src/lib/integrations';

/* In-memory Supabase (PostgREST) stub — asal server ki nakal, live
 * parakh (Dec 2026) se sabit bartav ke saath:
 * - ROOT pata (/rest/v1/): publishable key yahan HAMESHA 401 khati hai —
 *   "Secret API key required — Only secret API keys can be used for this
 *   endpoint" — sahi key par bhi (Supabase ne root ko secret-only kar
 *   diya hai). Bina apikey ke "No API key found in request".
 *   YAHI asal jad thi: purana test root se key parkhta tha, isliye sahi
 *   key bhi AUTH dikhti thi.
 * - TABLE wala pata: yahi asal parakh hai. `apikey` me galat key → 401;
 *   `Authorization: Bearer` me non-JWT (sb_ key) aye to PostgREST JWT
 *   verify karke 401 deta hai (PGRST301) — table par dono headers wala
 *   roop bhi asal me chalta hai, par Bearer wali sakhti yahan band hai.
 * - table na bana ho to table wali har call par 404 + PGRST205
 * - "SQL chalana" = state.tableExists = true karna (stub par table banana)
 * - RLS sakhti (dusri jad, Dec 2026): state.policy —
 *   'all' = Repair SQL wali khuli policy (sab chalta hai);
 *   'none'/'select' = policy gayab/adhoori: SELECT khaali 200 deta hai
 *   (rows dikhti hi nahi — SELECT-only test ka JHOOTHA PASS yahi banta
 *   hai) par INSERT/DELETE 401 + 42501 "row-level security" khata hai.
 * - Type sakhti: updated_at number na ho / data object na ho to POST
 *   400 (22P02) — asal Postgres bilkul aise hi mana karta hai. */
const GOOD_KEY = 'sb_publishable_goodkey';
const LEGACY_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.legacy-signature';
const RLS_BODY = { code: '42501', message: 'new row violates row-level security policy for table "swiftpos_sync"' };
function makeSupabaseStub() {
  const state = { tableExists: false, policy: 'all' as 'all' | 'none' | 'select', rows: new Map<string, any>() };
  const res = (status: number, body: any) => ({
    ok: status >= 200 && status < 300, status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  });
  const fetchStub = vi.fn(async (url: any, init?: any) => {
    const u = String(url);
    const key = init?.headers?.apikey || '';
    const auth = init?.headers?.Authorization || init?.headers?.authorization || '';
    if (u.endsWith('/rest/v1/')) {
      // Root pata — bilkul asal server jaisa (upar wala note dekho).
      if (!key) return res(401, { message: 'No API key found in request' });
      if (key === GOOD_KEY) return res(401, { message: 'Secret API key required — Only secret API keys can be used for this endpoint.' });
      if (key !== LEGACY_KEY) return res(401, { message: 'Invalid API key' });
      if (auth && auth !== `Bearer ${LEGACY_KEY}`) return res(401, { code: 'PGRST301', message: 'JWSError: invalid token' });
      return res(200, { paths: [] });
    }
    // Table wala pata (aur baaki saare pate): key ki asal jaanch yahan.
    if (key !== GOOD_KEY && key !== LEGACY_KEY) return res(401, { message: 'Invalid API key' });
    if (auth) {
      // PostgREST: Bearer token = JWT mankar verify. Legacy JWT pass,
      // sb_ key (ya koi bhi non-JWT) → 401, bilkul asal server ki tarah.
      if (auth !== `Bearer ${LEGACY_KEY}`) return res(401, { code: 'PGRST301', message: 'JWSError: invalid token' });
    }
    if (u.includes('/rest/v1/swiftpos_sync')) {
      if (!state.tableExists) return res(404, { code: 'PGRST205', message: "Could not find the table 'public.swiftpos_sync' in the schema cache" });
      const method = init?.method || 'GET';
      if (method === 'POST') {
        // RLS: policy 'all' na ho to likhna mana — asal 42501 jawab.
        if (state.policy !== 'all') return res(401, RLS_BODY);
        const rows = JSON.parse(init.body);
        // Type sakhti — asal Postgres galat type par poora batch 400 deta hai.
        for (const row of rows) {
          if (typeof row.updated_at !== 'number') return res(400, { code: '22P02', message: `invalid input syntax for type bigint: "${row.updated_at}"` });
          if (typeof row.data !== 'object' || row.data === null) return res(400, { code: '22P02', message: 'invalid input syntax for type json' });
          if (typeof row.deleted !== 'boolean') return res(400, { code: '22P02', message: 'invalid input syntax for type boolean' });
        }
        for (const row of rows) state.rows.set(row.id, row);
        return res(201, []);
      }
      if (method === 'DELETE') {
        if (state.policy !== 'all') return res(401, RLS_BODY);
        const m = u.match(/id=eq\.([^&]+)/);
        if (m) state.rows.delete(decodeURIComponent(m[1]));
        return res(204, '');
      }
      // SELECT: RLS 'none' par rows chhip jati hain — khaali 200.
      // Yahi woh khaali-200 hai jo SELECT-only test ko jhootha pass deta tha.
      if (state.policy === 'none') return res(200, []);
      const m = u.match(/table_name=eq\.([^&]+)/);
      if (m) {
        const since = Number((u.match(/updated_at=gt\.(\d+)/) || [])[1] || 0);
        const out = [...state.rows.values()]
          .filter((r) => r.table_name === m[1] && r.updated_at > since)
          .sort((a, b) => a.updated_at - b.updated_at)
          .map((r) => ({ data: r.data, updated_at: r.updated_at }));
        return res(200, out);
      }
      return res(200, [...state.rows.values()].map((r) => ({ id: r.id })));
    }
    return res(404, { message: 'not found' });
  });
  return { state, fetchStub };
}

const sbCfg = (over: Partial<CloudConfig> = {}): CloudConfig =>
  ({ provider: 'supabase', url: 'https://fresh.supabase.co', anonKey: GOOD_KEY, deviceId: 'dev1', ...over });

afterEach(() => vi.unstubAllGlobals());

describe('supabase connection test — teen haalatein', () => {
  it('naya project (table nahi): SETUP, laal fail nahi, auto-fix ka jhootha wada nahi', async () => {
    const { fetchStub } = makeSupabaseStub();
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const r = await ad.test(sbCfg());
    expect(r.ok).toBe(false);
    expect(r.code).toBe('SETUP');
    expect(r.message).toContain('swiftpos_sync');
    expect(r.message.toLowerCase()).not.toContain('auto-fix');
    expect(r.message.toLowerCase()).not.toContain('auto fix');
  });

  it('SQL "chalane" ke baad (stub par table bana) retest → connected', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    expect((await ad.test(sbCfg())).code).toBe('SETUP');
    state.tableExists = true; // owner ne SQL Editor me SUPABASE_SQL chalaya
    const r = await ad.test(sbCfg());
    expect(r.ok).toBe(true);
  });

  it('galat key → AUTH (SETUP nahi); khali config → CONFIG', async () => {
    const { fetchStub } = makeSupabaseStub();
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const bad = await ad.test(sbCfg({ anonKey: 'galat-key' }));
    expect(bad.ok).toBe(false); expect(bad.code).toBe('AUTH');
    const empty = await ad.test(sbCfg({ url: '', anonKey: '' }));
    expect(empty.ok).toBe(false); expect(empty.code).toBe('CONFIG');
  });

  it('integration wizard (db-supabase) tak SETUP code waisa hi pahunchta hai', async () => {
    const { fetchStub } = makeSupabaseStub();
    vi.stubGlobal('fetch', fetchStub);
    const def = integrationById('db-supabase')!;
    const r = await def.test({ url: 'https://fresh.supabase.co', anonKey: GOOD_KEY });
    expect(r.ok).toBe(false); expect(r.code).toBe('SETUP');
  });
});

describe('root-401 wali asal jad — regression band (live parakh se sabit)', () => {
  it('stub ka root pata publishable key par asal server ki tarah hamesha 401 "Secret API key required" deta hai', async () => {
    const { fetchStub } = makeSupabaseStub();
    const r: any = await fetchStub('https://fresh.supabase.co/rest/v1/', { headers: { apikey: GOOD_KEY } });
    expect(r.status).toBe(401);
    expect(JSON.parse(await r.text()).message).toContain('Secret API key required');
    const r2: any = await fetchStub('https://fresh.supabase.co/rest/v1/', { headers: { Authorization: `Bearer ${GOOD_KEY}` } });
    expect(r2.status).toBe(401);
    expect(JSON.parse(await r2.text()).message).toContain('No API key found');
  });

  it('usi stub par test Connected deta hai — faisla table se banta hai, root ko test bulata hi nahi', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true;
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const r = await ad.test(sbCfg());
    expect(r.ok).toBe(true);
    // Regression band: purana test root ke 401 se AUTH bana deta tha.
    // Ab root wala pata test me istemal hi nahi hona chahiye.
    expect(fetchStub.mock.calls.length).toBeGreaterThan(0);
    for (const call of fetchStub.mock.calls) {
      expect(String(call[0]).endsWith('/rest/v1/')).toBe(false);
      expect(String(call[0])).toContain('/rest/v1/swiftpos_sync');
    }
  });

  it('table par asal key-nakaarna ("No API key found") → AUTH hi rehta hai', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 401,
      text: async () => JSON.stringify({ message: 'No API key found in request' }),
      json: async () => ({ message: 'No API key found in request' }),
    })));
    const ad = getAdapter('supabase')!;
    const r = await ad.test(sbCfg());
    expect(r.ok).toBe(false); expect(r.code).toBe('AUTH');
  });

  it('table par "Secret API key required" wala 401 → AUTH kabhi nahi banta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 401,
      text: async () => JSON.stringify({ message: 'Secret API key required — Only secret API keys can be used for this endpoint.' }),
      json: async () => ({}),
    })));
    const ad = getAdapter('supabase')!;
    const r = await ad.test(sbCfg());
    expect(r.ok).toBe(false);
    expect(r.code).not.toBe('AUTH');
  });
});

describe('adapter ke asal operations usi schema par', () => {
  it('push → pull roundtrip stub par chalta hai', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true;
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const pushed = await ad.push(sbCfg(), 'sales', [
      { id: 's1', total: 500, updatedAt: 1000 },
      { id: 's2', total: 250, updatedAt: 2000 },
    ]);
    expect(pushed.ok).toBe(true); expect(pushed.count).toBe(2);
    const pulled = await ad.pull(sbCfg(), 'sales', 0);
    expect(pulled.ok).toBe(true);
    expect(pulled.rows.map((x: any) => x.id)).toEqual(['s1', 's2']);
    const since = await ad.pull(sbCfg(), 'sales', 1500);
    expect(since.rows.map((x: any) => x.id)).toEqual(['s2']);
  });
});

describe('publishable key ki jad — Bearer wala 401 (regression band)', () => {
  it('stub asal me sakht hai: sb_ key ko Bearer me bhejna = 401, apikey sahi hone par bhi', async () => {
    const { fetchStub } = makeSupabaseStub();
    // Purana sbHeaders bilkul aise bhejta tha — yahi owner wala fail hai.
    const r: any = await fetchStub('https://fresh.supabase.co/rest/v1/', {
      headers: { apikey: GOOD_KEY, Authorization: `Bearer ${GOOD_KEY}` },
    });
    expect(r.status).toBe(401);
    // Aur apikey ke bina sirf Bearer sb_ bhi 401.
    const r2: any = await fetchStub('https://fresh.supabase.co/rest/v1/', {
      headers: { Authorization: `Bearer ${GOOD_KEY}` },
    });
    expect(r2.status).toBe(401);
  });

  it('publishable key ab sirf apikey me jati hai → test pass (table ho to connected)', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true;
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const r = await ad.test(sbCfg());
    expect(r.ok).toBe(true);
    // bheje gaye headers me Authorization bilkul nahi hona chahiye
    for (const call of fetchStub.mock.calls) {
      const h = (call[1] as any)?.headers || {};
      expect(h.apikey).toBe(GOOD_KEY);
      expect(h.Authorization).toBeUndefined();
    }
  });

  it('legacy eyJ key: apikey + Bearer dono me jati hai aur sab chalta hai (purane users na tootein)', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true;
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const legacy = sbCfg({ anonKey: LEGACY_KEY });
    expect((await ad.test(legacy)).ok).toBe(true);
    const pushed = await ad.push(legacy, 'sales', [{ id: 'l1', total: 10, updatedAt: 100 }]);
    expect(pushed.ok).toBe(true);
    const pulled = await ad.pull(legacy, 'sales', 0);
    expect(pulled.ok).toBe(true);
    expect(pulled.rows.map((x: any) => x.id)).toEqual(['l1']);
    for (const call of fetchStub.mock.calls) {
      const h = (call[1] as any)?.headers || {};
      expect(h.Authorization).toBe(`Bearer ${LEGACY_KEY}`);
    }
  });

  it('dashboard wala URL chipka diya to bhi test asal project URL par chalta hai', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true;
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const r = await ad.test(sbCfg({ url: 'https://supabase.com/dashboard/project/fresh' }));
    expect(r.ok).toBe(true);
    expect(String(fetchStub.mock.calls[0][0])).toContain('https://fresh.supabase.co/rest/v1/');
    // /rest/v1/ wala lamba path chipkaya ho to bhi
    const r2 = await ad.test(sbCfg({ url: 'https://fresh.supabase.co/rest/v1/' }));
    expect(r2.ok).toBe(true);
  });

  it('publishable key par AUTH sandesh: dosh nahi, do asal jaanch (project Active + ek hi project)', async () => {
    const { fetchStub } = makeSupabaseStub();
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const r = await ad.test(sbCfg({ anonKey: 'sb_publishable_wrongkey' }));
    expect(r.ok).toBe(false); expect(r.code).toBe('AUTH');
    expect(r.message).toContain('Publishable');
    expect(r.message).toContain('Active');
    expect(r.message).toContain('EK HI project');
  });
});

describe('SUPABASE_SQL — adapter se drift band', () => {
  it('SQL ke columns = push payload ke saare columns + pull ke columns', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true;
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    await ad.push(sbCfg(), 'sales', [{ id: 's1', total: 1, updatedAt: 5 }]);
    const payloadKeys = Object.keys([...state.rows.values()][0]).sort();

    const block = SUPABASE_SQL.match(/create table if not exists swiftpos_sync \(([\s\S]*?)\);/)![1];
    const sqlCols = [...block.matchAll(/^\s{2}(\w+)\s/gm)].map((m) => m[1]).sort();
    // push jo bhejta hai wo sab SQL me ho, aur pull jo mangta hai (data, updated_at) bhi
    for (const k of payloadKeys) expect(sqlCols).toContain(k);
    for (const k of ['data', 'updated_at']) expect(sqlCols).toContain(k);
    expect(sqlCols).toEqual(['data', 'deleted', 'device_id', 'id', 'row_id', 'table_name', 'updated_at']);
  });

  it('SQL me RLS + sirf isi table ki policy + realtime hai; dobara chalane layak (idempotent) hai', () => {
    expect(SUPABASE_SQL).toContain('alter table swiftpos_sync enable row level security');
    expect(SUPABASE_SQL).toContain('create policy "swiftpos token" on swiftpos_sync');
    expect(SUPABASE_SQL).not.toContain('create policy "swiftpos all"');
    expect(SUPABASE_SQL).toContain('alter publication supabase_realtime add table swiftpos_sync');
    expect(SUPABASE_SQL).toContain('create table if not exists');
    expect(SUPABASE_SQL).toContain('drop policy if exists');
    expect(SUPABASE_SQL).toContain('duplicate_object');
  });
});

describe('RLS wala asal drishya — SELECT pass, sync fail (dusri jad, regression band)', () => {
  it('stub asal jaisa sakht hai: policy na ho to SELECT khaali 200, INSERT 401 RLS', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true; state.policy = 'none';
    // Padhna "chalta" hai — yahi khaali-200 purane SELECT-only test ko
    // jhootha "Connected" deta tha jabki sync ka har push fail tha.
    const sel: any = await fetchStub('https://fresh.supabase.co/rest/v1/swiftpos_sync?select=id&limit=1', { headers: { apikey: GOOD_KEY } });
    expect(sel.status).toBe(200);
    expect(await sel.json()).toEqual([]);
    const ins: any = await fetchStub('https://fresh.supabase.co/rest/v1/swiftpos_sync?on_conflict=id', {
      method: 'POST', headers: { apikey: GOOD_KEY },
      body: JSON.stringify([{ id: 'products:p1', table_name: 'products', row_id: 'p1', data: {}, updated_at: 1, device_id: '', deleted: false }]),
    });
    expect(ins.status).toBe(401);
    expect(JSON.parse(await ins.text()).code).toBe('42501');
  });

  it('usi stub par naya test WRITE_BLOCKED deta hai (purana SELECT-only pass yahi fail hota)', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true; state.policy = 'none';
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const r = await ad.test(sbCfg());
    expect(r.ok).toBe(false);
    expect(r.code).toBe('WRITE_BLOCKED');
    expect(r.message).toContain('LIKHNE ki ijazat band hai');
    expect(r.message).toContain('Repair SQL');
    // Adhoori (sirf-select) policy par bhi wahi haalat
    state.policy = 'select';
    const r2 = await ad.test(sbCfg());
    expect(r2.ok).toBe(false);
    expect(r2.code).toBe('WRITE_BLOCKED');
  });

  it('push ka RLS fail code RLS banta hai aur doctor use AUTH nahi, ilaaj kehta hai', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true; state.policy = 'none';
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const p = await ad.push(sbCfg(), 'products', [{ id: 'p1', name: 'Atta', updatedAt: 100 }]);
    expect(p.ok).toBe(false);
    expect(p.code).toBe('RLS');
    expect(p.error).toContain('row-level security');
    const d = diagnose(p.code, p.error);
    expect(d.kind).toBe('permission');
    expect(d.retry).toBe(false);
    expect(d.autoFixable).toBe(false);
    expect(d.needsUser).toContain('Repair SQL');
    expect(d.hindi).toContain('RLS policy');
  });

  it('wizard (db-supabase) tak WRITE_BLOCKED waisa hi pahunchta hai — SERVER me nahi ghulta', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true; state.policy = 'none';
    vi.stubGlobal('fetch', fetchStub);
    const def = integrationById('db-supabase')!;
    const r = await def.test({ url: 'https://fresh.supabase.co', anonKey: GOOD_KEY });
    expect(r.ok).toBe(false);
    expect(r.code).toBe('WRITE_BLOCKED');
  });
});

describe('write probe — Connected ka matlab padhna + likhna (safai ke saath)', () => {
  it('policy sahi ho to test pass aur probe row stub me bachi nahi rehti', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true; // policy default 'all' — Repair SQL chala hua
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const r = await ad.test(sbCfg());
    expect(r.ok).toBe(true);
    expect(r.message).toContain('likhna');
    // Probe ne asal data nahi chheda: koi __probe__ row nahi bachi
    for (const id of state.rows.keys()) expect(id.startsWith('__probe__')).toBe(false);
    // Aur probe ke baad asal chakkar: push → pull waisa hi chalta hai
    const pushed = await ad.push(sbCfg(), 'sales', [{ id: 's9', total: 90, updatedAt: 900 }]);
    expect(pushed.ok).toBe(true);
    const pulled = await ad.pull(sbCfg(), 'sales', 0);
    expect(pulled.rows.map((x: any) => x.id)).toEqual(['s9']);
  });

  it('type ki gadbad (updated_at string) par push SCHEMA deta hai — stub asal Postgres jaisa 400 deta hai', async () => {
    const { state, fetchStub } = makeSupabaseStub();
    state.tableExists = true;
    vi.stubGlobal('fetch', fetchStub);
    const ad = getAdapter('supabase')!;
    const p = await ad.push(sbCfg(), 'products', [{ id: 'px', name: 'X', updatedAt: 'kal-shaam' as any }]);
    expect(p.ok).toBe(false);
    expect(p.code).toBe('SCHEMA');
    expect(p.error).toContain('invalid input syntax for type bigint');
  });
});

describe('Repair SQL — aadha setup bhi ilaaj kare', () => {
  it('har column ke liye add-column-if-not-exists repair line hai', () => {
    for (const col of ['table_name', 'row_id', 'data', 'updated_at', 'device_id', 'deleted']) {
      expect(SUPABASE_SQL).toContain(`add column if not exists ${col}`);
    }
  });
});
