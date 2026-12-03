import { describe, it, expect, beforeEach } from 'vitest';
import { money, moneyShort, normZero } from '../src/lib/format';
import { expiryBuckets, expiryState } from '../src/lib/calc';
import { dailySeries, paymentMix, hourlyTotals, customerStats, salesInRange } from '../src/lib/analytics';
import { selectPayMode, isPayModeActive, PAY_MODE_IDS } from '../src/lib/payModes';
import { validateBackup } from '../src/lib/backup';
import { creditPortionOf, orderForSale } from '../src/lib/sale';
import { seedCustomerNames } from '../src/db/seed';
import { useCart } from '../src/store/cart';
import { useSettings } from '../src/store/settings';
import { useBillMeta } from '../src/store/billMeta';
import type { Product, Sale } from '../src/db/types';

const day = 864e5;
const mkSale = (over: Partial<Sale> = {}): Sale => ({
  id: 's_' + Math.random().toString(36).slice(2), invoiceNo: 'INV-00001', ts: Date.now(),
  lines: [], subTotal: 100, itemDiscount: 0, billDiscount: 0, couponValue: 0, taxable: 100,
  gstAmount: 5, roundOff: 0, total: 105, profit: 30, payMode: 'cash', status: 'completed',
  ...over,
} as Sale);
const mkProduct = (over: Partial<Product> = {}): Product => ({
  id: 'p_' + Math.random().toString(36).slice(2), name: 'X', category: 'C', price: 10, cost: 6,
  gst: 5, unit: 'pc', stock: 10, minStock: 2, lowStock: 2, type: 'product', trackStock: true,
  active: true, favorite: false, createdAt: 0, updatedAt: 0, ...over,
} as Product);
const iso = (d: Date) => d.toISOString().slice(0, 10);

describe('-0 currency formatting', () => {
  it('never renders a negative zero', () => {
    expect(money(-0)).toBe('₹0.00');
    expect(money(-(0 + 0 + 0))).toBe('₹0.00');
    expect(money(-0.001)).toBe('₹0.00');
    expect(moneyShort(-0)).not.toContain('-');
    expect(normZero(-0.0049)).toBe(0);
    expect(normZero(-12.5)).toBe(-12.5);
    expect(money(-12.5)).toContain('-12.50');
  });
});

describe('dashboard chart aggregation (shared with Reports)', () => {
  // Now ko din ke beech (12:00) bandha — aadhi-raat ke turant baad ki ghadi me
  // now-1000 wali bikri "kal" ki bucket me fisal jati thi.
  const now = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime(); })();
  const sales = [
    mkSale({ ts: now - 1000, total: 200, profit: 60, payMode: 'cash' }),
    mkSale({ ts: now - 1000, total: 300, profit: 90, payMode: 'upi' }),
    mkSale({ ts: now - day, total: 500, profit: 150, payMode: 'cash' }),
    mkSale({ ts: now - day, total: 999, profit: 1, payMode: 'card', status: 'void' }),
    mkSale({ ts: now - 40 * day, total: 700, profit: 200, payMode: 'upi' }),
  ];
  it('daily series is zero-filled and sums only non-void sales', () => {
    const rows = dailySeries(salesInRange(sales, now - 7 * day, now), 7, now);
    expect(rows).toHaveLength(7);
    const total = rows.reduce((t, r) => t + r.revenue, 0);
    expect(total).toBe(1000);
    expect(rows[rows.length - 1].orders).toBe(2);
    expect(rows.filter((r) => r.revenue === 0)).toHaveLength(5);
  });
  it('payment mix excludes void sales and totals the range revenue', () => {
    const mix = paymentMix(salesInRange(sales, now - 7 * day, now));
    const total = mix.reduce((t, r) => t + r.value, 0);
    expect(total).toBe(1000);
    expect(mix.find((m) => m.name === 'CARD')).toBeUndefined();
  });
  it('hourly totals bucket every rupee once', () => {
    const h = hourlyTotals(salesInRange(sales, now - 7 * day, now));
    expect(h).toHaveLength(24);
    expect(h.reduce((t, r) => t + r.v, 0)).toBe(1000);
  });
});

describe('expiring vs expired parity', () => {
  it('buckets partition products and match expiryState everywhere', () => {
    const soon = mkProduct({ expiry: iso(new Date(Date.now() + 5 * day)) });
    const expired = mkProduct({ expiry: iso(new Date(Date.now() - 2 * day)) });
    const fresh = mkProduct({ expiry: iso(new Date(Date.now() + 90 * day)) });
    const none = mkProduct({});
    const b = expiryBuckets([soon, expired, fresh, none], 30);
    expect(b.soon.map((p) => p.id)).toEqual([soon.id]);
    expect(b.expired.map((p) => p.id)).toEqual([expired.id]);
    expect(b.attention).toHaveLength(2);
    // The helper is the same function every screen uses — counts cannot drift.
    expect(expiryState(soon, 30)).toBe('soon');
    expect(expiryState(expired, 30)).toBe('expired');
  });
});

describe('dynamic customer stats', () => {
  it('orders/spend/lastVisit come from sale records, void excluded', () => {
    const t1 = Date.now() - 5 * day; const t2 = Date.now() - day;
    const sales = [
      mkSale({ customerId: 'c1', ts: t1, total: 400 }),
      mkSale({ customerId: 'c1', ts: t2, total: 600 }),
      mkSale({ customerId: 'c1', ts: t2, total: 5000, status: 'void' }),
      mkSale({ customerId: 'c2', ts: t2, total: 250 }),
      mkSale({ ts: t2, total: 100 }), // walk-in
    ];
    const stats = customerStats(sales);
    expect(stats.get('c1')).toEqual({ orders: 2, spend: 1000, lastVisit: t2 });
    expect(stats.get('c2')?.orders).toBe(1);
    expect(stats.size).toBe(2);
  });
  it('seeded customer names are unique (no Diya Gupta / Vivaan Verma duplicates)', () => {
    const names = seedCustomerNames(24);
    expect(new Set(names).size).toBe(24);
    // No full name may repeat — the old generator produced duplicates
    // (e.g. the same first+last pairing twice) from index i and i+20.
    for (const n of names) expect(names.filter((x) => x === n)).toHaveLength(1);
  });
});

describe('mode-switch surcharge reset', () => {
  beforeEach(() => {
    useCart.getState().clear();
    useBillMeta.getState().clear();
  });
  it('restaurant service charge cannot leak into pharmacy totals state', () => {
    const cart = useCart.getState();
    cart.setCharges({ serviceChargePct: 5, deliveryCharge: 40, packagingCharge: 20, tip: 50 });
    cart.setChannel('delivery');
    useBillMeta.getState().setField('rxNo', 'RX-9');
    useSettings.getState().applySystem('rms', true);
    useCart.getState().setCharges({ serviceChargePct: 5 });
    // Switch modes like the user did (Restaurant → Pharmacy):
    useSettings.getState().applySystem('pharmacy', true);
    const c = useCart.getState();
    expect(c.serviceChargePct).toBe(0);
    expect(c.deliveryCharge).toBe(0);
    expect(c.packagingCharge).toBe(0);
    expect(c.tip).toBe(0);
    expect(c.channel).toBe('counter');
    expect(c.tableId).toBeUndefined();
    // Mode capture fields (prescription etc.) are cleared too.
    expect(useBillMeta.getState().values.rxNo).toBeUndefined();
    // Settings-level charge defaults are reset for the new system as well.
    expect(useSettings.getState().serviceChargeEnabled).toBe(false);
    expect(useSettings.getState().serviceChargePct).toBe(0);
  });
});

describe('payment-mode mutual exclusion', () => {
  it('exactly one mode is active after any selection sequence', () => {
    let cur = selectPayMode('cash', 'split');
    expect(cur).toBe('split');
    expect(PAY_MODE_IDS.filter((m) => isPayModeActive(cur, m))).toEqual(['split']);
    cur = selectPayMode(cur, 'cash');
    expect(PAY_MODE_IDS.filter((m) => isPayModeActive(cur, m))).toEqual(['cash']);
    cur = selectPayMode(cur, 'credit');
    expect(PAY_MODE_IDS.filter((m) => isPayModeActive(cur, m))).toEqual(['credit']);
  });
});

describe('backup pre-restore validation', () => {
  it('accepts a well-formed backup and rejects corrupt ones before any wipe', () => {
    const good = JSON.stringify({ app: 'SwiftPOS Pro', version: 9, products: [{ id: 'p1' }], sales: [] });
    expect(validateBackup(good).ok).toBe(true);
    expect(validateBackup('{not json').ok).toBe(false);
    expect(validateBackup(JSON.stringify({ app: 'Other', version: 1 })).ok).toBe(false);
    expect(validateBackup(JSON.stringify({ app: 'SwiftPOS Pro', products: 'oops' })).ok).toBe(false);
    expect(validateBackup(JSON.stringify({ app: 'SwiftPOS Pro', version: 9, sales: [{ noId: 1 }] })).ok).toBe(false);
  });
});

describe('checkout → ledger / orders sync helpers', () => {
  it('credit portion covers full-credit and split-credit bills', () => {
    expect(creditPortionOf('credit', 800)).toBe(800);
    expect(creditPortionOf('split', 800, [{ mode: 'cash', amount: 500 }, { mode: 'credit', amount: 300 }])).toBe(300);
    expect(creditPortionOf('cash', 800)).toBe(0);
    expect(creditPortionOf('upi', 800)).toBe(0);
  });
  it('order records are created for order-based channels only', () => {
    expect(orderForSale(mkSale({ channel: 'counter' }))).toBeNull();
    expect(orderForSale(mkSale({ channel: 'delivery' }))?.status).toBe('new');
    expect(orderForSale(mkSale({ channel: 'online' }))?.channel).toBe('online');
    expect(orderForSale(mkSale({ channel: 'takeaway' }))?.status).toBe('ready');
    expect(orderForSale(mkSale({ channel: 'counter', meta: { tableNo: 'T4' } }))?.channel).toBe('dine-in');
  });
});
