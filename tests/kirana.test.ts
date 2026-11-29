import { describe, it, expect } from 'vitest';
import {
  creditCheck, purchaseHistory, rationIndent,
  pluForProduct, buildWeighCode, parseWeighCode, productForWeighCode, ean13CheckDigit,
} from '../src/lib/kirana';
import { computeTotals } from '../src/lib/calc';
import type { CartLine, Product, PurchaseOrder, Subscription } from '../src/db/types';

describe('khata credit limit check', () => {
  it('flags a sale that crosses the limit and reports the headroom', () => {
    const c = creditCheck({ credit: 800, creditLimit: 1000 }, 300);
    expect(c.projected).toBe(1100);
    expect(c.exceeds).toBe(true);
    expect(c.headroom).toBe(-100);
  });
  it('within limit passes; no limit set never exceeds', () => {
    expect(creditCheck({ credit: 100, creditLimit: 1000 }, 300).exceeds).toBe(false);
    expect(creditCheck({ credit: 99999, creditLimit: 0 }, 500).exceeds).toBe(false);
    expect(creditCheck(undefined, 500).exceeds).toBe(false);
  });
});

describe('supplier rate memory', () => {
  const po = (over: Partial<PurchaseOrder>): PurchaseOrder => ({
    id: 'po', poNo: 'PO-1', vendorId: 'v', vendorName: 'Vendor', items: [], status: 'received',
    total: 0, paid: 0, createdAt: 0, ...over,
  } as PurchaseOrder);
  const item = (cost: number, received = 5) => ({ productId: 'p1', name: 'Rice', qty: 5, cost, received });

  it('last rate is from the most recent received PO; cheapest is tracked separately', () => {
    const info = purchaseHistory([
      po({ poNo: 'PO-1', vendorName: 'Sharma Traders', createdAt: 1000, receivedAt: 2000, items: [item(40)] }),
      po({ poNo: 'PO-2', vendorName: 'Metro Wholesale', createdAt: 3000, receivedAt: 4000, items: [item(46)] }),
      po({ poNo: 'PO-3', vendorName: 'Draft Co', status: 'draft', createdAt: 5000, items: [item(10)] }),
    ], 'p1');
    expect(info).toMatchObject({ lastCost: 46, lastVendor: 'Metro Wholesale', cheapestCost: 40, cheapestVendor: 'Sharma Traders', times: 2 });
  });
  it('returns null when the product was never purchased', () => {
    expect(purchaseHistory([po({ items: [item(40)] })], 'other')).toBeNull();
  });
});

describe('monthly ration indent', () => {
  const line = (productId: string, name: string, qty: number, price: number): CartLine => ({
    id: 'l' + productId + qty, productId, name, qty, price, basePrice: price, cost: 1, gst: 5, unit: 'kg', discount: 0,
  } as CartLine);
  const sub = (over: Partial<Subscription>): Subscription => ({
    id: 's', customerId: 'c', customerName: 'C', title: 'Ration', lines: [], amount: 0,
    every: 'month', nextDue: '2026-12-01', active: true, createdAt: 0, ...over,
  } as Subscription);

  it('combines quantities across monthly plans and counts customers once per item', () => {
    const ind = rationIndent([
      sub({ lines: [line('atta', 'Atta', 10, 45), line('dal', 'Dal', 2, 120)] }),
      sub({ lines: [line('atta', 'Atta', 5, 45)] }),
      sub({ every: 'week', lines: [line('atta', 'Atta', 99, 45)] }),
      sub({ active: false, lines: [line('dal', 'Dal', 7, 120)] }),
    ]);
    expect(ind.plans).toBe(2);
    const atta = ind.lines.find((l) => l.productId === 'atta')!;
    expect(atta.totalQty).toBe(15);
    expect(atta.customers).toBe(2);
    expect(atta.estValue).toBe(675);
    expect(ind.totalValue).toBe(675 + 240);
  });
});

describe('weigh-scale PLU codes', () => {
  it('EAN-13 check digit validates', () => {
    const body = '210004200250';
    expect(buildWeighCode('00042', 250)).toBe(body + ean13CheckDigit(body));
  });
  it('round-trips PLU + weight; zero weight = weigh at counter', () => {
    expect(parseWeighCode(buildWeighCode('12345', 750))).toEqual({ plu: '12345', weightGrams: 750 });
    expect(parseWeighCode(buildWeighCode('12345'))).toEqual({ plu: '12345', weightGrams: 0 });
  });
  it('rejects non-weigh barcodes and bad check digits', () => {
    expect(parseWeighCode('8901234567890')).toBeNull();
    const good = buildWeighCode('12345', 100);
    expect(parseWeighCode(good.slice(0, 12) + String((+good[12] + 1) % 10))).toBeNull();
  });
  it('PLU derives from SKU digits, else barcode, else a stable id hash', () => {
    expect(pluForProduct({ id: 'x', sku: 'ATT-2042', barcode: '' })).toBe('02042');
    expect(pluForProduct({ id: 'x', sku: 'ABC', barcode: '8901234567890' })).toBe('67890');
    const a = pluForProduct({ id: 'prod_abc', sku: '', barcode: '' });
    expect(a).toBe(pluForProduct({ id: 'prod_abc', sku: '', barcode: '' }));
    expect(a).toHaveLength(5);
  });
  it('a scanned weigh code resolves back to its loose product', () => {
    const atta = { id: 'p_atta', sku: 'SKU77', name: 'Atta', active: true, unit: 'kg' } as Product;
    const code = buildWeighCode(pluForProduct(atta), 500);
    const hit = productForWeighCode([atta], code);
    expect(hit?.product.id).toBe('p_atta');
    expect(hit?.weightGrams).toBe(500);
  });
});

describe('exchange / buyback totals math', () => {
  const line = (over: Partial<CartLine> = {}): CartLine => ({
    id: 'l1', productId: 'p1', name: 'Phone', qty: 1, price: 10000, basePrice: 10000,
    cost: 8000, gst: 18, unit: 'pc', discount: 0, ...over,
  } as CartLine);
  it('exchange value reduces the payable total and the bill profit', () => {
    const t = computeTotals([line()], { taxInclusive: true, exchangeValue: 3000 });
    expect(t.exchange).toBe(3000);
    expect(t.total).toBe(7000);
    expect(t.profit).toBe(2000 - 3000);
  });
  it('exchange never takes the bill below zero', () => {
    const t = computeTotals([line()], { taxInclusive: true, exchangeValue: 99999 });
    expect(t.exchange).toBe(10000);
    expect(t.total).toBe(0);
  });
  it('no exchange → totals unchanged', () => {
    const t = computeTotals([line()], { taxInclusive: true });
    expect(t.exchange).toBe(0);
    expect(t.total).toBe(10000);
  });
});
