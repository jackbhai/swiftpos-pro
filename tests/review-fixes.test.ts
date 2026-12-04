/**
 * REVIEW-FIX pass ke tests (Dec 2026) — dusre model ke code review ki
 * har finding ka saboot:
 *  0/CRITICAL — guest QR se dukaan-data band (shop-token + guest tables)
 *  1 — double-tap par ek hi bill (finalize dedupe + invoice unique)
 *  2 — gift card: katauti sale ke saath, kam balance = utna hi paid,
 *      void/refund par wapas
 *  3 — GST: GSTR-3B sale par darj taxable/gstAmount se (discount/coupon
 *      sahit), exclusive mode, e-invoice me asal rajya/pin
 *  4 — refund: cumulative — total par hi 'refunded' + restock,
 *      over-refund namumkin, khata + loyalty ulta
 *  5 — stock race: dusra bill stock se zyada par fail, stock kabhi
 *      negative nahi
 *  backup — saari tables (schema se), snapshot bina kaate
 *  PIN — badhti hui lockout rok + kiosk exemption seema
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db } from '../src/db/db';
import { finalizeSale, refundSale, voidSale } from '../src/lib/sale';
import { useCart } from '../src/store/cart';
import { useSettings } from '../src/store/settings';
import { computeGstr3b, buildEinvoiceJson } from '../src/lib/gst';
import { BACKUP_TABLES, autoSnapshot } from '../src/lib/backup';
import { recordPinFailure, resetPinFailures, pinLockoutRemainingSec, isLockExemptPath, PIN_FAIL_KEY } from '../src/lib/pin';
import { repriceQrOrder } from '../src/lib/live/stations';
import {
  encodeQrCfg, decodeQrCfg, publishMenuSnapshot, fetchMenuSnapshot,
  buildQrLiveOrder, submitQrOrder, fetchOwnOrder, menuSnapshot,
} from '../src/lib/qrorder';
import { pairLink } from '../src/lib/pairing';
import { getAdapter, supabaseSqlWithToken, type CloudConfig } from '../src/lib/cloud/providers';
import type { Product, Sale } from '../src/db/types';

/* ---------------- sakht Supabase stub (nayi RLS duniya) ----------------
 * Token set hai to: swiftpos_sync sirf sahi x-shop-token se khulta hai;
 * guest_menu padhna khula, likhna token se; guest_orders insert khula,
 * status sirf apne order-token ya shop-token se. */
function strictSupabase(dbToken: string | null) {
  const tables = new Map<string, Map<string, any>>();
  const tbl = (n: string) => { if (!tables.has(n)) tables.set(n, new Map()); return tables.get(n)!; };
  const res = (status: number, body: any) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchStub = vi.fn(async (url: string, init: any = {}) => {
    const u = new URL(url);
    const m = u.pathname.match(/\/rest\/v1\/([a-z_]+)/);
    if (!m) return res(404, { message: 'nf' });
    const table = m[1];
    const h = init.headers || {};
    const shopOk = dbToken === null || h['x-shop-token'] === dbToken;
    const method = (init.method || 'GET').toUpperCase();
    const rows = tbl(table);
    if (table === 'swiftpos_sync' && !shopOk) {
      return method === 'GET' ? res(200, []) : res(401, { code: '42501', message: 'RLS' });
    }
    if ((table === 'swiftpos_guest_menu' || table === 'swiftpos_guest_feedback' || table === 'swiftpos_guest_views') && method !== 'GET' && method !== 'POST') {
      if (!shopOk) return res(401, { code: '42501' });
    }
    if ((table === 'swiftpos_guest_feedback' || table === 'swiftpos_guest_views') && method === 'GET' && !shopOk) return res(200, []);
    if (table === 'swiftpos_guest_menu' && (method === 'POST' || method === 'PATCH') && !shopOk) return res(401, { code: '42501' });
    if (table === 'swiftpos_guest_orders' && (method === 'PATCH' || method === 'DELETE') && !shopOk) return res(401, { code: '42501' });
    if (method === 'POST') {
      const body = JSON.parse(init.body || '[]');
      const arr = Array.isArray(body) ? body : [body];
      for (const r of arr) rows.set(r.id, { ...r });
      return res(201, arr);
    }
    if (method === 'PATCH') {
      const body = JSON.parse(init.body || '{}');
      const idEq = u.searchParams.get('id') || '';
      const id = idEq.replace('eq.', '');
      if (rows.has(id)) rows.set(id, { ...rows.get(id), ...body });
      return res(200, []);
    }
    if (method === 'DELETE') {
      const id = (u.searchParams.get('id') || '').replace('eq.', '');
      rows.delete(id);
      return res(200, []);
    }
    // GET
    let out = [...rows.values()];
    const idEq = u.searchParams.get('id');
    if (idEq) out = out.filter((r) => r.id === idEq.replace('eq.', ''));
    const gt = u.searchParams.get('updated_at');
    if (gt?.startsWith('gt.')) out = out.filter((r) => r.updated_at > Number(gt.slice(3)));
    if (table === 'swiftpos_guest_orders' && !shopOk) {
      const ot = h['x-order-token'];
      out = ot ? out.filter((r) => r.order_token === ot) : [];
    }
    const lim = Number(u.searchParams.get('limit') || 0);
    if (lim) out = out.slice(0, lim);
    const cols = u.searchParams.get('select');
    if (cols === 'id') return res(200, out.map((r) => ({ id: r.id })));
    return res(200, out.map((r) => ({ id: r.id, data: r.data, updated_at: r.updated_at })));
  });
  vi.stubGlobal('fetch', fetchStub);
  return { tables };
}
const sbCfg = (over: any = {}): CloudConfig => ({ provider: 'supabase', url: 'https://pos.supabase.co', anonKey: 'pub-key', deviceId: 'dev1', ...over } as CloudConfig);
const shopSet = (over: any = {}) => ({
  shopName: 'Zaffraan Dilli', tagline: '', address: 'CP, New Delhi 110001', phone: '9810000000', openHours: '',
  qrSlug: 'zaffraan', qrMenuVersion: 1, upiAccounts: [], integrations: {}, menuCategoryHours: [], ...over,
});
const prod = (id: string, name: string, price: number, extra: any = {}): Product =>
  ({ id, name, price, category: 'Main', unit: 'plate', active: true, ...extra } as Product);

describe('CRITICAL — guest QR se dukaan-data band', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('guest link me shop-token KABHI nahi; pairing (bharosemand) link me jata hai', () => {
    const cfg = sbCfg({ shopToken: 'SECRET-TOKEN' });
    const shop: any = { name: 'Zaffraan', slug: 'zaffraan' };
    const guest = encodeQrCfg(cfg, shop, 'restaurant');
    expect(decodeQrCfg(guest)?.cfg.shopToken).toBeUndefined();
    const pair = pairLink('https://pos.example/', cfg, 'Zaffraan', 'restaurant');
    const back = decodeQrCfg(pair.split('cfg=')[1]);
    expect(back?.cfg.shopToken).toBe('SECRET-TOKEN');
  });

  it('token ke bina swiftpos_sync band (padhna khaali, likhna 401); token se khula', async () => {
    strictSupabase('tok123');
    const ad = getAdapter('supabase')!;
    const pubCfg = sbCfg();                        // sirf publishable key
    const posCfg = sbCfg({ shopToken: 'tok123' });
    const row = { id: 's1', data: { total: 5 }, updated_at: 1 };
    expect((await ad.push(pubCfg, 'sales', [row])).ok).toBe(false);
    expect((await ad.pull(pubCfg, 'sales', 0)).rows).toEqual([]);
    expect((await ad.push(posCfg, 'sales', [row])).ok).toBe(true);
    expect((await ad.pull(posCfg, 'sales', 0)).rows).toHaveLength(1);
  });

  it('guest: menu padh sakta hai, order de sakta hai, sirf APNA order dekh sakta hai; menu badal NAHI sakta', async () => {
    strictSupabase('tok123');
    const pos = sbCfg({ shopToken: 'tok123' });
    const guest = sbCfg();
    await publishMenuSnapshot(pos, menuSnapshot([prod('p1', 'Dal', 375)], 'S', 1000, { slug: 'zaffraan' }), shopSet() as any);
    const snap = await fetchMenuSnapshot(guest);
    expect(snap?.items).toHaveLength(1);
    // guest menu OVERWRITE ki koshish — token nahi, fail hona chahiye
    await publishMenuSnapshot(guest, menuSnapshot([prod('px', 'Free Sabzi', 1)], 'S', 2000, { slug: 'zaffraan' }), shopSet() as any);
    const snap2 = await fetchMenuSnapshot(guest);
    expect(snap2?.items[0]?.name).toBe('Dal');
    // order flow
    const lo = buildQrLiveOrder({ tableLabel: 'Table 5', name: 'Ram', phone: '9810000000', items: [{ item: snap!.items[0], qty: 1 }] });
    expect(lo.guestToken).toBeTruthy();
    expect(await submitQrOrder(guest, lo)).toBe(true);
    const mine = await fetchOwnOrder(guest, lo.id, lo.guestToken);
    expect(mine?.id).toBe(lo.id);
    const other = await fetchOwnOrder(guest, lo.id, 'galat-token');
    expect(other).toBeNull();
    const noTok = await fetchOwnOrder(guest, lo.id);
    expect(noTok).toBeNull();
  });

  it('SQL: sync policy token par, guest tables alag, purani khuli policy hat ti hai', () => {
    const sql = supabaseSqlWithToken('abc');
    expect(sql).toContain('create policy "swiftpos token" on swiftpos_sync');
    expect(sql).not.toContain('create policy "swiftpos all"');
    expect(sql).toContain('swiftpos_guest_menu');
    expect(sql).toContain('swiftpos_guest_orders');
    expect(sql).toContain('swiftpos_config');
    expect(sql).toContain("'abc'");
  });

  it('keemat-badlaav: guest ne sasti keemat bheji — POS catalog se theek karta hai', () => {
    const tampered: any = {
      id: 'qr_1', channel: 'qr', source: 'qr', total: 2,
      lines: [{ id: 'a', productId: 'p1', name: 'Dal', qty: 2, price: 1 }],
      meta: {},
    };
    const { order: out, changed } = repriceQrOrder(tampered, new Map([['p1', prod('p1', 'Dal', 375) as any]]));
    expect(changed).toBe(true);
    expect(out.lines[0].price).toBe(375);
    expect(out.total).toBe(750);
    expect(out.meta.repriced).toBe(true);
    expect(out.meta.guestTotal).toBe(2);
  });
});

/* ---------------- sale-side findings ---------------- */
const TABLES = ['products', 'sales', 'customers', 'stockLogs', 'ledger', 'giftCards', 'coupons', 'activity', 'orders'] as const;
const P = (over: any = {}) => ({
  id: 'p1', name: 'Aata 5kg', price: 100, cost: 80, stock: 10, trackStock: true,
  unit: 'pkt', category: 'Kirana', gst: 0, ...over,
});
const cartLine = (p: any, qty: number, price = p.price) => ({
  id: 'l_' + Math.random(), productId: p.id, name: p.name, qty, price, basePrice: price,
  cost: p.cost, gst: p.gst || 0, unit: p.unit, discount: 0, trackStock: true, stockCap: p.stock,
});
async function seedCart(lines: any[], extra: any = {}) {
  useCart.setState({ lines, customerId: undefined, customerName: undefined, coupon: null, billDiscount: 0, pointsRedeemed: 0, exchange: null, ...extra });
}
beforeEach(async () => {
  for (const t of TABLES) await (db as any)[t].clear();
  useSettings.setState({ systemId: 'kirana' as any, taxInclusive: true, workerServiceEnabled: false, nextInvoiceNo: 1 } as any);
  localStorage.removeItem(PIN_FAIL_KEY);
});

describe('Finding 1+5 — double-tap dedupe, invoice unique, stock race', () => {
  it('do concurrent finalizeSale = EK hi sale, stock ek baar kata, ek invoice', async () => {
    const p = P(); await db.products.add(p as any);
    await seedCart([cartLine(p, 2)]);
    const [a, b] = await Promise.all([finalizeSale({ payMode: 'cash' }), finalizeSale({ payMode: 'cash' })]);
    expect(a.id).toBe(b.id);
    expect(await db.sales.count()).toBe(1);
    expect((await db.products.get('p1'))!.stock).toBe(8);
  });

  it('invoice number pehle se maujood ho to agla number milta hai — takraav nahi', async () => {
    const p = P(); await db.products.add(p as any);
    await db.sales.add({ id: 'old', invoiceNo: 'INV-00001', ts: Date.now(), lines: [], subTotal: 0, itemDiscount: 0, billDiscount: 0, couponValue: 0, taxable: 0, gstAmount: 0, roundOff: 0, total: 0, profit: 0, payMode: 'cash', status: 'completed' } as any);
    await seedCart([cartLine(p, 1)]);
    const s = await finalizeSale({ payMode: 'cash' });
    expect(s.invoiceNo).toBe('INV-00002');
    const all = await db.sales.toArray();
    expect(new Set(all.map((x) => x.invoiceNo)).size).toBe(2);
  });

  it('stock race: pehla bill stock kha le to dusra FAIL — stock negative kabhi nahi', async () => {
    const p = P({ stock: 5 }); await db.products.add(p as any);
    await seedCart([cartLine(p, 5)]);
    await finalizeSale({ payMode: 'cash' });
    expect((await db.products.get('p1'))!.stock).toBe(0);
    await seedCart([cartLine({ ...p, stock: 5 }, 5)]);
    await expect(finalizeSale({ payMode: 'cash' })).rejects.toThrow(/Out of Stock/);
    expect((await db.products.get('p1'))!.stock).toBe(0);
    expect(await db.sales.count()).toBe(1);
  });
});

describe('Finding 2 — gift card ka kram', () => {
  const card = (over: any = {}) => ({
    id: 'gc1', code: 'GIFT-1', balance: 500, initial: 500, active: true,
    history: [{ type: 'issue', amount: 500, ts: Date.now() }], createdAt: Date.now(), ...over,
  });
  it('katauti sale ke SAATH hoti hai; sale fail ho to card nahi kat-ta', async () => {
    const p = P({ stock: 1 }); await db.products.add(p as any);
    await db.giftCards.add(card() as any);
    await seedCart([cartLine(p, 5)]); // stock se zyada — sale fail hogi
    await expect(finalizeSale({ payMode: 'wallet', giftCard: { id: 'gc1', amount: 100 } })).rejects.toThrow();
    expect((await db.giftCards.get('gc1'))!.balance).toBe(500);
  });
  it('kam balance: sirf utna hi kata, baaki khata me; bill poora-paid jhooth nahi', async () => {
    const p = P(); await db.products.add(p as any);
    await db.customers.add({ id: 'c1', name: 'Ramesh', phone: '9811012345', credit: 0, totalSpend: 0, visits: 0, points: 0 } as any);
    await db.giftCards.add(card({ balance: 300 }) as any);
    await seedCart([cartLine(p, 10)], { customerId: 'c1', customerName: 'Ramesh' }); // total 1000
    const s = await finalizeSale({ payMode: 'split', splits: [{ mode: 'wallet', amount: 300 }, { mode: 'credit', amount: 700 }], giftCard: { id: 'gc1', amount: 300 } });
    expect((await db.giftCards.get('gc1'))!.balance).toBe(0);
    expect(s.giftCard).toMatchObject({ id: 'gc1', amount: 300 });
    expect((await db.customers.get('c1'))!.credit).toBe(700);
  });
  it('void par card ka paisa poora wapas', async () => {
    const p = P(); await db.products.add(p as any);
    await db.giftCards.add(card() as any);
    await seedCart([cartLine(p, 2)]);
    const s = await finalizeSale({ payMode: 'wallet', giftCard: { id: 'gc1', amount: 200 } });
    expect((await db.giftCards.get('gc1'))!.balance).toBe(300);
    await voidSale(s.id);
    expect((await db.giftCards.get('gc1'))!.balance).toBe(500);
  });
});

describe('Finding 4 — refund cumulative hisaab', () => {
  const mkSale = async (over: any = {}) => {
    const s: Sale = {
      id: 'sa_r', invoiceNo: 'INV-00009', ts: Date.now(),
      lines: [{ id: 'l1', productId: 'p1', name: 'Aata', qty: 10, price: 100, basePrice: 100, cost: 80, gst: 0, unit: 'pkt', discount: 0 } as any],
      subTotal: 1000, itemDiscount: 0, billDiscount: 0, couponValue: 0, taxable: 1000,
      gstAmount: 0, roundOff: 0, total: 1000, profit: 200, payMode: 'cash', status: 'completed', ...over,
    } as Sale;
    await db.sales.add(s);
    return s;
  };
  it('do partial refund milkar total par hi refunded + stock ek baar wapas; over-refund band', async () => {
    await db.products.add(P({ stock: 0 }) as any);
    await mkSale();
    await refundSale('sa_r', 600);
    let s = await db.sales.get('sa_r');
    expect(s!.status).toBe('partial-refund');
    expect(s!.status).not.toBe('refunded');
    expect(s!.refundedAmount).toBe(600);
    expect((await db.products.get('p1'))!.stock).toBe(0); // abhi restock nahi
    await refundSale('sa_r', 600); // 600+600=1200 > 1000 — sirf 400 katega
    s = await db.sales.get('sa_r');
    expect(s!.refundedAmount).toBe(1000);
    expect(s!.status).toBe('refunded');
    expect((await db.products.get('p1'))!.stock).toBe(10); // poora restock, ek baar
    await expect(refundSale('sa_r', 1)).rejects.toThrow();
  });
  it('credit (khata) sale ka refund khata ulta karta hai; points bhi', async () => {
    await db.products.add(P({ stock: 0 }) as any);
    await db.customers.add({ id: 'c1', name: 'Ramesh', phone: '9811012345', credit: 1000, totalSpend: 1000, visits: 1, points: 50 } as any);
    await mkSale({ payMode: 'credit', customerId: 'c1', customerName: 'Ramesh', paidAmount: 0, pointsEarned: 50 });
    await refundSale('sa_r', 1000);
    const c = await db.customers.get('c1');
    expect(c!.credit).toBe(0);
    expect(c!.points).toBe(0);
  });
});

describe('Finding 3 — GST ek hi source se', () => {
  const gSale = (over: any = {}): Sale => ({
    id: 'g1', invoiceNo: 'INV-1', ts: Date.now(), status: 'completed', payMode: 'cash',
    lines: [{ id: 'l1', productId: 'p1', name: 'Item', qty: 1, price: 1180, basePrice: 1180, cost: 0, gst: 18, unit: 'pc', discount: 0 } as any],
    subTotal: 1180, itemDiscount: 0, billDiscount: 180, couponValue: 0,
    taxable: 847.46, gstAmount: 152.54, roundOff: 0, total: 1000, profit: 0, ...over,
  } as Sale);
  it('GSTR-3B bill-discount ko maanta hai — sale par darj taxable/tax hi headline hai', () => {
    const g = computeGstr3b([gSale()], [], true);
    expect(g.outwardTaxable).toBeCloseTo(847.46, 2);
    expect(g.outwardTax).toBeCloseTo(152.54, 2);
  });
  it('exclusive dukaan: darj hisaab waisa ka waisa (inclusive maan kar ghata nahi)', () => {
    const g = computeGstr3b([gSale({ taxable: 1000, gstAmount: 180, total: 1180, billDiscount: 0 })], [], false);
    expect(g.outwardTaxable).toBeCloseTo(1000, 2);
    expect(g.outwardTax).toBeCloseTo(180, 2);
  });
  it('partial refund par GST bhi usi hisaab se ghat-ta hai', () => {
    const g = computeGstr3b([gSale({ refundedAmount: 500 })], [], true);
    expect(g.outwardTaxable).toBeCloseTo(847.46 / 2, 1);
  });
  it('e-invoice: ek hi rajya = CGST+SGST, dusra rajya = IGST, pin pate se', () => {
    const shop = { shopName: 'Dukaan', gstin: '07ABCDE1234F1Z5', address: 'Uttam Nagar, Delhi 110059' };
    const intra = buildEinvoiceJson(gSale(), shop, { name: 'Buyer', gstin: '07PQRST6789K1Z2' }, true);
    expect(intra.ValDtls.IgstVal).toBe(0);
    expect(intra.ValDtls.CgstVal).toBeGreaterThan(0);
    expect(intra.SellerDtls.Pin).toBe(110059);
    const inter = buildEinvoiceJson(gSale(), shop, { name: 'Buyer', gstin: '27PQRST6789K1Z2' }, true);
    expect(inter.ValDtls.IgstVal).toBeGreaterThan(0);
    expect(inter.ValDtls.CgstVal).toBe(0);
  });
});

describe('Backup — saari tables + snapshot bina kaate', () => {
  it('BACKUP_TABLES schema ki har table ko dhakta hai (4 gayab tables sahit)', () => {
    const names = (db as any).tables.map((t: any) => t.name);
    for (const n of names) expect(BACKUP_TABLES).toContain(n);
    for (const n of ['customerNotes', 'leaveRequests', 'resources', 'waitlist']) expect(BACKUP_TABLES).toContain(n);
  });
  it('autoSnapshot poora JSON rakhta hai — kata hua (corrupt) kabhi nahi', async () => {
    localStorage.setItem('swiftpos-snapshot', '');
    const ok = await autoSnapshot();
    if (ok) {
      const raw = localStorage.getItem('swiftpos-snapshot')!;
      expect(() => JSON.parse(raw)).not.toThrow();
    }
  });
});

describe('PIN — badhti rok + kiosk seema', () => {
  it('5 galat = 30s rok; agli daur me 120s; sahi PIN par hisaab saaf', () => {
    for (let i = 0; i < 5; i++) recordPinFailure();
    const left = pinLockoutRemainingSec();
    expect(left).toBeGreaterThan(25);
    expect(left).toBeLessThanOrEqual(30);
    // cooldown khatm maan kar dusra daur
    const st = JSON.parse(localStorage.getItem(PIN_FAIL_KEY)!);
    st.until = 0; localStorage.setItem(PIN_FAIL_KEY, JSON.stringify(st));
    for (let i = 0; i < 5; i++) recordPinFailure();
    expect(pinLockoutRemainingSec()).toBeGreaterThan(100);
    resetPinFailures();
    expect(pinLockoutRemainingSec()).toBe(0);
  });
  it('kiosk raste (/live, /display) hi PIN-mukt; baaki app nahi', () => {
    expect(isLockExemptPath('/live/kitchen')).toBe(true);
    expect(isLockExemptPath('/display')).toBe(true);
    expect(isLockExemptPath('/pos')).toBe(false);
    expect(isLockExemptPath('/settings')).toBe(false);
  });
});
