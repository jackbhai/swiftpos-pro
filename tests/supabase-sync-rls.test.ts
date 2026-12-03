/**
 * Owner wala asal drishya, engine star par (Dec 2026): Supabase
 * "Connected" (SELECT chal raha hai) par sync 0% — kyunki RLS policy
 * na hone se har INSERT 401 (42501) khata hai. Do cheezein band hain:
 *  1) Failed ginati SET hoti hai, judti nahi — 3 rows par do sync
 *     rounds ke baad bhi failed = 3 (purana hisaab 3 → 6 phula deta tha,
 *     screenshot me 4 sales rows par 8 FAILED bilkul yahi tha).
 *  2) Policy theek hote hi wahi rows chali jati hain aur failed 0.
 * Stub asal PostgREST jaisa RLS-sakht hai: policy 'none' par GET
 * khaali 200, POST/DELETE 401 "row-level security".
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db } from '../src/db/db';
import { syncNow } from '../src/lib/cloud/engine';
import { useCloud } from '../src/store/cloud';

const RLS_BODY = { code: '42501', message: 'new row violates row-level security policy for table "swiftpos_sync"' };

function makeRlsStub() {
  const state = { policy: 'none' as 'none' | 'all', rows: new Map<string, any>() };
  const res = (status: number, body: any) => ({
    ok: status >= 200 && status < 300, status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  });
  const fetchStub = vi.fn(async (url: any, init?: any) => {
    const u = String(url);
    if (!u.includes('/rest/v1/swiftpos_sync')) return res(404, { message: 'not found' });
    const method = init?.method || 'GET';
    if (method === 'POST') {
      if (state.policy !== 'all') return res(401, RLS_BODY);
      for (const row of JSON.parse(init.body)) state.rows.set(row.id, row);
      return res(201, []);
    }
    if (method === 'DELETE') {
      if (state.policy !== 'all') return res(401, RLS_BODY);
      return res(204, '');
    }
    // GET: policy 'none' par RLS saari rows chhipa deta hai — khaali 200.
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
  });
  return { state, fetchStub };
}

async function cleanLocal() {
  await db.products.clear();
  await db.syncState.clear();
  await db.syncLog.clear();
  await db.tombstones.clear();
  await db.devices.clear();
}

function configureCloud() {
  useCloud.setState({
    enabled: true, running: false, direction: 'push', tables: ['products'], autoFix: true,
    cfg: { provider: 'supabase', url: 'https://fresh.supabase.co', anonKey: 'sb_publishable_goodkey', deviceId: 'dev1', deviceName: 'Test' },
  } as any);
}

describe('engine — RLS par sync fail aur failed ginati ka sach', () => {
  beforeEach(async () => { await cleanLocal(); configureCloud(); });
  afterEach(() => vi.unstubAllGlobals());

  it('RLS band: do sync rounds ke baad bhi failed = asal rows (3), dugna nahi (6)', async () => {
    const { fetchStub } = makeRlsStub();
    vi.stubGlobal('fetch', fetchStub);
    await db.products.bulkPut([
      { id: 'p1', name: 'Atta', updatedAt: 1000 } as any,
      { id: 'p2', name: 'Dal', updatedAt: 2000 } as any,
      { id: 'p3', name: 'Chini', updatedAt: 3000 } as any,
    ]);
    const r1 = await syncNow();
    expect(r1.pushed).toBe(0);
    let st = await db.syncState.get('products');
    expect(st?.failed).toBe(3);
    expect(st?.lastError).toContain('row-level security');
    // Dusra round (auto-sync har minute yahi karta tha) — ginati wahi
    // rehni chahiye; purana hisaab yahan 6 bana deta tha.
    const r2 = await syncNow();
    expect(r2.pushed).toBe(0);
    st = await db.syncState.get('products');
    expect(st?.failed).toBe(3);
  });

  it('policy theek (Repair SQL chala) → wahi rows chali jati hain, failed 0', async () => {
    const { state, fetchStub } = makeRlsStub();
    vi.stubGlobal('fetch', fetchStub);
    await db.products.bulkPut([
      { id: 'p1', name: 'Atta', updatedAt: 1000 } as any,
      { id: 'p2', name: 'Dal', updatedAt: 2000 } as any,
    ]);
    await syncNow();
    expect((await db.syncState.get('products'))?.failed).toBe(2);
    state.policy = 'all'; // owner ne Repair SQL chala diya
    const r = await syncNow();
    expect(r.pushed).toBe(2);
    const st = await db.syncState.get('products');
    expect(st?.failed).toBe(0);
    expect(st?.lastPush).toBeGreaterThan(0);
    // Cloud par dono rows asal me pahunchin (saath me heartbeat ki
    // device row bhi ja sakti hai — wo is ginati se bahar hai)
    expect([...state.rows.keys()]).toContain('products:p1');
    expect([...state.rows.keys()]).toContain('products:p2');
  });
});
