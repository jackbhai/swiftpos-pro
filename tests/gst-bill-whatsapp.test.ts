import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { computeTotals } from '../src/lib/calc';
import { finalizeSale } from '../src/lib/sale';
import { receiptHTML, saleText, waLink, normalizeWaPhone } from '../src/lib/receipt';
import { shareSaleText } from '../src/lib/billImage';
import { db } from '../src/db/db';
import { useCart } from '../src/store/cart';
import { useSettings } from '../src/store/settings';
import type { CartLine, Product } from '../src/db/types';

/**
 * Owner ke phone test se aaye 3 fix:
 *  1) Bill par GST ka hisaab aankh se mile (Taxable + CGST + SGST = Total)
 *  2) Round off ₹0.00 ki faltu line gayab; asal round off par "+₹0.40" line
 *  3) WhatsApp share seedha graahak ke number par (wa.me/91…)
 */

const mk = (id: string, price: number, gst = 5): Product => ({
  id, name: `Item ${id}`, sku: id, category: 'Grocery', unit: 'pc',
  cost: price / 2, price, stock: 50, lowStock: 1, gst, active: true, trackStock: true,
  kind: 'product', createdAt: 0, updatedAt: 0,
} as Product);

const chini = mk('p_chini', 45);       // ₹45 @5%
const makkhan = mk('p_makkhan', 58);   // ₹58 @5%
const bread = mk('p_bread', 45);       // ₹45 @5%
const mithaas = mk('p_mithaas', 147.6, 0); // round-off wala bill

const line = (p: Product): CartLine => ({
  id: 'l_' + p.id, productId: p.id, name: p.name, qty: 1, price: p.price,
  basePrice: p.price, cost: p.cost, gst: p.gst, unit: p.unit, discount: 0, kind: p.kind,
} as CartLine);

const TABLES = ['products', 'sales', 'customers', 'stockLogs', 'ledger', 'workerLedger', 'packageAccounts', 'coupons', 'activity'] as const;

beforeEach(async () => {
  for (const t of TABLES) await (db as any)[t].clear();
  useSettings.setState({
    systemId: 'kirana' as any, workerServiceEnabled: false, loyaltyEnabled: false,
    language: 'en', billLanguage: 'en', billLangSections: {}, currency: '₹',
    taxInclusive: true, roundOff: true,
  });
  await db.products.bulkAdd([chini, makkhan, bread, mithaas]);
  await db.customers.add({ id: 'c1', name: 'Kamal', phone: '9811012345', points: 0, credit: 0, totalSpend: 0, visits: 0, createdAt: 0 } as any);
  useCart.setState({ lines: [], customerId: 'c1', customerName: 'Kamal', coupon: null, billDiscount: 0, pointsRedeemed: 0, exchange: null });
});

describe('Fix 1 — GST hisaab: computeTotals (photo wala basket 45+58+45 @5%)', () => {
  const basket = () => [line(chini), line(makkhan), line(bread)];

  it('inclusive: taxable 140.96 + CGST 3.52 + SGST 3.52 = TOTAL 148.00', () => {
    const t = computeTotals(basket(), { taxInclusive: true, roundOff: true });
    expect(t.subTotal).toBe(148);
    expect(t.gstAmount).toBe(7.04); // per-line round: 2.14 + 2.76 + 2.14
    expect(t.cgst).toBe(3.52);
    expect(t.sgst).toBe(3.52);
    expect(t.taxable).toBe(140.96);
    expect(t.taxable + t.cgst + t.sgst).toBeCloseTo(t.total, 2);
    expect(t.total).toBe(148);
    expect(t.roundOff).toBe(0);
  });

  it('exclusive: subtotal (taxable) 148 + CGST 3.70 + SGST 3.70 = TOTAL 155.40', () => {
    const t = computeTotals(basket(), { taxInclusive: false, roundOff: false });
    expect(t.taxable).toBe(148);
    expect(t.gstAmount).toBe(7.4);
    expect(t.cgst).toBe(3.7);
    expect(t.sgst).toBe(3.7);
    expect(t.taxable + t.cgst + t.sgst).toBeCloseTo(t.total, 2);
    expect(t.total).toBeCloseTo(155.4, 2);
  });

  it('CGST + SGST hamesha kul GST ke barabar (odd paisa bhi)', () => {
    const t = computeTotals([line(mk('p_odd', 141))], { taxInclusive: true, roundOff: false });
    expect(t.cgst + t.sgst).toBeCloseTo(t.gstAmount, 2);
  });
});

describe('Fix 1+2 — Receipt par dikhawat (inclusive, photo wala bill)', () => {
  it('Taxable value + CGST/SGST + (GST sahit) note; Round off 0 par line NAHI; Change 0 par line NAHI', async () => {
    useCart.setState({ lines: [line(chini), line(makkhan), line(bread)] });
    const sale = await finalizeSale({ payMode: 'cash', tendered: 148 });
    expect(sale.total).toBe(148);
    expect(sale.roundOff).toBe(0);
    const html = receiptHTML(sale, useSettings.getState() as any);
    expect(html).toContain('Taxable value');
    expect(html).toContain('140.96');
    expect(html).toContain('3.52'); // CGST aur SGST dono
    expect(html).toContain('(GST included in prices)');
    expect(html).not.toContain('Round off'); // ₹0.00 wali faltu line gayab
    expect(html).not.toContain('Change'); // exact cash — change wapas hua hi nahi
    expect(html).toContain('Tendered'); // diya gaya paisa zaroor dikhe
  });

  it('exclusive bill: Taxable = Subtotal, GST upar judta hai, (GST sahit) note NAHI', async () => {
    useSettings.setState({ taxInclusive: false });
    useCart.setState({ lines: [line(chini), line(makkhan), line(bread)] });
    const sale = await finalizeSale({ payMode: 'cash', tendered: 156 });
    expect(sale.taxable).toBe(148);
    expect(sale.total).toBe(155);
    const html = receiptHTML(sale, useSettings.getState() as any);
    expect(html).toContain('Taxable value');
    expect(html).toContain('148.00');
    expect(html).not.toContain('(GST included in prices)');
  });

  it('round-off wale bill (₹147.60 → ₹148) par "Round off +₹0.40" line HAI', async () => {
    useCart.setState({ lines: [line(mithaas)] });
    const sale = await finalizeSale({ payMode: 'cash', tendered: 148 });
    expect(sale.total).toBe(148);
    expect(sale.roundOff).toBe(0.4);
    const html = receiptHTML(sale, useSettings.getState() as any);
    expect(html).toContain('Round off');
    expect(html).toContain('+₹0.40');
    // WhatsApp bill par bhi wahi line
    expect(saleText(sale, useSettings.getState() as any)).toContain('Round off: +₹0.40');
  });

  it('WhatsApp bill: GST breakup aankh se milta hai, round-off 0 par koi line nahi', async () => {
    useCart.setState({ lines: [line(chini), line(makkhan), line(bread)] });
    const sale = await finalizeSale({ payMode: 'cash', tendered: 148 });
    const wa = saleText(sale, useSettings.getState() as any);
    expect(wa).toContain('Taxable value: ₹140.96');
    expect(wa).toContain('CGST: ₹3.52');
    expect(wa).toContain('SGST: ₹3.52');
    expect(wa).toContain('(GST included in prices)');
    expect(wa).not.toContain('Round off');
  });
});

describe('Fix 3 — WhatsApp seedha graahak ke number par', () => {
  it('finalizeSale graahak ka phone sale par snapshot karta hai', async () => {
    useCart.setState({ lines: [line(chini)] });
    const sale = await finalizeSale({ payMode: 'cash', tendered: 45 });
    expect(sale.customerPhone).toBe('9811012345');
  });

  it('normalizeWaPhone: 10-digit par 91, +91/spaces/0 saaf, galat number par null', () => {
    expect(normalizeWaPhone('9811012345')).toBe('919811012345');
    expect(normalizeWaPhone('+91 98110 12345')).toBe('919811012345');
    expect(normalizeWaPhone('09811012345')).toBe('919811012345');
    expect(normalizeWaPhone('919811012345')).toBe('919811012345');
    expect(normalizeWaPhone('12345')).toBeNull();
    expect(normalizeWaPhone('1234567890')).toBeNull(); // 10 digit par Indian mobile 6-9 se shuru
    expect(normalizeWaPhone('')).toBeNull();
    expect(normalizeWaPhone(undefined)).toBeNull();
    expect(normalizeWaPhone(null)).toBeNull();
  });

  it('waLink: valid number → wa.me/91…, na ho to purana chat-picker rasta', () => {
    expect(waLink('9811012345', 'hello')).toMatch(/^https:\/\/wa\.me\/919811012345\?text=/);
    expect(waLink('', 'hello')).toBe('https://wa.me/?text=hello');
    expect(waLink('123', 'hello')).toBe('https://wa.me/?text=hello');
  });

  describe('shareSaleText ka asal href (window.open pakad kar)', () => {
    let opened: string[] = [];
    beforeEach(() => {
      opened = [];
      (globalThis as any).window = { open: (u: string) => { opened.push(u); return null; } };
    });
    afterEach(() => { delete (globalThis as any).window; });

    it('number wale graahak ke bill par seedha usi ki chat + bill text', async () => {
      useCart.setState({ lines: [line(chini), line(makkhan), line(bread)] });
      const sale = await finalizeSale({ payMode: 'cash', tendered: 148 });
      shareSaleText(sale, useSettings.getState() as any, sale.customerPhone || '');
      expect(opened).toHaveLength(1);
      expect(opened[0]).toMatch(/^https:\/\/wa\.me\/919811012345\?text=/);
      const text = decodeURIComponent(opened[0].split('?text=')[1]);
      expect(text).toContain('INV-');
      expect(text).toContain('Taxable value: ₹140.96');
    });

    it('bina number wale bill par purana picker flow', async () => {
      useCart.setState({ lines: [line(chini)], customerId: undefined, customerName: undefined });
      const sale = await finalizeSale({ payMode: 'cash', tendered: 45 });
      expect(sale.customerPhone).toBeUndefined();
      shareSaleText(sale, useSettings.getState() as any, sale.customerPhone || '');
      expect(opened[0]).toMatch(/^https:\/\/wa\.me\/\?text=/);
    });
  });
});
