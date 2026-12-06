import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { leaveDays } from '@/lib/hr';
import { computeTotals, expiryState } from '@/lib/calc';
import { computeGstr3b, buildEinvoiceJson } from '@/lib/gst';
import { rank } from '@/lib/perf';
import { enqueuePrintJob, readPrintQueue, clearPrintQueue } from '@/lib/hardware';
import { db } from '@/db/db';
import { useCart } from '@/store/cart';
import { useSettings } from '@/store/settings';
import { finalizeSale, refundSale, voidSale } from '@/lib/sale';

describe('SwiftPOS Pro v15 Upgrades', () => {
  beforeEach(async () => {
    useCart.getState().clear();
    useSettings.getState().reset();
    clearPrintQueue();
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it('leaveDays is timezone-safe across IST/UTC boundaries', () => {
    expect(leaveDays('2026-06-10', '2026-06-12')).toEqual([
      '2026-06-10',
      '2026-06-11',
      '2026-06-12',
    ]);
  });

  it('computeTotals clamps excessive line discount & coupon/points without negative net or profit drift', () => {
    const t = computeTotals(
      [{ id: 'l1', productId: 'p1', name: 'Tea', qty: 1, price: 100, cost: 60, gst: 5, unit: 'pcs', discount: 150 }],
      { billDiscount: 50, pointsRedeemed: 500, pointValue: 1, taxInclusive: true },
    );
    expect(t.itemDiscount).toBe(100);
    expect(t.total).toBe(0);
    expect(t.gstAmount).toBe(0);
    expect(t.profit).toBeGreaterThanOrEqual(-60);
  });

  it('expiryState treats today YYYY-MM-DD as soon/valid rather than expired mid-day', () => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const st = expiryState({ expiry: `${yyyy}-${mm}-${dd}` } as any, 30);
    expect(st).toBe('soon');
  });

  it('computeGstr3b computes ITC from PurchaseOrder.items and buildEinvoiceJson includes addons & exact sgst', () => {
    const gstr = computeGstr3b(
      [{
        id: 's1', invoiceNo: 'INV-1', ts: Date.now(), status: 'completed',
        lines: [{ id: 'l1', productId: 'p1', name: 'Item', qty: 1, price: 105, cost: 50, gst: 5, unit: 'pcs', discount: 0 }],
        subTotal: 105, itemDiscount: 0, billDiscount: 0, couponValue: 0,
        taxable: 100, gstAmount: 5, roundOff: 0, total: 105, profit: 50, payMode: 'cash',
      } as any],
      [{
        id: 'po1', poNo: 'PO-1', vendorId: 'v1', vendorName: 'V1', status: 'received', createdAt: Date.now(),
        items: [{ productId: 'p1', name: 'Item', qty: 1, cost: 84, gst: 5 }],
        total: 84,
      } as any],
      true,
    );
    expect(gstr.itc).toBe(4);
    expect(gstr.itcTaxable).toBe(80);
    expect(gstr.netPayable).toBe(1);

    const einv = buildEinvoiceJson(
      {
        id: 's2', invoiceNo: 'INV-2', ts: Date.now(), status: 'completed',
        lines: [{
          id: 'l1', productId: 'p1', name: 'Dosa', qty: 1, price: 100, cost: 40, gst: 5, unit: 'pcs', discount: 0,
          addons: [{ name: 'Extra Cheese', price: 20 }],
        }],
        subTotal: 120, itemDiscount: 0, billDiscount: 0, couponValue: 0,
        taxable: 114.29, gstAmount: 5.71, roundOff: 0, total: 120, profit: 80, payMode: 'cash',
      } as any,
      { shopName: 'Demo', gstin: '07ABCDE1234F1Z5', address: 'Delhi 110001' },
      { name: 'Walk-in' },
      true,
    );
    expect(einv.ItemList[0].UnitPrice).toBe(120);
    expect(einv.ItemList[0].CgstAmt + einv.ItemList[0].SgstAmt).toBeCloseTo(
      +(einv.ItemList[0].AssAmt * 0.05).toFixed(2),
      2,
    );
  });

  it('perf rank supports Indian phonetic Hinglish & 1-typo fuzzy matching', () => {
    expect(rank('chini', 'sugar cheeni 1kg', ['sugar', 'cheeni', '1kg'])).toBeGreaterThan(0);
    expect(rank('paracetmol', 'paracetamol 650mg', ['paracetamol', '650mg'])).toBeGreaterThan(0);
  });

  it('offline Bluetooth printQueue persists pending jobs cleanly', () => {
    expect(readPrintQueue()).toHaveLength(0);
    const count = enqueuePrintJob('TEST RECEIPT', 'INV-001');
    expect(count).toBe(1);
    expect(readPrintQueue()[0].text).toBe('TEST RECEIPT');
  });

  it('finalizeSale enforces customer for credit, decrements variant stock, and refund/void stamp updatedAt', async () => {
    await db.products.add({
      id: 'p_var', name: 'Milk', category: 'Dairy', unit: 'pcs',
      price: 50, cost: 40, gst: 0, stock: 10, lowStock: 2, trackStock: true,
      active: true, favorite: false, createdAt: 1000, updatedAt: 1000,
      variants: [{ name: '500ml', price: 30, stock: 4 }],
    });
    useCart.getState().add(await db.products.get('p_var') as any, 2, '500ml');

    // Credit without customer should fail
    await expect(finalizeSale({ payMode: 'credit' })).rejects.toThrow();

    // Cash checkout succeeds & decrements variant stock
    const sale = await finalizeSale({ payMode: 'cash', tendered: 60 });
    const afterSale = await db.products.get('p_var');
    expect(afterSale?.stock).toBe(8);
    expect(afterSale?.variants?.[0].stock).toBe(2);

    // Full refund restores variant stock & stamps updatedAt
    const prevUpd = afterSale?.updatedAt || 0;
    await new Promise((r) => setTimeout(r, 5));
    await refundSale(sale.id, sale.total, true);
    const afterRefund = await db.products.get('p_var');
    expect(afterRefund?.stock).toBe(10);
    expect(afterRefund?.variants?.[0].stock).toBe(4);
    expect(afterRefund?.updatedAt).toBeGreaterThan(prevUpd);

    // Void on another sale also restores variant stock
    useCart.getState().add(await db.products.get('p_var') as any, 1, '500ml');
    const sale2 = await finalizeSale({ payMode: 'cash', tendered: 30 });
    await voidSale(sale2.id, 'Wrong item');
    const afterVoid = await db.products.get('p_var');
    expect(afterVoid?.variants?.[0].stock).toBe(4);
  });
});
