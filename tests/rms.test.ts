/**
 * RMS (Restaurant Management System) pass ke tests — KOT flow, table
 * merge/split/transfer, addons hisaab, order progress (ek hi status
 * source), guest payment imaandari, recipe → stock deduction aur
 * restaurant reports. Sab asal functions par, nakli data par hisaab
 * haath se milaya gaya hai.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/db/db';
import { useCart } from '../src/store/cart';
import { finalizeSale, voidSale } from '../src/lib/sale';
import { computeTotals } from '../src/lib/calc';
import {
  lineUnitPrice, lineTotal, toggleAddon, sortByCourse, nextKotNo, kotAge, kotIsLate,
  stageFromLiveStatus, stageFromKot, guestPayChoices, upiPayLink,
  splitByItems, mergeTablePair, splitMergedNames, transferHold,
  categoryOpenAt, recipeMovesForLines,
  tableTurnover, dishMix, categoryMix, waiterPerformance, avgKotPrepMinutes, voidReasonReport,
} from '../src/lib/rms';
import { menuSnapshot, buildQrLiveOrder, qrLineUnitPrice } from '../src/lib/qrorder';
import type { CartLine, HeldBill, Product, Sale, Table } from '../src/db/types';

const line = (over: any = {}): CartLine => ({
  id: 'l1', productId: 'p1', name: 'Paneer Tikka', qty: 2, price: 200, basePrice: 200,
  cost: 90, gst: 5, unit: 'plate', discount: 0, ...over,
} as CartLine);
const product = (over: any = {}): Product => ({
  id: 'p1', name: 'Paneer Tikka', price: 200, cost: 90, stock: 0, trackStock: false,
  unit: 'plate', category: 'Starters', gst: 5, active: true, ...over,
} as Product);
const table = (over: any = {}): Table => ({ id: 't1', name: 'T1', area: 'Indoor', seats: 4, status: 'free', ...over } as Table);
const hold = (over: any = {}): HeldBill => ({
  id: 'h1', label: 'Hold', lines: [line()], ts: Date.now() - 30 * 60000, ...over,
} as HeldBill);
const sale = (over: any = {}): Sale => ({
  id: 's1', invoiceNo: 'INV-1', ts: Date.now(), lines: [line()], subTotal: 400, itemDiscount: 0,
  billDiscount: 0, couponValue: 0, taxable: 381, gstAmount: 19, roundOff: 0, total: 400,
  profit: 220, payMode: 'cash', status: 'completed', ...over,
} as Sale);

describe('addons hisaab — bill me asal judta hai', () => {
  it('lineUnitPrice = price + addons; lineTotal qty ke saath', () => {
    const l = line({ addons: [{ name: 'Extra Cheese', price: 40 }, { name: 'Butter', price: 10 }] });
    expect(lineUnitPrice(l)).toBe(250);
    expect(lineTotal(l)).toBe(500);
  });
  it('toggleAddon jodta aur hatata hai', () => {
    const on = toggleAddon(line(), { name: 'Extra Cheese', price: 40 });
    expect(on).toHaveLength(1);
    expect(toggleAddon(line({ addons: on }), { name: 'Extra Cheese', price: 40 })).toHaveLength(0);
  });
  it('computeTotals addons ko gross me ginata hai', () => {
    const t = computeTotals([line({ addons: [{ name: 'Extra Cheese', price: 40 }] })], { taxInclusive: true } as any);
    expect(t.subTotal).toBe(480);
  });
  it('soldOut item cart me nahi judta', () => {
    useCart.getState().clear();
    expect(useCart.getState().add(product({ soldOut: true }))).toBe('out');
    expect(useCart.getState().lines).toHaveLength(0);
  });
});

describe('KOT flow', () => {
  it('course kram: starter → main → dessert → drink', () => {
    const sorted = sortByCourse([line({ id: 'a', course: 'dessert' }), line({ id: 'b', course: 'starter' }), line({ id: 'c' }), line({ id: 'd', course: 'drink' })]);
    expect(sorted.map((l) => l.id)).toEqual(['b', 'c', 'a', 'd']);
  });
  it('nextKotNo din-bhar badhta hai, purane din ka ginata nahi', () => {
    const today = Date.now();
    expect(nextKotNo([hold({ kotNo: 'KOT-3', ts: today })], today)).toBe('KOT-4');
    expect(nextKotNo([hold({ kotNo: 'KOT-9', ts: today - 2 * 864e5 })], today)).toBe('KOT-1');
    expect(nextKotNo([], today)).toBe('KOT-1');
  });
  it('kotAge aur deri ki chetaavni prep time se', () => {
    const h = hold({ ts: Date.now() - 40 * 60000 });
    expect(kotAge(h)).toBe(40);
    const byId = new Map([['p1', product({ prepMins: 10 })]]);
    expect(kotIsLate(h, byId)).toBe(true); // 40 > 10+5
    expect(kotIsLate(hold({ ts: Date.now() - 5 * 60000 }), byId)).toBe(false);
  });
  it('item-wise split ka hisaab', () => {
    const lines = [line({ id: 'a', qty: 1, price: 100 }), line({ id: 'b', qty: 1, price: 300 })];
    const r = splitByItems(lines, new Set(['b']));
    expect(r).toEqual({ picked: 300, rest: 100, total: 400 });
  });
});

describe('order progress — EK hi status source', () => {
  it('live status se stage', () => {
    expect(stageFromLiveStatus('new')).toBe(1);
    expect(stageFromLiveStatus('preparing')).toBe(2);
    expect(stageFromLiveStatus('ready')).toBe(3);
    expect(stageFromLiveStatus('packed')).toBe(3);
    expect(stageFromLiveStatus('delivered')).toBe(4);
    expect(stageFromLiveStatus('delivered', true)).toBe(5);
  });
  it('KOT line states se stage — sabse aage wali haalat', () => {
    expect(stageFromKot(hold({ lineStates: { l1: 'pending' } }))).toBe(1);
    expect(stageFromKot(hold({ lineStates: { l1: 'cooking' } }))).toBe(2);
    expect(stageFromKot(hold({ lineStates: { l1: 'ready' } }))).toBe(3);
    expect(stageFromKot(hold({ lineStates: { l1: 'served' } }))).toBe(4);
    expect(stageFromKot(hold({ lineStates: { l1: 'void' } }))).toBe(1);
    expect(stageFromKot(hold({ lineStates: { l1: 'served' } }), true)).toBe(5);
  });
});

describe('tables — merge / split / transfer', () => {
  it('merge: dusri table pehli me milti hai, dusri khaali', () => {
    const { main, other } = mergeTablePair(table({ status: 'occupied', since: 100 }), table({ id: 't2', name: 'T2', status: 'occupied', since: 200 }));
    expect(main.mergedNames).toEqual(['T2']);
    expect(main.since).toBe(100);
    expect(other.status).toBe('free');
    expect(other.since).toBeUndefined();
    expect(splitMergedNames(main)).toEqual(['T2']);
  });
  it('transfer: hold nayi table par, purani khaali, nayi occupied', () => {
    const from = table({ status: 'occupied', since: 500 });
    const to = table({ id: 't2', name: 'T2' });
    const r = transferHold(hold({ tableId: 't1', tableName: 'T1' }), from, to);
    expect(r.hold.tableId).toBe('t2');
    expect(r.hold.tableName).toBe('T2');
    expect(r.from.status).toBe('free');
    expect(r.to.status).toBe('occupied');
    expect(r.to.since).toBe(500);
  });
});

describe('guest payment — sirf asal jude options', () => {
  it('kuch na juda ho to SIRF counter cash', () => {
    expect(guestPayChoices(undefined).map((c) => c.id)).toEqual(['counter']);
    expect(guestPayChoices({ providers: [], counterCash: true }).map((c) => c.id)).toEqual(['counter']);
  });
  it('UPI + gateway jude hon to teeno, counter hamesha', () => {
    const ch = guestPayChoices({ upiVpa: 'shop@okhdfc', providers: ['Razorpay'], counterCash: true });
    expect(ch.map((c) => c.id)).toEqual(['upi', 'online', 'counter']);
  });
  it('upiPayLink asal UPI deep link banata hai', () => {
    const link = upiPayLink({ upiVpa: 'shop@okhdfc', upiPayee: 'Test Shop', providers: [], counterCash: true }, 250, 'Order QR-1');
    expect(link).toContain('upi://pay?pa=shop%40okhdfc');
    expect(link).toContain('am=250.00');
    expect(upiPayLink(undefined, 100, 'x')).toBeNull();
  });
});

describe('menu hours', () => {
  const hours = [{ category: 'Breakfast', from: '07:00', to: '11:00' }];
  it('ghanton ke andar khula, bahar band; bina entry ke hamesha khula', () => {
    expect(categoryOpenAt(hours, 'Breakfast', new Date('2026-01-01T09:00:00'))).toBe(true);
    expect(categoryOpenAt(hours, 'Breakfast', new Date('2026-01-01T13:00:00'))).toBe(false);
    expect(categoryOpenAt(hours, 'Dinner', new Date('2026-01-01T13:00:00'))).toBe(true);
    expect(categoryOpenAt([], 'Breakfast', new Date('2026-01-01T13:00:00'))).toBe(true);
  });
});

describe('QR snapshot + guest order', () => {
  it('snapshot me food fields, pay aur hours jaate hain', () => {
    const snap = menuSnapshot([product({ foodType: 'veg', spiceLevel: 2, prepMins: 12, chefSpecial: true, soldOut: true, comboNote: 'Combo', addons: [{ id: 'a1', name: 'Extra Cheese', price: 40 }], variants: [{ name: 'Large', price: 300, stock: 0 }] })], 'Test Shop', 1000, {
      pay: { upiVpa: 'shop@okhdfc', providers: ['Razorpay'], counterCash: true },
      hours: [{ category: 'Starters', from: '09:00', to: '23:00' }],
    });
    const it0 = snap.items[0];
    expect(it0.foodType).toBe('veg');
    expect(it0.spiceLevel).toBe(2);
    expect(it0.soldOut).toBe(true);
    expect(it0.addons?.[0].price).toBe(40);
    expect(it0.variants?.[0].price).toBe(300);
    expect(snap.pay?.upiVpa).toBe('shop@okhdfc');
    expect(snap.hours).toHaveLength(1);
  });
  it('guest order ka total variant + addons ke saath', () => {
    const item = { id: 'p1', name: 'Dosa', price: 120, category: 'Main', unit: 'plate', variants: [{ name: 'Large', price: 180 }], addons: [{ id: 'a1', name: 'Extra Cheese', price: 40 }] };
    const pick = { item, qty: 2, variantName: 'Large', addons: [{ name: 'Extra Cheese', price: 40 }] };
    expect(qrLineUnitPrice(pick)).toBe(220);
    const lo = buildQrLiveOrder({ tableLabel: 'T4', name: 'Asha', phone: '9811012345', payChoice: 'upi', items: [pick], now: 5000 });
    expect(lo.total).toBe(440);
    expect(lo.tableLabel).toBe('T4');
    expect(lo.lines[0].name).toContain('Large');
    expect(lo.lines[0].addons).toEqual(['Extra Cheese']);
    expect(lo.meta?.payChoice).toBe('upi');
  });
});

describe('recipe → stock (asal finalize / void par)', () => {
  const TABLES = ['products', 'sales', 'recipes', 'stockLogs', 'customers', 'ledger'] as const;
  beforeEach(async () => {
    for (const t of TABLES) await (db as any)[t].clear();
    useCart.getState().clear();
  });
  it('dish bikne par samagri ghategi, void par wapas', async () => {
    const dish = product({ id: 'dish1', name: 'Paneer Butter Masala', price: 250, trackStock: false });
    const ing = product({ id: 'ing1', name: 'Paneer (raw)', price: 0, cost: 300, stock: 100, trackStock: true, unit: 'kg' });
    await db.products.bulkAdd([dish, ing] as any);
    await db.recipes.add({ id: 'r1', productId: 'dish1', name: 'PBM recipe', yield: 2, items: [{ productId: 'ing1', qty: 1, unit: 'kg' }] } as any);
    // recipeMoves shudh hisaab: 4 dish / yield 2 × 1kg = 2kg
    expect(recipeMovesForLines([{ productId: 'dish1', qty: 4 }], [{ id: 'r1', productId: 'dish1', yield: 2, items: [{ productId: 'ing1', qty: 1 }] } as any])).toEqual([{ productId: 'ing1', qty: 2 }]);

    useCart.getState().add(dish as any, 4);
    const s1 = await finalizeSale({ payMode: 'cash' });
    const after = await db.products.get('ing1');
    expect(after?.stock).toBe(98);
    await voidSale(s1.id, 'test void');
    const back = await db.products.get('ing1');
    expect(back?.stock).toBe(100);
  });
});

describe('restaurant reports', () => {
  it('table turnover + waiter performance sale meta se', () => {
    const sales = [
      sale({ id: 'a', total: 400, meta: { tableName: 'T1', waiterName: 'Raju' } }),
      sale({ id: 'b', total: 600, meta: { tableName: 'T1', waiterName: 'Raju' } }),
      sale({ id: 'c', total: 300, meta: { tableName: 'T2', waiterName: 'Seema' } }),
      sale({ id: 'd', total: 999, status: 'void', meta: { tableName: 'T9', waiterName: 'X' } }),
    ];
    const tt = tableTurnover(sales);
    expect(tt[0]).toMatchObject({ table: 'T1', bills: 2, revenue: 1000, avgBill: 500 });
    expect(tt.find((r) => r.table === 'T9')).toBeUndefined();
    const wp = waiterPerformance(sales);
    expect(wp[0]).toMatchObject({ waiter: 'Raju', bills: 2, revenue: 1000 });
  });
  it('dish mix + category mix share ke saath', () => {
    const sales = [sale({ lines: [line({ qty: 2, price: 200 }), line({ id: 'l2', productId: 'p2', name: 'Naan', qty: 4, price: 50 })] })];
    const dm = dishMix(sales);
    expect(dm[0]).toMatchObject({ name: 'Paneer Tikka', qty: 2, revenue: 400, sharePct: 66.7 });
    const cm = categoryMix(sales, [product(), product({ id: 'p2', name: 'Naan', category: 'Breads' })]);
    expect(cm.map((r) => r.name)).toEqual(['Starters', 'Breads']);
  });
  it('avg KOT time + void reasons', () => {
    const orders = [
      { id: 'o1', ts: 0, readyAt: 20 * 60000 },
      { id: 'o2', ts: 0, readyAt: 40 * 60000 },
      { id: 'o3', ts: 0 },
    ] as any;
    expect(avgKotPrepMinutes(orders)).toBe(30);
    const rows = voidReasonReport([sale({ status: 'void', voidReason: 'Customer cancelled', total: 250 })], [{ id: 'o9', status: 'cancelled', note: 'Too late', total: 100 }] as any);
    expect(rows.find((r) => r.reason === 'Customer cancelled')?.amount).toBe(250);
    expect(rows.find((r) => r.reason === 'Order cancel: Too late')?.count).toBe(1);
  });
});
