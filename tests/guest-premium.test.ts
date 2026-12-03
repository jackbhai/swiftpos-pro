/**
 * Guest menu premium pass + 2 asal fail ki bandish (Dec 2026):
 * FAIL 1 — guest order POS tak nahi pahuncha: jad (a) board 'new'
 *   orders chhupata tha, (b) realtime mode me koi milaap-pull nahi
 *   tha (ek miss event = order hamesha ke liye gayab), (c) guest
 *   page bina read-back pushti ke "Order mil gaya" kehta tha.
 * FAIL 2 — guest page par UPI QR hi nahi tha.
 * Yahan parakh STUB par asal-jaisi sakht hai: in-test PostgREST
 * server jo apikey maangta hai, RLS band ho to SELECT khaali aur
 * INSERT 401/42501 deta hai, aur "ghost" mode me 201 dekar bhi
 * row rakhta nahi (read-back pushti wahi pakdegi). Do client:
 * guest (submitQrOrder) aur POS (adapter pull + health ginati) —
 * dono ASAL app code, ek hi sakht server ke aamne-saamne.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { db } from '../src/db/db';
import { importData, defaultImportOptions } from '../src/lib/importer';
import {
  menuSnapshot, menuFingerprint, submitQrOrder, fetchOwnOrder, fetchGuestOrderHealth,
  buildQrLiveOrder, foodTypeCounts, countUntypedItems,
} from '../src/lib/qrorder';
import { buildShopSnapshot } from '../src/lib/qrpublish';
import { getAdapter, type CloudConfig } from '../src/lib/cloud/providers';
import { upiPayLink } from '../src/lib/rms';
import { qrDataUrl } from '../src/lib/upi';

/* ------------------------------------------------ sakht stub server */
const KEY = 'sb_publishable_testkey';
let policyOn = true;
let ghostMode = false;
const store = new Map<string, any>();
let server: Server;
let port = 0;

function startStub(): Promise<void> {
  return new Promise((res) => {
    server = createServer((req, resp) => {
      const u = new URL(req.url || '/', 'http://x');
      if (!u.pathname.startsWith('/rest/v1/')) { resp.writeHead(404); return resp.end(); }
      resp.setHeader('Access-Control-Allow-Origin', '*');
      if (req.method === 'OPTIONS') { resp.writeHead(204); return resp.end(); }
      if ((req.headers.apikey || '') !== KEY) {
        resp.writeHead(401, { 'Content-Type': 'application/json' });
        return resp.end(JSON.stringify({ code: '401', message: 'No API key found in request' }));
      }
      if (u.pathname !== '/rest/v1/swiftpos_sync') { resp.writeHead(404); return resp.end('{}'); }
      if (req.method === 'GET') {
        if (!policyOn) { resp.writeHead(200, { 'Content-Type': 'application/json' }); return resp.end('[]'); }
        const tbl = (u.searchParams.get('table_name') || '').replace('eq.', '');
        const gt = Number((u.searchParams.get('updated_at') || 'gt.0').replace('gt.', '')) || 0;
        const rows = [...store.values()]
          .filter((r) => r.table_name === tbl && r.updated_at > gt)
          .sort((a, b) => a.updated_at - b.updated_at)
          .slice(0, Number(u.searchParams.get('limit') || 1000));
        resp.writeHead(200, { 'Content-Type': 'application/json' });
        return resp.end(JSON.stringify(rows.map((r) => ({ data: r.data, updated_at: r.updated_at }))));
      }
      if (req.method === 'POST') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          if (!policyOn) {
            resp.writeHead(401, { 'Content-Type': 'application/json' });
            return resp.end(JSON.stringify({ code: '42501', message: 'new row violates row-level security policy for table "swiftpos_sync"' }));
          }
          const rows = JSON.parse(body);
          for (const r of rows) {
            if (typeof r.updated_at !== 'number' || r.data === null || typeof r.data !== 'object') {
              resp.writeHead(400, { 'Content-Type': 'application/json' });
              return resp.end(JSON.stringify({ code: '22P02', message: 'invalid input syntax' }));
            }
          }
          if (!ghostMode) for (const r of rows) store.set(r.id, r);
          resp.writeHead(201);
          return resp.end('');
        });
        return;
      }
      if (req.method === 'DELETE') {
        if (policyOn) { const id = (u.searchParams.get('id') || '').replace('eq.', ''); if (id) store.delete(id); }
        resp.writeHead(204); return resp.end();
      }
      resp.writeHead(405); return resp.end();
    });
    server.listen(0, '127.0.0.1', () => { port = (server.address() as any).port; res(); });
  });
}

const cfg = (): CloudConfig => ({
  provider: 'supabase', url: `http://127.0.0.1:${port}`, anonKey: KEY,
  collectionPrefix: 'swiftpos', deviceId: 'test-dev',
} as CloudConfig);

beforeAll(startStub);
afterAll(() => server?.close());
beforeEach(() => { store.clear(); policyOn = true; ghostMode = false; });

const pastaOrder = () => buildQrLiveOrder({
  tableLabel: '6', name: 'Ramesh Kumar', phone: '9811012345', payChoice: 'counter',
  items: [{ item: { id: 'p139', name: 'Alfredo Pasta Veg', price: 500, category: 'Italian', unit: 'plate' }, qty: 1 }],
  now: 1796298098520,
});

describe('FAIL 1 — do-client sakht parakh: guest order → DB → POS pull', () => {
  it('guest submit (read-back pushti ke saath) safal, POS pull wahi order uthata hai', async () => {
    const lo = pastaOrder();
    await expect(submitQrOrder(cfg(), lo)).resolves.toBe(true);
    // POS taraf: wahi adapter pull jo live engine chalata hai
    const ad = getAdapter('supabase')!;
    const pulled = await ad.pull(cfg(), 'liveOrders', 0);
    expect(pulled.ok).toBe(true);
    const found = pulled.rows.find((r: any) => r.id === lo.id);
    expect(found?.orderNo).toBe(lo.orderNo);
    expect(found?.tableLabel).toBe('6');
    // Health ginati POS ko sach dikhati hai
    const health = await fetchGuestOrderHealth(cfg());
    expect(health).toMatchObject({ ok: true, count: 1, latestTs: lo.ts });
  });

  it('RLS band (policy gayab) ho to guest ko safalta NAHI milti — nakli "mil gaya" band', async () => {
    policyOn = false;
    await expect(submitQrOrder(cfg(), pastaOrder())).resolves.toBe(false);
    const health = await fetchGuestOrderHealth(cfg());
    expect(health.count).toBe(0);
  });

  it('server 201 de par row rakhe hi nahi (ghost) — read-back pushti fail pakadti hai', async () => {
    ghostMode = true;
    await expect(submitQrOrder(cfg(), pastaOrder(), 2)).resolves.toBe(false);
    await expect(fetchOwnOrder(cfg(), pastaOrder().id)).resolves.toBeNull();
  }, 15000);

  it('galat key par submit fail — koi chup-chaap safalta nahi', async () => {
    const bad = { ...cfg(), anonKey: 'sb_publishable_WRONG' } as CloudConfig;
    await expect(submitQrOrder(bad, pastaOrder())).resolves.toBe(false);
  });
});

describe('foodType ginati — filter chips + bina-type chetaavni', () => {
  const items = [
    { foodType: 'veg' }, { foodType: 'veg' }, { foodType: 'nonveg' },
    { foodType: 'egg' }, {}, { foodType: undefined },
  ] as any[];
  it('ginati asal data se; bina type wala sirf all me', () => {
    expect(foodTypeCounts(items)).toEqual({ all: 6, veg: 2, nonveg: 1, egg: 1, untyped: 2 });
    expect(countUntypedItems(items)).toBe(2);
  });
  it('snapshot typed item par foodType pakka bandhta hai, untyped par gadhta nahi', () => {
    const snap = menuSnapshot([
      { id: 'a', name: 'Dal', price: 100, category: 'Main', unit: 'plate', foodType: 'veg' },
      { id: 'b', name: 'Chicken', price: 300, category: 'Main', unit: 'plate', foodType: 'nonveg' },
      { id: 'c', name: 'Mystery', price: 50, category: 'Main', unit: 'plate' },
    ] as any, 'Shop', 1, {});
    expect(snap.items.map((i) => i.foodType)).toEqual(['veg', 'nonveg', undefined]);
  });
  it('sirf foodType badalne par bhi fingerprint badalta hai (naya version ki chetaavni)', () => {
    const base = [{ id: 'a', name: 'Dal', price: 100, category: 'Main', unit: 'plate' }] as any[];
    const s1 = menuSnapshot(base, 'Shop', 1, {});
    const s2 = menuSnapshot([{ ...base[0], foodType: 'veg' }], 'Shop', 1, {});
    expect(menuFingerprint(s1)).not.toBe(menuFingerprint(s2));
  });
});

describe('Zaffraan 407 — chinh coverage 407/407 (asal importer → snapshot)', () => {
  it('296 veg / 105 nonveg / 6 egg, bina-type 0', async () => {
    await db.products.clear();
    const menuV2 = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/zaffraan-dilli-menu.json'), 'utf8'));
    await importData(menuV2, { ...defaultImportOptions(), mode: 'replace' });
    const all = await db.products.toArray();
    const snap = menuSnapshot(all as any, 'Zaffraan Dilli', 1, {});
    expect(snap.items).toHaveLength(407);
    expect(foodTypeCounts(snap.items)).toEqual({ all: 407, veg: 296, nonveg: 105, egg: 6, untyped: 0 });
    expect(countUntypedItems(snap.items)).toBe(0);
  });
});

describe('FAIL 2 — UPI QR: snapshot bandish, toggle, asal UPI string', () => {
  const settings = {
    shopName: 'Zaffraan Dilli', upiAccounts: [{ vpa: 'zaffraan@okhdfcbank', payeeName: 'Zaffraan Dilli', isDefault: true }],
    integrations: {}, menuCategoryHours: [],
  } as any;
  it('snapshot me UPI ID + payee naam bandhta hai (default ON)', () => {
    const snap = buildShopSnapshot([], settings);
    expect(snap.pay?.upiVpa).toBe('zaffraan@okhdfcbank');
    expect(snap.pay?.upiPayee).toBe('Zaffraan Dilli');
  });
  it('toggle OFF par UPI jaankari published menu me jati hi nahi', () => {
    const snap = buildShopSnapshot([], { ...settings, qrGuestUpi: false });
    expect(snap.pay?.upiVpa).toBeUndefined();
    expect(snap.pay?.counterCash).toBe(true);
  });
  it('UPI string me asal payee + asal rakam; QR usi string se banta hai', async () => {
    const link = upiPayLink({ upiVpa: 'zaffraan@okhdfcbank', upiPayee: 'Zaffraan Dilli', providers: [], counterCash: true }, 500, 'Order QR-ABC123');
    expect(link).toContain('pa=zaffraan%40okhdfcbank');
    expect(link).toContain('pn=Zaffraan+Dilli');
    expect(link).toContain('am=500.00');
    expect(link).toContain('cu=INR');
    const dataUrl = await qrDataUrl(link!, 200);
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });
});

describe('source bandish — board, engine, guest page', () => {
  const src = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');
  it('board par Naya order column hai aur pure-new chhupane wala filter gaya', () => {
    const cfgSrc = src('src/lib/live/configs.ts');
    expect(cfgSrc).toContain("status: 'new', label: 'Naya order'");
    const live = src('src/pages/Live.tsx');
    expect(live).not.toContain("o.status !== 'new' || o.lines.some");
  });
  it('live engine me milaap-pull (reconciliation) + foreground pull hai', () => {
    const eng = src('src/lib/live/engine.ts');
    expect(eng).toContain('startReconOnly');
    expect(eng).toContain('visibilitychange');
  });
  it('guest page: sthayi cart patti, cart sheet, detail sheet, UPI QR', () => {
    const q = src('src/pages/QrOrder.tsx');
    expect(q).toContain('sticky bottom-3');
    expect(q).toContain("tt('Cart dekho')");
    expect(q).toContain("tt('Aapka cart')");
    expect(q).toContain('setDetailId');
    expect(q).toContain('qrDataUrl');
    expect(q).toContain("tt('UPI QR scan karke pay karein')");
    // filter chips ab ginati ke saath hamesha — purana hasNonveg/hasEgg bandish gaya
    expect(q).not.toContain('hasNonveg &&');
    expect(q).not.toContain('hasEgg &&');
    expect(q).toContain('foodCounts.nonveg');
  });
  it('Publish Centre: bina-type chetaavni + UPI toggle + health patti', () => {
    const m = src('src/pages/Menu.tsx');
    expect(m).toContain('countUntypedItems');
    expect(m).toContain("tt('Guest page par UPI payment dikhao (QR + UPI app button)')");
    expect(m).toContain('fetchGuestOrderHealth');
  });
});
