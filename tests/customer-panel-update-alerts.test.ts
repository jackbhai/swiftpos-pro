import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { finalizeSale, voidSale } from '../src/lib/sale';
import { customerStats } from '../src/lib/analytics';
import {
  customerBills, topItems, favouriteCategory, visitPattern, findSaleByInvoiceNo, daypartOf, weekdayIndex,
} from '../src/lib/customerInsights';
import { buildAlerts, visibleAlerts, unreadCount, markAlertsRead, dismissAlerts } from '../src/lib/alerts';
import { checkForUpdate, hasUpdate } from '../src/lib/pwa';
import { BUILD_ID } from '../src/lib/version';
import { db } from '../src/db/db';
import { useCart } from '../src/store/cart';
import { useSettings } from '../src/store/settings';
import type { CartLine, Product, Sale } from '../src/db/types';

const rice: Product = {
  id: 'p_rice', name: 'Basmati Rice 5kg', sku: 'R1', category: 'Grocery', unit: 'pkt',
  cost: 300, price: 450, stock: 50, lowStock: 1, gst: 0, active: true, trackStock: true,
  kind: 'product', createdAt: 0, updatedAt: 0,
} as Product;
const salt: Product = {
  id: 'p_salt', name: 'Salt 1kg', sku: 'S1', category: 'Grocery', unit: 'pkt',
  cost: 80, price: 120, stock: 50, lowStock: 1, gst: 0, active: true, trackStock: true,
  kind: 'product', createdAt: 0, updatedAt: 0,
} as Product;
const line = (p: Product, qty = 1): CartLine => ({
  id: 'l_' + p.id + Math.random(), productId: p.id, name: p.name, qty, price: p.price,
  basePrice: p.price, cost: p.cost, gst: p.gst, unit: p.unit, discount: 0, kind: p.kind,
} as CartLine);

const TABLES = ['products', 'sales', 'customers', 'stockLogs', 'ledger', 'workerLedger', 'packageAccounts', 'coupons', 'activity'] as const;

beforeEach(async () => {
  for (const t of TABLES) await (db as any)[t].clear();
  localStorage.clear();
  useSettings.setState({
    systemId: 'kirana' as any, workerServiceEnabled: false, loyaltyEnabled: false,
    language: 'en', billLanguage: 'en', billLangSections: {}, currency: '₹',
  });
  await db.products.bulkAdd([rice, salt]);
  await db.customers.add({ id: 'c1', name: 'Ramesh', phone: '9811012345', points: 0, credit: 0, totalSpend: 0, visits: 0, createdAt: 0 } as any);
  useCart.setState({ lines: [], customerId: 'c1', customerName: 'Ramesh', coupon: null, billDiscount: 0, pointsRedeemed: 0, exchange: null });
});

describe('Hissa 1 — Customer Panel ke number Customers list se milte hain', () => {
  it('finalizeSale ke 3 bills: lifetime/orders/avg panel aur list me ek hi', async () => {
    // finalizeSale har bill ke baad cart (customer samet) saaf kar
    // deta hai — isliye har bill se pehle customer dobara jodo.
    const setCart = (lines: CartLine[]) => useCart.setState({ lines, customerId: 'c1', customerName: 'Ramesh' });
    setCart([line(rice)]);
    const s1 = await finalizeSale({ payMode: 'cash' });
    setCart([line(salt, 2)]);
    const s2 = await finalizeSale({ payMode: 'upi' });
    setCart([line(rice)]);
    const s3 = await finalizeSale({ payMode: 'cash' });

    const all = await db.sales.toArray() as Sale[];
    // List wali ginati (customerStats) — panel bhi yahi dikhata hai
    const st = customerStats(all).get('c1')!;
    expect(st.orders).toBe(3);
    expect(st.spend).toBe(450 + 240 + 450);
    // Panel ki bills list — void samet kul 3
    const bills = customerBills(all, 'c1');
    expect(bills).toHaveLength(3);
    expect(bills[0].ts).toBeGreaterThanOrEqual(bills[2].ts); // naye se purana
    // Top items: rice qty 2 / ₹900, salt qty 2 / ₹240
    const tops = topItems(all, 'c1');
    expect(tops.byAmount[0]).toMatchObject({ name: 'Basmati Rice 5kg', qty: 2, amount: 900, bills: 2 });
    expect(tops.byQty[0].amount).toBe(900);
    const saltTop = tops.byQty.find((r) => r.name === 'Salt 1kg')!;
    expect(saltTop).toMatchObject({ qty: 2, amount: 240, bills: 1 });
    // Scan khoj — asal invoice numbers par
    expect(findSaleByInvoiceNo(all, s1.invoiceNo)?.id).toBe(s1.id);
    expect(findSaleByInvoiceNo(all, s2.invoiceNo.toLowerCase())?.id).toBe(s2.id);
    expect(findSaleByInvoiceNo(all, '  ' + s3.invoiceNo + ' ')?.id).toBe(s3.id);
    expect(findSaleByInvoiceNo(all, 'INV-99999')).toBeUndefined();
    expect(findSaleByInvoiceNo(all, s1.invoiceNo.slice(0, -2))).toBeUndefined(); // aadha number nahi chalega

    // Ek bill void → kharidi wali ginati ghategi, bills list me VOID ke saath rahega
    await voidSale(s3.id);
    const all2 = await db.sales.toArray() as Sale[];
    const st2 = customerStats(all2).get('c1')!;
    expect(st2.orders).toBe(2);
    expect(st2.spend).toBe(690);
    expect(customerBills(all2, 'c1')).toHaveLength(3);
    // Void wala rice bill top-items se bahar — bacha hua rice ₹450 hi top
    expect(topItems(all2, 'c1').byAmount[0]).toMatchObject({ name: 'Basmati Rice 5kg', amount: 450, qty: 1, bills: 1 });
  });

  it('khaali customer — koi bill nahi, panel ke hisse khaali par saaf', () => {
    const all: Sale[] = [];
    expect(customerBills(all, 'cX')).toEqual([]);
    expect(topItems(all, 'cX')).toEqual({ byQty: [], byAmount: [] });
    const pat = visitPattern(all, 'cX');
    expect(pat.bills).toBe(0);
    expect(pat.peakWeekday).toBeNull();
    expect(pat.avgGapDays).toBeNull();
  });
});

describe('Hissa 1 — Pattern: kab shopping karta hai', () => {
  const onWeekday = (weekday: number, hour: number, weeksLater = 0): number => {
    const d = new Date(2026, 10, 2, hour, 15); // 2 Nov 2026 se shuru
    while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
    d.setDate(d.getDate() + weeksLater * 7);
    return d.getTime();
  };
  const mkSale = (ts: number, id: string): Sale => ({
    id, invoiceNo: 'INV-' + id, ts, customerId: 'c9', lines: [line(rice)],
    total: 450, status: 'completed',
  } as Sale);

  it('4 Shanivaar shaam + 2 Budhvaar subah → peak Shanivaar/shaam pakda jata hai', () => {
    const sales: Sale[] = [
      mkSale(onWeekday(6, 18, 0), 'a'), mkSale(onWeekday(6, 19, 1), 'b'),
      mkSale(onWeekday(6, 18, 2), 'c'), mkSale(onWeekday(6, 20, 3), 'd'),
      mkSale(onWeekday(3, 10, 0), 'e'), mkSale(onWeekday(3, 11, 1), 'f'),
      // void wala bill pattern me nahi ghusna chahiye
      { ...mkSale(onWeekday(1, 9, 0), 'g'), status: 'void' } as Sale,
    ];
    const pat = visitPattern(sales, 'c9');
    expect(pat.bills).toBe(6);
    expect(pat.peakWeekday).toBe(5); // Somvaar=0 … Shanivaar=5
    expect(pat.weekday[5]).toBe(4);
    expect(pat.weekday[2]).toBe(2); // Budhvaar
    expect(pat.peakDaypart).toBe('evening');
    expect(pat.dayparts.evening).toBe(4);
    expect(pat.dayparts.morning).toBe(2);
    expect(pat.avgGapDays).not.toBeNull();
    expect(pat.avgGapDays!).toBeGreaterThan(0);
    expect(weekdayIndex(onWeekday(6, 18))).toBe(5);
    expect(daypartOf(onWeekday(6, 18))).toBe('evening');
  });

  it('pasandeeda category rakam se banti hai', () => {
    const sales: Sale[] = [
      { ...mkSale(onWeekday(6, 18), 'a'), lines: [line(rice), line(salt)] } as Sale,
      { ...mkSale(onWeekday(6, 18, 1), 'b'), lines: [line(rice)] } as Sale,
    ];
    const catOf = (pid: string) => (pid === 'p_rice' ? 'Grocery' : 'Household');
    expect(favouriteCategory(sales, 'c9', catOf)).toBe('Grocery');
    expect(favouriteCategory(sales, 'c9', () => undefined)).toBeNull();
  });
});

describe('Hissa 4 — Alerts: har ginati asal data se', () => {
  const prod = (over: Partial<Product>): Product => ({
    id: 'p_' + Math.random(), name: 'Item', category: 'G', unit: 'pc', cost: 10, price: 20,
    stock: 10, lowStock: 2, gst: 0, active: true, trackStock: true, kind: 'product',
    createdAt: 0, updatedAt: 0, ...over,
  } as Product);
  const dayMs = 864e5;
  const iso = (ts: number) => new Date(ts).toISOString().slice(0, 10);
  const baseInput = () => {
    const now = Date.now();
    return {
      hasUpdate: false,
      products: [
        prod({ stock: 0 }), prod({ stock: 0 }),                    // 2 out
        prod({ stock: 1 }), prod({ stock: 2 }), prod({ stock: 1 }), // 3 low (lowStock=2)
        prod({ stock: 9 }),                                          // ok
        prod({ stock: 5, expiry: iso(now - dayMs) }),                // expired
        prod({ stock: 5, expiry: iso(now + 10 * dayMs) }),           // soon (30d window)
        prod({ stock: 5, expiry: iso(now + 90 * dayMs) }),           // fresh
        prod({ stock: 0, active: false }),                           // inactive — ginati me nahi
      ],
      customers: [
        { id: 'c1', name: 'Bada Baki', credit: 5000 } as any,
        { id: 'c2', name: 'Chhota Baki', credit: 3000 } as any,
        { id: 'c3', name: 'Saaf', credit: 0 } as any,
        { id: 'c4', name: 'Jama Wala', credit: -700 } as any,
      ],
      expiryAlertDays: 30,
      lastBackup: 0,
      backupReminderDays: 7,
      nudges: [
        { id: 'n1', severity: 'warn' as const, title: 'Nudge ek', to: '/reports' },
        { id: 'n2', severity: 'info' as const, title: 'Nudge do', to: '/offers' },
        { id: 'n3', severity: 'info' as const, title: 'Nudge teen — nahi aana chahiye', to: '/x' },
      ],
      now,
    };
  };

  it('stock/dues/expiry/backup/nudge — sab ginatiyaan theek', () => {
    const alerts = buildAlerts(baseInput());
    const by = (k: string) => alerts.find((a) => a.kind === k);
    expect(by('update')).toBeUndefined();
    expect(by('outstock')).toMatchObject({ count: 2, severity: 'critical', to: '/inventory?filter=out' });
    expect(by('lowstock')).toMatchObject({ count: 3, to: '/inventory?filter=low' });
    expect(by('dues')).toMatchObject({ count: 2, amount: 8000, name: 'Bada Baki', to: '/ledger' });
    const exp = alerts.filter((a) => a.kind === 'expiry');
    expect(exp).toHaveLength(2);
    expect(exp[0]).toMatchObject({ count: 1, severity: 'critical' }); // expired pehle
    expect(exp[1]).toMatchObject({ count: 1, severity: 'warn' });     // soon baad me
    expect(by('backup')).toBeDefined(); // kabhi backup nahi hua
    const nudges = alerts.filter((a) => a.kind === 'nudge');
    expect(nudges).toHaveLength(2); // sirf upar wale 2
    expect(nudges.map((n) => n.nudgeId)).toEqual(['n1', 'n2']);
  });

  it('update sabse pehle; taaza backup par backup alert nahi', () => {
    const inp = baseInput();
    inp.hasUpdate = true;
    inp.lastBackup = inp.now;
    const alerts = buildAlerts(inp);
    expect(alerts[0].kind).toBe('update');
    expect(alerts.find((a) => a.kind === 'backup')).toBeUndefined();
  });

  it('purana backup (7+ din) → alert dinon ki ginati ke saath', () => {
    const inp = baseInput();
    inp.lastBackup = inp.now - 9 * dayMs; // inp.now se bandha — taaza Date.now() se ms-race me ginati 8 ho jati thi
    const b = buildAlerts(inp).find((a) => a.kind === 'backup')!;
    expect(b.count).toBe(9);
  });

  it('read/dismiss: badge ginati aur panel suchi sahi badalti hai', () => {
    const alerts = buildAlerts(baseInput());
    expect(unreadCount(alerts)).toBe(alerts.length);
    markAlertsRead(alerts.map((a) => a.id));
    expect(unreadCount(alerts)).toBe(0);
    const low = alerts.find((a) => a.kind === 'lowstock')!;
    dismissAlerts([low.id]);
    expect(visibleAlerts(alerts).find((a) => a.kind === 'lowstock')).toBeUndefined();
    // Haalat badli (3 → 4 low) to naya alert phir dikhega
    const inp = baseInput();
    inp.products = [...inp.products, prod({ stock: 1 })];
    const alerts2 = buildAlerts(inp);
    expect(visibleAlerts(alerts2).find((a) => a.kind === 'lowstock')).toMatchObject({ count: 4 });
    expect(unreadCount(alerts2)).toBeGreaterThan(0);
  });
});

describe('Hissa 3 — Update check: teen jawab', () => {
  it('build stamp ka format date-based hai', () => {
    expect(BUILD_ID).toMatch(/^\d{4}-\d{2}-\d{2}-\d{4}$/);
  });

  it('offline → offline; waiting worker → update; kuch naya nahi → latest', async () => {
    const fakeReg: any = {
      waiting: null, installing: null,
      update: async () => {},
      addEventListener: () => {},
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: async () => fakeReg, controller: { scriptURL: 'sw.js' }, addEventListener: () => {} },
    });
    // Offline pehle (registration cache se pehle hi ruk jata hai)
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    expect(await checkForUpdate()).toBe('offline');
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    // Kuch naya nahi
    expect(await checkForUpdate()).toBe('latest');
    expect(hasUpdate()).toBe(false);
    // Waiting worker pada hai → update uplabdh
    fakeReg.waiting = { postMessage: () => {} };
    expect(await checkForUpdate()).toBe('update');
    expect(hasUpdate()).toBe(true);
  });
});
