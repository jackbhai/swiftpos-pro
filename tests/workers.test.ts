import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  workerServiceOn, workerTerm, commissionPctFor, buildCommissionEntries,
  workerPeriodStats, salaryEarnedForMonth, attendanceSummary,
  recordWorkerEntry, markWorkerPaid, type CommissionCtx,
} from '../src/lib/workers';
import { finalizeSale } from '../src/lib/sale';
import { db } from '../src/db/db';
import { useCart } from '../src/store/cart';
import { useSettings } from '../src/store/settings';
import type { CartLine, Product, Sale, WorkerLedgerEntry } from '../src/db/types';

const W = { id: 'st_rahul', name: 'Rahul', commissionPct: 30 };
const ctx = (over: Partial<CommissionCtx> = {}): CommissionCtx => ({
  staffById: new Map([[W.id, W]]),
  rulePctByStaff: new Map(),
  productById: new Map(),
  productCommission: false,
  ...over,
});
const svcLine = (over: Partial<CartLine> = {}): CartLine => ({
  id: 'l1', productId: 'p_cut', name: 'Haircut', qty: 1, price: 200, basePrice: 200,
  cost: 40, gst: 18, unit: 'service', discount: 0, kind: 'service',
  workerId: W.id, workerName: 'Rahul', ...over,
} as CartLine);
const mkSale = (lines: CartLine[]): Sale => ({
  id: 'sa_1', invoiceNo: 'INV-00001', ts: Date.now(), lines,
  subTotal: 200, itemDiscount: 0, billDiscount: 0, couponValue: 0, taxable: 200,
  gstAmount: 0, roundOff: 0, total: 200, profit: 100, payMode: 'cash', status: 'completed',
  customerId: 'c_1', customerName: 'Aman',
} as Sale);

describe('worker-service toggle resolution', () => {
  it('defaults ON for service systems and OFF elsewhere', () => {
    for (const id of ['salon', 'garage', 'electronics', 'bakery']) expect(workerServiceOn({}, id)).toBe(true);
    for (const id of ['kirana', 'pharmacy', 'retail', 'hardware', 'rms', 'cafe', 'sweets']) expect(workerServiceOn({}, id)).toBe(false);
    expect(workerServiceOn({ workerServiceEnabled: null }, 'salon')).toBe(true);
  });
  it('explicit owner setting wins for ANY system (this is what hides the POS picker)', () => {
    expect(workerServiceOn({ workerServiceEnabled: false }, 'salon')).toBe(false);
    expect(workerServiceOn({ workerServiceEnabled: true }, 'kirana')).toBe(true);
    expect(workerServiceOn({ workerServiceEnabled: true }, 'rms')).toBe(true);
  });
  it('trade wording per system', () => {
    expect(workerTerm('salon')).toBe('Stylist');
    expect(workerTerm('garage')).toBe('Mechanic');
    expect(workerTerm('electronics')).toBe('Technician');
    expect(workerTerm('rms')).toBe('Waiter');
    expect(workerTerm('kirana')).toBe('Worker');
  });
});

describe('commission % precedence', () => {
  it('per-service override beats payroll rule beats staff default', () => {
    expect(commissionPctFor({ productPct: 50, rulePct: 35, staffPct: 30 })).toBe(50);
    expect(commissionPctFor({ rulePct: 35, staffPct: 30 })).toBe(35);
    expect(commissionPctFor({ staffPct: 30 })).toBe(30);
    expect(commissionPctFor({})).toBe(0);
    expect(commissionPctFor({ productPct: 0, rulePct: 35, staffPct: 30 })).toBe(0); // explicit 0% on the service wins
  });
});

describe('buildCommissionEntries', () => {
  it('computes commission from the worker default %', () => {
    const es = buildCommissionEntries(mkSale([svcLine()]), ctx());
    expect(es).toHaveLength(1);
    expect(es[0]).toMatchObject({ workerId: W.id, type: 'commission', amount: 60, lineAmount: 200, pct: 30, customerId: 'c_1', serviceName: 'Haircut' });
  });
  it('per-service override % wins over the worker default', () => {
    const es = buildCommissionEntries(mkSale([svcLine()]), ctx({
      productById: new Map([['p_cut', { commissionPct: 50 }]]),
    }));
    expect(es[0].pct).toBe(50);
    expect(es[0].amount).toBe(100);
  });
  it('payroll rule % wins over staff default when no service override', () => {
    const es = buildCommissionEntries(mkSale([svcLine()]), ctx({
      rulePctByStaff: new Map([[W.id, 35]]),
    }));
    expect(es[0].amount).toBe(70);
  });
  it('line discount reduces the commission base', () => {
    const es = buildCommissionEntries(mkSale([svcLine({ price: 200, qty: 2, discount: 40 })]), ctx());
    expect(es[0].lineAmount).toBe(360);
    expect(es[0].amount).toBe(108);
  });
  it('product lines earn nothing by default, and earn when configured', () => {
    const prod = svcLine({ productId: 'p_shampoo', name: 'Shampoo', kind: 'product', unit: 'pc' });
    expect(buildCommissionEntries(mkSale([prod]), ctx())).toHaveLength(0);
    const es = buildCommissionEntries(mkSale([prod]), ctx({ productCommission: true }));
    expect(es).toHaveLength(1);
    expect(es[0].amount).toBe(60);
  });
  it('unassigned lines and unknown workers earn nothing', () => {
    expect(buildCommissionEntries(mkSale([svcLine({ workerId: undefined, workerName: undefined })]), ctx())).toHaveLength(0);
    expect(buildCommissionEntries(mkSale([svcLine({ workerId: 'st_ghost' })]), ctx())).toHaveLength(0);
  });
});

describe('worker aggregation + payout', () => {
  const T = Date.now();
  const entry = (over: Partial<WorkerLedgerEntry>): WorkerLedgerEntry => ({
    id: 'wl_' + Math.random().toString(36).slice(2, 7), ts: T, workerId: W.id, workerName: 'Rahul',
    type: 'commission', amount: 0, ...over,
  } as WorkerLedgerEntry);
  const entries: WorkerLedgerEntry[] = [
    entry({ amount: 60, lineAmount: 200, customerId: 'c_1', serviceName: 'Haircut' }),
    entry({ amount: 100, lineAmount: 250, customerId: 'c_2', serviceName: 'Facial' }),
    entry({ amount: 40, lineAmount: 100, customerId: 'c_1', serviceName: 'Beard' }),
    entry({ type: 'advance', amount: 50 }),
    entry({ type: 'payout', amount: 30 }),
    entry({ amount: 999, lineAmount: 999, ts: T - 40 * 864e5, customerId: 'c_9' }), // outside range
  ];

  it('totals match the sale lines inside the range', () => {
    const st = workerPeriodStats(entries, W.id, T - 864e5, T + 864e5);
    expect(st.servicesTotal).toBe(550);
    expect(st.servicesCount).toBe(3);
    expect(st.customersServed).toBe(2);
    expect(st.commission).toBe(200);
    expect(st.advances).toBe(50);
    expect(st.payouts).toBe(30);
    expect(st.commissionDue).toBe(120);
  });

  it('salary is pro-rated by attendance, the same way the Attendance tab does it', () => {
    const mk = '2026-03'; // 31 days
    const att = Array.from({ length: 15 }, (_, i) => ({
      staffId: W.id, date: `${mk}-${String(i + 1).padStart(2, '0')}`, status: 'present' as const, minutes: 480,
    }));
    att.push({ staffId: W.id, date: `${mk}-20`, status: 'half' as const, minutes: 240 });
    expect(salaryEarnedForMonth({ monthlySalary: 31000 }, att, W.id, mk)).toBe(15500);
    expect(salaryEarnedForMonth(undefined, att, W.id, mk)).toBe(0);
    const sum = attendanceSummary(att, W.id, `${mk}-01`, `${mk}-31`);
    expect(sum.present).toBe(15);
    expect(sum.half).toBe(1);
    expect(sum.hours).toBe(124);
  });
});

describe('worker ledger in the database (fake-indexeddb)', () => {
  beforeEach(async () => {
    await db.workerLedger.clear(); await db.products.clear(); await db.sales.clear();
    await db.staff.clear(); await db.payroll.clear(); await db.stockLogs.clear();
    await db.customers.clear(); await db.ledger.clear(); await db.orders.clear();
    await db.coupons.clear(); await db.activity.clear();
    useCart.setState({ lines: [], customerId: undefined, customerName: undefined, coupon: null, billDiscount: 0, pointsRedeemed: 0 });
  });

  it('mark-paid writes one payout entry and zeroes the due', async () => {
    const from = Date.now() - 864e5, to = Date.now() + 864e5;
    await recordWorkerEntry({ workerId: W.id, workerName: 'Rahul', type: 'commission', amount: 200, lineAmount: 550 });
    await recordWorkerEntry({ workerId: W.id, workerName: 'Rahul', type: 'advance', amount: 50 });
    let all = await db.workerLedger.toArray();
    expect(workerPeriodStats(all, W.id, from, to).commissionDue).toBe(150);
    const paid = await markWorkerPaid(W, all, from, to, '2026-11');
    expect(paid).toBe(150);
    all = await db.workerLedger.toArray();
    expect(all.filter((e) => e.type === 'payout')).toHaveLength(1);
    expect(workerPeriodStats(all, W.id, from, to).commissionDue).toBe(0);
    // Second settle is a no-op.
    expect(await markWorkerPaid(W, all, from, to, '2026-11')).toBe(0);
  });

  const setupSalon = async (workerEnabled: boolean | null) => {
    useSettings.setState({ systemId: 'salon' as any, workerServiceEnabled: workerEnabled });
    await db.staff.add({ id: W.id, name: 'Rahul', pin: '1111', role: 'cashier', active: true, commissionPct: 30, createdAt: 0 });
    const cut: Product = {
      id: 'p_cut', name: 'Haircut', sku: 'S1', category: 'Hair', unit: 'service', cost: 40, price: 200,
      stock: 0, lowStock: 0, gst: 18, active: true, trackStock: false, kind: 'service',
      durationMin: 30, commissionPct: 50, createdAt: 0, updatedAt: 0,
    } as Product;
    await db.products.add(cut);
    useCart.setState({
      lines: [{
        id: 'l1', productId: cut.id, name: cut.name, qty: 1, price: 200, basePrice: 200, cost: 40,
        gst: 18, unit: 'service', discount: 0, kind: 'service', durationMin: 30,
        workerId: W.id, workerName: 'Rahul',
      } as CartLine],
      customerId: undefined, customerName: undefined,
    });
  };

  it('finalizeSale writes commission with the per-service override %', async () => {
    await setupSalon(null); // auto: salon defaults ON
    await finalizeSale({ payMode: 'cash' });
    const rows = await db.workerLedger.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ workerId: W.id, type: 'commission', pct: 50, amount: 100, serviceName: 'Haircut' });
    const sale = (await db.sales.toArray())[0];
    expect(sale.lines[0].workerId).toBe(W.id);
    expect(sale.lines[0].workerName).toBe('Rahul');
  });

  it('toggle OFF: finalizeSale writes no commission entries at all', async () => {
    await setupSalon(false);
    await finalizeSale({ payMode: 'cash' });
    expect(await db.workerLedger.count()).toBe(0);
  });
});
