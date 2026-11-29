import { describe, it, expect } from 'vitest';
import {
  saltOf, findSubstitutes, searchBySalt, fefoPick, doctorSales, expiryReturnList, refillReminders,
} from '../src/lib/pharmacy';
import type { Product, Sale, Vendor } from '../src/db/types';

const med = (over: Partial<Product> = {}): Product => ({
  id: 'p1', name: 'Paracetamol 650mg', sku: 'SKU1', category: 'Tablets', unit: 'strip',
  cost: 22, price: 34, stock: 50, lowStock: 5, gst: 12, active: true, trackStock: true,
  createdAt: 0, updatedAt: 0, ...over,
} as Product);

const sale = (over: Partial<Sale> = {}): Sale => ({
  id: 's1', invoiceNo: 'INV-1', ts: Date.now(), lines: [], subTotal: 0, itemDiscount: 0,
  billDiscount: 0, couponValue: 0, taxable: 0, gstAmount: 0, roundOff: 0, total: 100, profit: 20,
  payMode: 'cash', status: 'completed', ...over,
} as Sale);

describe('salt resolution', () => {
  it('prefers the dedicated salt field', () => {
    expect(saltOf(med({ salt: 'Paracetamol', tags: ['OTC'] }))).toBe('Paracetamol');
  });
  it('falls back to legacy tags, skipping schedule/pack tags', () => {
    expect(saltOf(med({ tags: ['H', 'Paracetamol'] }))).toBe('Paracetamol');
    expect(saltOf(med({ tags: ['OTC', '500mg'] }))).toBe('');
    expect(saltOf(med({}))).toBe('');
  });
});

describe('same-salt substitutes', () => {
  const shelf = [
    med({ id: 'a', name: 'Crocin 650', salt: 'Paracetamol', price: 34, cost: 22 }),
    med({ id: 'b', name: 'Dolo 650', salt: 'paracetamol', price: 30, cost: 17 }),
    med({ id: 'c', name: 'Generic Para 650', salt: 'Paracetamol', price: 18, cost: 9 }),
    med({ id: 'd', name: 'Cetirizine 10', salt: 'Cetirizine', price: 28, cost: 16 }),
    med({ id: 'e', name: 'Old Para', salt: 'Paracetamol', price: 10, cost: 5, active: false }),
  ];
  it('returns same-salt actives only, cheapest first, with margin + saving', () => {
    const subs = findSubstitutes(shelf, shelf[0]);
    expect(subs.map((x) => x.product.id)).toEqual(['c', 'b']);
    expect(subs[0].saving).toBe(16);
    expect(subs[0].marginPct).toBe(50);
    expect(subs[1].marginPct).toBe(43.3);
  });
  it('no salt → no substitutes', () => {
    expect(findSubstitutes(shelf, med({ id: 'z', salt: undefined, tags: [] }))).toEqual([]);
  });
  it('salt search matches composition text', () => {
    expect(searchBySalt(shelf, 'para').map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(searchBySalt(shelf, 'cetir')).toHaveLength(1);
  });
});

describe('FEFO batch pick', () => {
  const today = new Date();
  const iso = (days: number) => new Date(today.getTime() + days * 864e5).toISOString().slice(0, 10);
  const batch = (id: string, expiry: string, stock = 10) =>
    med({ id, name: 'Amoxicillin 500', brand: 'GSK', batch: 'B-' + id, expiry, stock });

  it('picks the earliest-expiry in-stock batch among siblings', () => {
    const shelf = [batch('late', iso(300)), batch('early', iso(30)), batch('mid', iso(120))];
    const f = fefoPick(shelf, shelf[0]);
    expect(f.pick.id).toBe('early');
    expect(f.isBatchPick).toBe(true);
    expect(f.siblings).toBe(3);
  });
  it('skips out-of-stock and already-expired batches while a fresh one exists', () => {
    const shelf = [batch('fresh', iso(90)), batch('gone', iso(10), 0), batch('expired', iso(-5))];
    expect(fefoPick(shelf, shelf[0]).pick.id).toBe('fresh');
  });
  it('a different brand is not a batch sibling', () => {
    const shelf = [batch('x', iso(10)), med({ id: 'y', name: 'Amoxicillin 500', brand: 'Cipla', expiry: iso(5) })];
    const f = fefoPick(shelf, shelf[0]);
    expect(f.siblings).toBe(1);
    expect(f.isBatchPick).toBe(false);
  });
  it('single product returns itself', () => {
    const p = med({});
    expect(fefoPick([p], p).pick).toBe(p);
  });
});

describe('doctor-wise sales', () => {
  it('aggregates revenue + bills by the doctor capture field', () => {
    const stats = doctorSales([
      sale({ meta: { doctor: 'Dr. Rao' }, total: 500 }),
      sale({ meta: { doctor: 'dr. rao' }, total: 300 }),
      sale({ meta: { doctor: 'Dr. Iyer' }, total: 900 }),
      sale({ meta: {}, total: 700 }),
      sale({ meta: { doctor: 'Dr. Rao' }, total: 999, status: 'void' }),
    ]);
    expect(stats).toHaveLength(2);
    expect(stats[0]).toMatchObject({ doctor: 'Dr. Iyer', bills: 1, revenue: 900 });
    expect(stats[1]).toMatchObject({ bills: 2, revenue: 800 });
  });
});

describe('distributor expiry returns', () => {
  const vendors: Vendor[] = [{ id: 'v1', name: 'Metro Distributors', payable: 0, createdAt: 0 }];
  const soon = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
  const gone = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
  it('groups near/expired on-hand stock by vendor with values', () => {
    const groups = expiryReturnList([
      med({ id: 'a', vendorId: 'v1', expiry: soon, stock: 10, cost: 20 }),
      med({ id: 'b', vendorId: 'v1', expiry: gone, stock: 4, cost: 50 }),
      med({ id: 'c', vendorId: 'v1', expiry: '2030-01-01', stock: 9, cost: 10 }),
      med({ id: 'd', expiry: soon, stock: 2, cost: 30 }),
      med({ id: 'e', vendorId: 'v1', expiry: soon, stock: 0, cost: 99 }),
    ], vendors, 30);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ vendorName: 'Metro Distributors', totalValue: 400, totalQty: 14 });
    expect(groups[1]).toMatchObject({ vendorName: 'No vendor recorded', totalValue: 60 });
  });
});

describe('refill reminders', () => {
  const now = Date.now();
  const line = (productId: string, meta?: Record<string, string>) => ({
    id: 'l' + productId, productId, name: productId, qty: 1, price: 100, basePrice: 100,
    cost: 60, gst: 12, unit: 'strip', discount: 0, meta,
  });
  it('due date = last sale + days supply (product default)', () => {
    const products = [med({ id: 'bp', daysSupply: 30 })];
    const sales = [sale({ customerId: 'c1', customerName: 'Ramesh', ts: now - 25 * 864e5, lines: [line('bp') as any] })];
    const due = refillReminders(sales, products, now, 7);
    expect(due).toHaveLength(1);
    expect(due[0].dueTs).toBe(now - 25 * 864e5 + 30 * 864e5);
    expect(due[0].overdueDays).toBe(0);
  });
  it('line-level daysSupply overrides the product default; latest sale wins', () => {
    const products = [med({ id: 'bp', daysSupply: 30 })];
    const sales = [
      sale({ id: 'old', customerId: 'c1', ts: now - 60 * 864e5, lines: [line('bp') as any] }),
      sale({ id: 'new', customerId: 'c1', ts: now - 10 * 864e5, lines: [line('bp', { daysSupply: '15' }) as any] }),
    ];
    const due = refillReminders(sales, products, now, 7);
    expect(due).toHaveLength(1);
    expect(due[0].daysSupply).toBe(15);
    expect(due[0].dueTs).toBe(now - 10 * 864e5 + 15 * 864e5);
  });
  it('not-yet-due and walk-in sales are excluded', () => {
    const products = [med({ id: 'bp', daysSupply: 30 })];
    const sales = [
      sale({ customerId: 'c1', ts: now - 2 * 864e5, lines: [line('bp') as any] }),
      sale({ customerId: undefined, ts: now - 40 * 864e5, lines: [line('bp') as any] }),
    ];
    expect(refillReminders(sales, products, now, 7)).toHaveLength(0);
  });
});
