import { describe, it, expect, vi, afterEach } from 'vitest';
import { getAdapter, SUPABASE_SQL, type CloudConfig } from '../src/lib/cloud/providers';
import { integrationById } from '../src/lib/integrations';

/* In-memory Supabase (PostgREST) stub — bilkul asal bartav:
 * - galat key par root se hi 401
 * - table na bana ho to table wali har call par 404 + PGRST205
 * - "SQL chalana" = state.tableExists = true karna (stub par table banana) */
const GOOD_KEY = 'sb_publishable_goodkey';
function makeSupabaseStub() {
  const state = { tableExists: false, rows: new Map<string, any>() };
  const res = (status: number, body: any) => ({
    ok: status >= 200 && status < 300, status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  });
  const fetchStub = vi.fn(async (url: any, init?: any) => {
    const u = String(url);
    const key = init?.headers?.apikey || '';
    if (key !== GOOD_KEY) return res(401, { message: 'Invalid API key' });
    if (u.endsWith('/rest/v1/')) return res(200, { paths: [] });
    if (u.includes('/rest/v1/swiftpos_sync')) {
      if (!state.tableExists) return res(404, { code: 'PGRST205', message: "Could not find the table 'public.swiftpos_sync' in the schema cache" });
      if ((init?.method || 'GET') === 'POST') {
        for (const row of JSON.parse(init.body)) state.rows.set(row.id, row);
        return res(201, []);
      }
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
    expect(SUPABASE_SQL).toContain('create policy "swiftpos all" on swiftpos_sync');
    expect(SUPABASE_SQL).toContain('alter publication supabase_realtime add table swiftpos_sync');
    expect(SUPABASE_SQL).toContain('create table if not exists');
    expect(SUPABASE_SQL).toContain('drop policy if exists');
    expect(SUPABASE_SQL).toContain('duplicate_object');
  });
});
