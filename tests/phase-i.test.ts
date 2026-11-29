import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { stockGate, conflictGate, geoGate, distanceMeters } from '../src/lib/freedom';
import { scheduleOf, isScheduledDrug, rxGate, h1Register, licenceState } from '../src/lib/pharmacy';
import {
  appointmentConflicts, packageFrozen, freezeResult, transferPackage, packageDunning, winbackSegments,
} from '../src/lib/salon';
import { varianceReport } from '../src/lib/variance';
import {
  emiDueForMonth, emiSettlement, advancesOutstanding, fnfStatement,
  pfEcrText, esiSummaryRows, bankFileRows, leaveDays, leaveAttendanceRows, type PayrollRow,
} from '../src/lib/hr';
import { encodeQrCfg, decodeQrCfg, menuSnapshot, buildQrLiveOrder, qrOrderUrl } from '../src/lib/qrorder';
import { finalizeSale } from '../src/lib/sale';
import { db } from '../src/db/db';
import { useCart } from '../src/store/cart';
import { useSettings } from '../src/store/settings';
import type { Appointment, CartLine, Customer, PackageAccount, Product, Recipe, Sale, Staff, StockLog, WorkerLedgerEntry, WriteOff } from '../src/db/types';

const P = (over: Partial<Product> = {}): Product => ({
  id: 'p_' + Math.random().toString(36).slice(2), name: 'X', sku: '', category: 'C', unit: 'pc',
  cost: 6, price: 10, stock: 5, lowStock: 1, gst: 5, active: true, trackStock: true, createdAt: 0, updatedAt: 0, ...over,
} as Product);
const S = (over: Partial<Sale> = {}): Sale => ({
  id: 's_' + Math.random().toString(36).slice(2), invoiceNo: 'INV-1', ts: Date.now(), lines: [],
  subTotal: 0, itemDiscount: 0, billDiscount: 0, couponValue: 0, taxable: 0, gstAmount: 0, roundOff: 0,
  total: 0, profit: 0, payMode: 'cash', status: 'completed', ...over,
} as Sale);

/* ── I-1 Freedom audit ──────────────────────────────────────────── */

describe('Stock rule (owner order): stock khatam = Out of Stock, add NAHI hoga', () => {
  it('in-stock tracked items add; faisla cart me pade qty ko gin kar hota hai', () => {
    expect(stockGate(P({ stock: 3 }))).toBe('add');
    expect(stockGate(P({ stock: 3 }), 2)).toBe('add');
    expect(stockGate(P({ stock: 3 }), 3)).toBe('block');
  });
  it('zero/negative stock tracked item HAMESHA block — koi warn-and-add toggle nahi bacha', () => {
    expect(stockGate(P({ stock: 0 }))).toBe('block');
    expect(stockGate(P({ stock: -2 }))).toBe('block');
    expect((useSettings.getState() as any).negativeStock).toBeUndefined();
  });
  it('services aur untracked items stock zero par bhi hamesha add hote hain', () => {
    expect(stockGate(P({ stock: 0, trackStock: false }))).toBe('add');
    expect(stockGate(P({ stock: 0, kind: 'service' as any }))).toBe('add');
  });
  it('baaki freedom defaults permissive hi hain (khata / roles / Rx — sab opt-in)', () => {
    expect(useSettings.getState().creditLimitBlock).toBe(false);
    expect(useSettings.getState().enforceRoles).toBe(false);
    expect(useSettings.getState().requireRxForScheduleH).toBe(false);
  });
  it('conflict + geo gates never block unless the owner toggles are on', () => {
    expect(conflictGate(true, false)).toBe('warn');
    expect(conflictGate(true, true)).toBe('block');
    expect(conflictGate(false, true)).toBe('ok');
    expect(geoGate(500, true, false, 200)).toBe('flag');
    expect(geoGate(500, true, true, 200)).toBe('block');
    expect(geoGate(50, true, true, 200)).toBe('inside');
    expect(geoGate(500, false, true, 200)).toBe('off');
    expect(distanceMeters(28.61, 77.2, 28.61, 77.2)).toBe(0);
    expect(distanceMeters(28.61, 77.2, 28.62, 77.2)).toBeGreaterThan(1000);
  });
});

describe('cart stock cap (POS path)', () => {
  beforeEach(() => { useCart.setState({ lines: [] }); });

  it('tracked product ki qty available stock se upar NAHI jati — add cap, phir Out of Stock', () => {
    const p = P({ id: 'cap1', stock: 2 });
    expect(useCart.getState().add(p, 5)).toBe('capped');
    expect(useCart.getState().lines[0].qty).toBe(2);
    expect(useCart.getState().add(p, 1)).toBe('out');
    expect(useCart.getState().lines[0].qty).toBe(2);
    const id = useCart.getState().lines[0].id;
    useCart.getState().setQty(id, 9);
    expect(useCart.getState().lines[0].qty).toBe(2);
    useCart.getState().inc(id, 1);
    expect(useCart.getState().lines[0].qty).toBe(2);
    useCart.getState().inc(id, -1);
    expect(useCart.getState().lines[0].qty).toBe(1);
    expect(useCart.getState().add(p, 1)).toBe('added');
    expect(useCart.getState().lines[0].qty).toBe(2);
  });

  it('zero-stock tracked product cart me add hi nahi hota', () => {
    expect(useCart.getState().add(P({ id: 'cap0', stock: 0 }), 1)).toBe('out');
    expect(useCart.getState().lines).toHaveLength(0);
  });

  it('service aur untracked lines bina kisi cap ke add hoti hain', () => {
    expect(useCart.getState().add(P({ id: 'svc1', kind: 'service' as any, stock: 0 }), 3)).toBe('added');
    expect(useCart.getState().add(P({ id: 'un1', trackStock: false, stock: 0 }), 99)).toBe('added');
    expect(useCart.getState().lines).toHaveLength(2);
  });
});

describe('finalizeSale: stock hard limit, baaki checks warn-only', () => {
  const med = P({ id: 'p_med', name: 'Paracetamol', stock: 1, price: 30, cost: 20, tags: ['H1'] });
  const line = (p: Product, qty: number): CartLine => ({
    id: 'l_' + Math.random(), productId: p.id, name: p.name, qty, price: p.price, basePrice: p.price,
    cost: p.cost, gst: p.gst, unit: p.unit, discount: 0,
  } as CartLine);

  beforeEach(async () => {
    for (const t of ['products', 'sales', 'customers', 'stockLogs', 'packageAccounts', 'workerLedger', 'ledger', 'orders', 'coupons', 'activity', 'staff', 'payroll'] as const) {
      await (db as any)[t].clear();
    }
    useSettings.setState({ systemId: 'pharmacy' as any, workerServiceEnabled: false, requireRxForScheduleH: false });
    await db.products.add(med);
    useCart.setState({ lines: [], customerId: undefined, customerName: undefined, coupon: null, billDiscount: 0, pointsRedeemed: 0, exchange: null });
  });

  it('selling MORE than stock is REFUSED — Out of Stock, aur na sale banti hai na stock hilti hai', async () => {
    useCart.setState({ lines: [line(med, 5)] });
    await expect(finalizeSale({ payMode: 'cash' })).rejects.toThrow(/Out of Stock/);
    expect((await db.products.get('p_med'))?.stock).toBe(1);
    expect(await db.sales.count()).toBe(0);
  });

  it('service + untracked lines bina stock ke bhi complete hoti hain', async () => {
    const svc = P({ id: 'p_svc', name: 'Consult', kind: 'service' as any, stock: 0, price: 500, cost: 0 });
    const un = P({ id: 'p_un', name: 'Loose Item', trackStock: false, stock: 0, price: 40, cost: 10 });
    await db.products.bulkAdd([svc, un]);
    useCart.setState({ lines: [line(svc, 1), line(un, 10)] });
    const sale = await finalizeSale({ payMode: 'cash' });
    expect(sale.total).toBeGreaterThan(0);
    expect(sale.lines).toHaveLength(2);
  });

  it('an H1 sale with NO doctor / patient capture completes when the Rx rule is OFF', async () => {
    useCart.setState({ lines: [line(med, 1)] });
    const sale = await finalizeSale({ payMode: 'cash' });
    expect(sale.lines).toHaveLength(1);
  });
});

/* ── Pharmacy: schedule + Rx gate + register + licence ──────────── */

describe('pharmacy Phase I', () => {
  it('scheduleOf reads tags in all stored shapes', () => {
    expect(scheduleOf(P({ tags: ['H1'] }))).toBe('H1');
    expect(scheduleOf(P({ tags: ['Schedule H'] }))).toBe('H');
    expect(scheduleOf(P({ tags: ['schedule x'] }))).toBe('X');
    expect(scheduleOf(P({ tags: ['OTC'] }))).toBe('OTC');
    expect(scheduleOf(P({ tags: ['strip'] }))).toBe('');
    expect(isScheduledDrug(P({ tags: ['H'] }))).toBe(true);
    expect(isScheduledDrug(P({ tags: ['OTC'] }))).toBe(false);
  });

  it('rxGate blocks ONLY when the owner rule is ON and captures are missing', () => {
    const med = P({ id: 'm1', tags: ['H1'] });
    const byId = new Map([[med.id, med]]);
    const lines = [{ productId: 'm1' }];
    expect(rxGate(lines, byId, {}, false, false)).toMatchObject({ h1Count: 1, blocked: false });
    expect(rxGate(lines, byId, {}, false, true)).toMatchObject({ blocked: true, missing: ['Doctor', 'Patient'] });
    expect(rxGate(lines, byId, { doctor: 'Dr. Rao' }, true, true)).toMatchObject({ blocked: false, missing: [] });
    expect(rxGate([{ productId: 'nope' }], byId, {}, false, true)).toMatchObject({ h1Count: 0, blocked: false });
  });

  it('h1Register lists scheduled lines with doctor/patient/Rx from the bill capture', () => {
    const med = P({ id: 'm1', name: 'Alprazolam 0.5', tags: ['H1'], batch: 'B9' });
    const plain = P({ id: 'm2', name: 'Candy', tags: [] });
    const sale = S({
      invoiceNo: 'INV-9', customerName: 'Ravi', meta: { doctor: 'Dr. Rao', rxNo: 'RX-7' },
      lines: [
        { productId: 'm1', name: 'Alprazolam 0.5', qty: 2 } as any,
        { productId: 'm2', name: 'Candy', qty: 1 } as any,
      ],
    });
    const rows = h1Register([sale], [med, plain]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ invoiceNo: 'INV-9', schedule: 'H1', qty: 2, doctor: 'Dr. Rao', patient: 'Ravi', rxNo: 'RX-7', batch: 'B9' });
  });

  it('licenceState warns — expired/expiring/ok/unknown', () => {
    const now = new Date('2026-06-15T00:00:00').getTime();
    expect(licenceState({ licenceValidTill: '2026-06-01' }, now)).toBe('expired');
    expect(licenceState({ licenceValidTill: '2026-07-01' }, now)).toBe('expiring');
    expect(licenceState({ licenceValidTill: '2027-06-01' }, now)).toBe('ok');
    expect(licenceState({}, now)).toBe('unknown');
  });
});

/* ── QR ordering ────────────────────────────────────────────────── */

describe('QR table ordering', () => {
  it('cfg encode/decode round-trips and rejects junk', () => {
    const enc = encodeQrCfg({ provider: 'supabase', url: 'https://x.supabase.co', anonKey: 'anon' } as any, 'Momo Point');
    const dec = decodeQrCfg(enc);
    expect(dec?.shop).toBe('Momo Point');
    expect(dec?.cfg).toMatchObject({ provider: 'supabase', url: 'https://x.supabase.co', anonKey: 'anon' });
    expect(decodeQrCfg('garbage!!')).toBeNull();
    expect(decodeQrCfg(null)).toBeNull();
    expect(decodeQrCfg(encodeQrCfg({ provider: 'none' } as any, 'S'))).toBeNull();
  });
  it('menu snapshot skips inactive products; QR order totals + channel qr', () => {
    const snap = menuSnapshot([P({ id: 'a', name: 'Momo', price: 120 }), P({ id: 'b', name: 'Old', price: 1, active: false })], 'Momo Point', 5);
    expect(snap.items).toHaveLength(1);
    const lo = buildQrLiveOrder({ tableLabel: 'T4', items: [{ item: snap.items[0], qty: 2 }], now: 1000 });
    expect(lo).toMatchObject({ channel: 'qr', tableLabel: 'T4', total: 240, status: 'new' });
    expect(lo.lines[0]).toMatchObject({ qty: 2, station: 'Kitchen' });
    expect(qrOrderUrl('https://x.github.io/app/#/tables', 'T 4', 'CFG')).toBe('https://x.github.io/app/#/order?t=T%204&cfg=CFG');
  });
});

/* ── I-3 recount guard ──────────────────────────────────────────── */

describe('features.md recount (Features page parser logic)', () => {
  it('numbering is continuous 1..N, the Total line matches, and README agrees', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const root = process.cwd();
    const md = fs.readFileSync(path.join(root, 'public/features.md'), 'utf8');
    const nums: number[] = [];
    for (const line of md.split('\n')) {
      const m = line.match(/^(\d+)\.\s+(.+)/);
      if (m) nums.push(+m[1]);
    }
    expect(nums.length).toBeGreaterThan(400);
    expect(nums.every((v, i) => v === i + 1)).toBe(true);
    expect(md).toContain(`**Total: ${nums.length} documented features.**`);
    expect(md).toContain('Counting rule');
    const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
    expect(readme).toContain(`**${nums.length} features**`);
    const rootCopy = fs.readFileSync(path.join(root, 'FEATURES.md'), 'utf8');
    expect(rootCopy).toBe(md);
  });
});

/* ── Salon ──────────────────────────────────────────────────────── */

describe('salon Phase I', () => {
  const appt = (over: Partial<Appointment> = {}): Appointment => ({
    id: 'a_' + Math.random().toString(36).slice(2), ts: new Date('2026-06-15T10:00:00').getTime(),
    durationMin: 60, customerName: 'A', service: 'Cut', price: 300, status: 'booked', createdAt: 0, ...over,
  } as Appointment);

  it('conflict fires on staff OR resource overlap, not on disjoint slots', () => {
    const existing = [appt({ staffId: 'st1', resourceId: 'ch1' })];
    const base = { id: 'new', ts: new Date('2026-06-15T10:30:00').getTime(), durationMin: 30 };
    expect(appointmentConflicts(existing, { ...base, staffId: 'st1' })).toHaveLength(1);
    expect(appointmentConflicts(existing, { ...base, resourceId: 'ch1' })[0].kind).toBe('resource');
    expect(appointmentConflicts(existing, { ...base, staffId: 'st2', resourceId: 'ch2' })).toHaveLength(0);
    expect(appointmentConflicts(existing, { ...base, ts: new Date('2026-06-15T12:00:00').getTime(), staffId: 'st1' })).toHaveLength(0);
    expect(appointmentConflicts([appt({ status: 'cancelled', staffId: 'st1' })], { ...base, staffId: 'st1' })).toHaveLength(0);
  });

  it('package freeze pauses and pushes expiry by the frozen days', () => {
    const acc = { id: 'pk', expiresAt: 100 * 864e5, totalVisits: 5, usedVisits: 1 } as PackageAccount;
    const r = freezeResult(acc, 10, 0);
    expect(r.frozenUntil).toBe(10 * 864e5);
    expect(r.expiresAt).toBe(110 * 864e5);
    expect(packageFrozen({ ...acc, frozenUntil: 5000 }, 4000)).toBe(true);
    expect(packageFrozen({ ...acc, frozenUntil: 5000 }, 6000)).toBe(false);
  });

  it('package transfer closes the old account and moves remaining visits', () => {
    const acc = {
      id: 'pk', customerId: 'c1', customerName: 'Old', packageProductId: 'pp', packageName: 'Pack',
      serviceId: 'svc', serviceName: 'Facial', totalVisits: 10, usedVisits: 4, ts: 0,
    } as PackageAccount;
    const { closeOld, createNew } = transferPackage(acc, { id: 'c2', name: 'New' }, 'pk2', 123);
    expect(closeOld.usedVisits).toBe(10);
    expect(createNew).toMatchObject({ customerId: 'c2', totalVisits: 6, usedVisits: 0, transferredFrom: 'Old' });
  });

  it('dunning lists package holders inactive 30+ days with visits left', () => {
    const now = 100 * 864e5;
    const acc = {
      id: 'pk', customerId: 'c1', customerName: 'A', packageProductId: 'pp', packageName: 'P',
      serviceId: 'svc', serviceName: 'Cut', totalVisits: 5, usedVisits: 1, ts: now - 50 * 864e5,
    } as PackageAccount;
    const rows = packageDunning([acc], [], 30, now);
    expect(rows).toHaveLength(1);
    expect(rows[0].remaining).toBe(4);
    expect(packageDunning([acc], [], 60, now)).toHaveLength(0);
  });

  it('win-back buckets customers at 30/60/90 by last visit', () => {
    const now = 200 * 864e5;
    const cust = (id: string, daysAgo: number) => ({ id, name: id, phone: '98100', points: 0, credit: 0, totalSpend: 0, visits: 0, createdAt: 0, lastVisit: now - daysAgo * 864e5 } as Customer);
    const rows = winbackSegments([cust('a', 35), cust('b', 75), cust('c', 120), cust('d', 5)], [], now);
    expect(rows.map((r) => [r.customer.id, r.bucket])).toEqual([['c', 90], ['b', 60], ['a', 30]]);
  });
});

/* ── Restaurant variance ────────────────────────────────────────── */

describe('variance report', () => {
  it('theoretical = recipe × dishes sold; actual = production + wastage; flags over threshold', () => {
    const dish = P({ id: 'dish', name: 'Paneer Butter Masala', price: 250 });
    const paneer = P({ id: 'ing', name: 'Paneer', unit: 'kg', cost: 400 });
    const recipe = { id: 'r1', productId: 'dish', productName: dish.name, yield: 1, items: [{ productId: 'ing', name: 'Paneer', qty: 0.2, unit: 'kg' }], updatedAt: 0 } as Recipe;
    const sale = S({ ts: 1000, lines: [{ productId: 'dish', qty: 10 } as any] });
    const logs = [{ id: 'l1', productId: 'ing', productName: 'Paneer', type: 'transfer', qty: -2.6, before: 10, after: 7.4, ts: 1000, ref: 'PROD-r1' } as StockLog];
    const waste = [{ id: 'w1', ts: 1000, productId: 'ing', productName: 'Paneer', qty: 0.4, unit: 'kg', reason: 'wastage', cost: 400, value: 160 } as WriteOff];
    const rows = varianceReport([recipe], [sale], logs, waste, [dish, paneer], 0, 2000, 20);
    expect(rows).toHaveLength(1);
    expect(rows[0].theoretical).toBe(2);        // 10 dishes × 0.2 kg
    expect(rows[0].actual).toBe(3);             // 2.6 produced + 0.4 wasted
    expect(rows[0].variancePct).toBe(50);
    expect(rows[0].over).toBe(true);
    expect(rows[0].costImpact).toBe(400);       // 1 kg × ₹400
  });
});

/* ── HR: EMI, statutory, F&F, leave ─────────────────────────────── */

describe('HR Phase I', () => {
  const entry = (over: Partial<WorkerLedgerEntry> = {}): WorkerLedgerEntry => ({
    id: 'e_' + Math.random().toString(36).slice(2), ts: 0, workerId: 'w1', workerName: 'Rahul',
    type: 'advance', amount: 0, ...over,
  } as WorkerLedgerEntry);

  it('EMI due = min(monthly, remaining) across loans, 0 once settled for the month', () => {
    const entries = [entry({ amount: 10000, emiMonthly: 2000, emiRemaining: 5000 })];
    expect(emiDueForMonth(entries, 'w1', '2026-06')).toBe(2000);
    const settled = [...entries, entry({ type: 'adjustment', amount: 2000, note: 'EMI 2026-06 — advance katauti (payroll)' })];
    expect(emiDueForMonth(settled, 'w1', '2026-06')).toBe(0);
    expect(emiDueForMonth([entry({ amount: 900, emiMonthly: 2000, emiRemaining: 900 })], 'w1', '2026-06')).toBe(900);
  });

  it('EMI settlement cuts remaining FIFO and writes one adjustment entry', () => {
    const entries = [
      entry({ id: 'a1', amount: 3000, emiMonthly: 1000, emiRemaining: 1500 }),
      entry({ id: 'a2', amount: 5000, emiMonthly: 1000, emiRemaining: 4000 }),
    ];
    const { updates, entry: adj } = emiSettlement(entries, 'w1', 'Rahul', '2026-06');
    expect(adj).toMatchObject({ type: 'adjustment', amount: 2000, period: '2026-06' });
    // due ₹2,000: pehle a1 se ₹1,500 (poora bacha), phir a2 se ₹500
    expect(updates).toEqual([{ id: 'a1', emiRemaining: 0 }, { id: 'a2', emiRemaining: 3500 }]);
  });

  it('advancesOutstanding = plain + EMI-remaining (payouts commission se adjust hote hain, yahan nahi)', () => {
    const entries = [
      entry({ amount: 3000 }),
      entry({ amount: 10000, emiMonthly: 2000, emiRemaining: 4000 }),
      entry({ type: 'payout', amount: 2500 }),
    ];
    expect(advancesOutstanding(entries, 'w1')).toBe(7000);
  });

  it('F&F = salary + commission − advances', () => {
    const staff = { id: 'w1', name: 'Rahul' } as Staff;
    const entries = [entry({ amount: 1000 })];
    const f = fnfStatement({ staff, monthKey: '2026-06', salaryDue: 12000, commissionDue: 3000, entries });
    expect(f.netPayable).toBe(14000);
  });

  it('PF ECR lines follow the #~# layout with the 15,000 wage ceiling, and missing UAN warns', () => {
    const rows: PayrollRow[] = [
      { staff: { id: 'w1', name: 'Rahul', uan: '100123456789' } as Staff, present: 26, half: 0, leave: 0, daysInMonth: 30, grossWages: 20000 },
      { staff: { id: 'w2', name: 'Bina UAN' } as Staff, present: 26, half: 0, leave: 0, daysInMonth: 30, grossWages: 9000 },
    ];
    const { text, warnings } = pfEcrText(rows);
    const lines = text.split('\r\n').filter(Boolean);
    expect(lines).toHaveLength(1);
    const f = lines[0].split('#~#');
    expect(f[0]).toBe('100123456789');
    expect(f[3]).toBe('15000');            // EPF wages capped
    expect(f[6]).toBe('1800');             // EPF 12% of 15000
    expect(f[7]).toBe('1250');             // EPS 8.33% of 15000 (rounded)
    expect(warnings.some((w) => w.includes('Bina UAN'))).toBe(true);
  });

  it('ESI + bank rows compute shares and warn on missing ids', () => {
    const rows: PayrollRow[] = [
      { staff: { id: 'w1', name: 'Rahul', esiNo: 'ESI-1', bankAccount: '123', bankIfsc: 'SBIN0001' } as Staff, present: 20, half: 2, leave: 0, daysInMonth: 30, grossWages: 10000 },
    ];
    const esi = esiSummaryRows(rows);
    expect(esi.rows[0]).toMatchObject({ days_paid: 21, employee_esi_0_75: 75, employer_esi_3_25: 325 });
    const bank = bankFileRows([{ staff: rows[0].staff, amount: 9500 }]);
    expect(bank.rows[0]).toMatchObject({ account_no: '123', amount: 9500 });
    expect(bank.warnings).toHaveLength(0);
  });

  it('leave days expand inclusively and become leave attendance rows', () => {
    expect(leaveDays('2026-06-10', '2026-06-12')).toEqual(['2026-06-10', '2026-06-11', '2026-06-12']);
    const rows = leaveAttendanceRows({ id: 'lr', staffId: 'w1', staffName: 'Rahul', from: '2026-06-10', to: '2026-06-11', type: 'casual', status: 'approved', createdAt: 0 });
    expect(rows).toHaveLength(2);
    expect(rows[0].status).toBe('leave');
  });
});
