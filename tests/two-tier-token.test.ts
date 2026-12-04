/**
 * TWO-TIER TOKEN (Master Prompt, Dec 2026) — owner/POS token = full
 * access; SCREEN token (kitchen/TV/counter, bina PIN khulne wali
 * screens) = sirf live orders (+ screens registry). Sakht stub par
 * saboot: screen token se sales/customers band, orders khule.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { getAdapter, supabaseSqlWithToken, SUPABASE_SQL, type CloudConfig } from '../src/lib/cloud/providers';
import { encodeQrCfg, decodeQrCfg } from '../src/lib/qrorder';
import { sbGuestPullOrders } from '../src/lib/cloud/providers';

function twoTierStub() {
  const rows: any[] = []; // swiftpos_sync rows
  const guestOrders: any[] = [];
  const res = (status: number, body: any) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchStub = vi.fn(async (url: string, init: any = {}) => {
    const u = new URL(url);
    const h = init.headers || {};
    const full = h['x-shop-token'] === 'full-tok';
    const screen = h['x-screen-token'] === 'scr-tok';
    const method = (init.method || 'GET').toUpperCase();
    if (u.pathname.endsWith('/swiftpos_sync')) {
      const table = (u.searchParams.get('table_name') || '').replace('eq.', '');
      if (method === 'GET') {
        if (full) return res(200, rows.filter((r) => r.table_name === table).map((r) => ({ data: r.data, updated_at: r.updated_at })));
        if (screen && (table === 'orders' || table === 'screens')) return res(200, rows.filter((r) => r.table_name === table).map((r) => ({ data: r.data, updated_at: r.updated_at })));
        return res(200, []);
      }
      if (method === 'POST') {
        const body = JSON.parse(init.body || '[]');
        if (full) { rows.push(...body); return res(201, body); }
        if (screen && body.every((r: any) => r.table_name === 'orders' || r.table_name === 'screens')) { rows.push(...body); return res(201, body); }
        return res(401, { code: '42501', message: 'RLS' });
      }
      if (method === 'DELETE') return full || screen ? res(200, []) : res(401, { code: '42501' });
      return res(200, []);
    }
    if (u.pathname.endsWith('/swiftpos_guest_orders')) {
      if (method === 'GET') {
        if (full || screen) return res(200, guestOrders.map((r) => ({ id: r.id, data: r.data, updated_at: r.updated_at })));
        return res(200, []);
      }
      if (method === 'POST') { const b = JSON.parse(init.body || '[]'); guestOrders.push(...b); return res(201, b); }
      return res(200, []);
    }
    return res(404, { message: 'nf' });
  });
  vi.stubGlobal('fetch', fetchStub);
  return { rows, guestOrders };
}
const cfg = (over: any = {}): CloudConfig => ({ provider: 'supabase', url: 'https://pos.supabase.co', anonKey: 'pub', deviceId: 'd1', ...over } as CloudConfig);

describe('Two-tier token — screen token sirf live orders', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('screen token: sales/customers band (khaali), orders khule; sales par likhna 401', async () => {
    twoTierStub();
    const ad = getAdapter('supabase')!;
    const full = cfg({ shopToken: 'full-tok' });
    const screen = cfg({ screenToken: 'scr-tok' });
    await ad.push(full, 'sales', [{ id: 's1', total: 500 } as any]);
    await ad.push(full, 'customers', [{ id: 'c1', name: 'Ramesh' } as any]);
    await ad.push(full, 'orders', [{ id: 'o1', total: 300 } as any]);
    expect((await ad.pull(screen, 'sales', 0)).rows).toEqual([]);
    expect((await ad.pull(screen, 'customers', 0)).rows).toEqual([]);
    expect((await ad.pull(screen, 'orders', 0)).rows).toHaveLength(1);
    expect((await ad.push(screen, 'sales', [{ id: 's2' } as any])).ok).toBe(false);
    expect((await ad.push(screen, 'orders', [{ id: 'o2' } as any])).ok).toBe(true);
    // full token se sab khula rehta hai
    expect((await ad.pull(full, 'sales', 0)).rows).toHaveLength(1);
  });

  it('screen token: guest orders padh sakta hai (kitchen screen ka kaam)', async () => {
    const { guestOrders } = twoTierStub();
    guestOrders.push({ id: 'qr_1', data: { id: 'qr_1', total: 100 }, updated_at: 1 });
    const screen = cfg({ screenToken: 'scr-tok' });
    const out = await sbGuestPullOrders(screen);
    expect(out).toHaveLength(1);
    const pub = cfg();
    expect(await sbGuestPullOrders(pub)).toEqual([]);
  });

  it('pairing link me dono token; guest link me ek bhi nahi', () => {
    const c = cfg({ shopToken: 'full-tok', screenToken: 'scr-tok' });
    const trusted = encodeQrCfg(c, 'Dukaan', 'restaurant', { trusted: true });
    const d = decodeQrCfg(trusted);
    expect(d?.cfg.shopToken).toBe('full-tok');
    expect(d?.cfg.screenToken).toBe('scr-tok');
    const guest = encodeQrCfg(c, 'Dukaan', 'restaurant');
    const g = decodeQrCfg(guest);
    expect(g?.cfg.shopToken).toBeUndefined();
    expect(g?.cfg.screenToken).toBeUndefined();
  });

  it('SQL: screen function + orders-band policies + screen_token set hota hai', () => {
    expect(SUPABASE_SQL).toContain('swiftpos_screen_ok()');
    expect(SUPABASE_SQL).toContain('table_name in (\'orders\', \'screens\')');
    expect(SUPABASE_SQL).toContain('"guest order read screen"');
    const sql = supabaseSqlWithToken('full-tok', 'scr-tok');
    expect(sql).toContain("('shop_token', 'full-tok')");
    expect(sql).toContain("('screen_token', 'scr-tok')");
  });
});
