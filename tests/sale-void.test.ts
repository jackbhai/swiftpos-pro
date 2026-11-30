/**
 * Sale VOID (delete) ke tests — owner ne haan bola (2026-11-30):
 * sale record mit-ta nahi, VOID mark hota hai aur finalizeSale ka
 * har hisaab ulta padta hai — stock wapas, khata ulta, points ulta,
 * reports se bahar, commission/package/coupon ulta.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/db/db';
import { voidSale } from '../src/lib/sale';
import { salesInRange, dailySeries } from '../src/lib/analytics';
import { withVoidStamp } from '../src/lib/receipt';
import type { Sale } from '../src/db/types';

const TABLES = ['products', 'sales', 'customers', 'stockLogs', 'ledger', 'workerLedger', 'packageAccounts', 'coupons', 'activity'] as const;

beforeEach(async () => {
  for (const t of TABLES) await (db as any)[t].clear();
});

const line = (over: any = {}) => ({
  id: 'l1', productId: 'p1', name: 'Aata 5kg', qty: 3, price: 100, basePrice: 100,
  cost: 80, gst: 5, unit: 'pkt', discount: 0, ...over,
});
const sale = (over: any = {}): Sale => ({
  id: 'sa_1', invoiceNo: 'INV-00001', ts: Date.now(), lines: [line()],
  subTotal: 300, itemDiscount: 0, billDiscount: 0, couponValue: 0, taxable: 286,
  gstAmount: 14, roundOff: 0, total: 300, profit: 60, payMode: 'cash',
  status: 'completed', ...over,
} as Sale);
const product = (over: any = {}) => ({
  id: 'p1', name: 'Aata 5kg', price: 100, cost: 80, stock: 7, trackStock: true,
  unit: 'pkt', category: 'Kirana', gst: 5, ...over,
});
const customer = (over: any = {}) => ({
  id: 'c1', name: 'Ramesh', phone: '9811012345', credit: 0, totalSpend: 0,
  visits: 0, points: 0, ...over,
});

describe('voidSale — stock wapas', () => {
  it('tracked item ki qty inventory me wapas judti hai + stock log banta hai', async () => {
    await db.products.add(product() as any);           // sale ke baad stock 7 bacha tha
    await db.sales.add(sale());
    await voidSale('sa_1');
    expect((await db.products.get('p1'))!.stock).toBe(10); // 7 + 3 wapas
    const logs = await db.stockLogs.where('productId').equals('p1').toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ type: 'return', qty: 3, before: 7, after: 10, ref: 'INV-00001' });
    const s = await db.sales.get('sa_1');
    expect(s!.status).toBe('void');
    expect(s!.voidedAt).toBeGreaterThan(0);
  });

  it('service line aur untracked product ka stock nahi hilta', async () => {
    await db.products.add(product({ id: 'svc', name: 'Haircut', kind: 'service', stock: 0 }) as any);
    await db.products.add(product({ id: 'p2', name: 'Loose Item', trackStock: false, stock: 5 }) as any);
    await db.sales.add(sale({
      lines: [
        line({ id: 'l1', productId: 'svc', name: 'Haircut', qty: 1 }),
        line({ id: 'l2', productId: 'p2', name: 'Loose Item', qty: 2 }),
      ],
    }));
    await voidSale('sa_1');
    expect((await db.products.get('p2'))!.stock).toBe(5);
    expect(await db.stockLogs.count()).toBe(0);
  });

  it('service ke consumables bhi wapas aate hain', async () => {
    await db.products.add(product({ id: 'svc', name: 'Facial', kind: 'service', stock: 0, consumables: [{ productId: 'serum', qty: 0.5 }] }) as any);
    await db.products.add(product({ id: 'serum', name: 'Serum', stock: 4 }) as any);
    await db.sales.add(sale({ lines: [line({ productId: 'svc', name: 'Facial', qty: 2 })] }));
    await voidSale('sa_1');
    expect((await db.products.get('serum'))!.stock).toBe(5); // 4 + 0.5×2
  });
});

describe('voidSale — khata + customer ulta', () => {
  it('credit sale: udhaar ghata, reversal ledger entry banti hai, spend/visits/points ulta', async () => {
    await db.customers.add(customer({ credit: 500, totalSpend: 1500, visits: 3, points: 130 }) as any);
    await db.sales.add(sale({
      payMode: 'credit', total: 500, customerId: 'c1', customerName: 'Ramesh',
      pointsEarned: 50, pointsRedeemed: 20,
    }));
    await db.ledger.add({
      id: 'lg_orig', ts: Date.now(), party: 'customer', partyId: 'c1', partyName: 'Ramesh',
      direction: 'out', amount: 500, mode: 'credit', ref: 'INV-00001', note: 'Udhaar diya — credit sale', balanceAfter: 500,
    } as any);
    await voidSale('sa_1', 'galat bill ban gaya tha');
    const c = await db.customers.get('c1');
    expect(c!.credit).toBe(0);          // 500 − 500
    expect(c!.totalSpend).toBe(1000);   // 1500 − 500
    expect(c!.visits).toBe(2);          // 3 − 1
    expect(c!.points).toBe(100);        // 130 − 50 earned + 20 redeemed wapas
    const entries = await db.ledger.where('partyId').equals('c1').toArray();
    expect(entries).toHaveLength(2);
    const rev = entries.find((e) => e.id !== 'lg_orig')!;
    expect(rev).toMatchObject({ direction: 'in', amount: 500, ref: 'INV-00001', balanceAfter: 0 });
    expect((await db.sales.get('sa_1'))!.voidReason).toBe('galat bill ban gaya tha');
  });

  it('split payment me sirf credit wala hissa ulta hota hai', async () => {
    await db.customers.add(customer({ credit: 200, totalSpend: 500, visits: 1 }) as any);
    await db.sales.add(sale({
      payMode: 'split', total: 500, customerId: 'c1', customerName: 'Ramesh',
      splits: [{ mode: 'cash', amount: 300 }, { mode: 'credit', amount: 200 }],
    }));
    await voidSale('sa_1');
    expect((await db.customers.get('c1'))!.credit).toBe(0); // 200 − 200, cash wala hissa khata me tha hi nahi
    const entries = await db.ledger.toArray();
    expect(entries).toHaveLength(1);
    expect(entries[0].amount).toBe(200);
  });

  it('cash sale par koi ledger entry nahi banti', async () => {
    await db.customers.add(customer({ totalSpend: 300, visits: 1 }) as any);
    await db.sales.add(sale({ customerId: 'c1', customerName: 'Ramesh' }));
    await voidSale('sa_1');
    expect(await db.ledger.count()).toBe(0);
    expect((await db.customers.get('c1'))!.totalSpend).toBe(0);
  });
});

describe('voidSale — reports se bahar', () => {
  it('salesInRange aur dailySeries void sale ko nahi ginte', async () => {
    const s1 = sale();
    await db.sales.add(s1);
    const now = Date.now();
    expect(salesInRange([s1], now - 1000, now + 1000)).toHaveLength(1);
    await voidSale('sa_1');
    const after = (await db.sales.get('sa_1'))!;
    expect(salesInRange([after], now - 1000, now + 1000)).toHaveLength(0);
    const series = dailySeries([after], 1, now);
    expect(series[0].revenue).toBe(0);
    expect(series[0].orders).toBe(0);
  });
});

describe('voidSale — suraksha (double void / refund takraav)', () => {
  it('dobara void par error — hisaab dobara ulta nahi hota', async () => {
    await db.products.add(product() as any);
    await db.sales.add(sale());
    await voidSale('sa_1');
    await expect(voidSale('sa_1')).rejects.toThrow(/pehle se void/);
    expect((await db.products.get('p1'))!.stock).toBe(10); // sirf ek baar wapas
  });

  it('refunded sale void nahi hoti', async () => {
    await db.sales.add(sale({ status: 'refunded', refundedAmount: 300 }));
    await expect(voidSale('sa_1')).rejects.toThrow(/Refunded sale void nahi/);
    expect((await db.sales.get('sa_1'))!.status).toBe('refunded');
  });

  it('na milne wali sale par saaf error', async () => {
    await expect(voidSale('nope')).rejects.toThrow('Sale not found');
  });
});

describe('voidSale — commission / package / coupon / activity', () => {
  it('is sale ki commission entries hat-ti hain, dusri sale ki rehti hain', async () => {
    await db.workerLedger.add({ id: 'wl1', ts: 1, workerId: 'w1', workerName: 'Rohit', type: 'commission', amount: 30, saleId: 'sa_1' } as any);
    await db.workerLedger.add({ id: 'wl2', ts: 1, workerId: 'w1', workerName: 'Rohit', type: 'commission', amount: 40, saleId: 'sa_2' } as any);
    await db.sales.add(sale());
    await voidSale('sa_1');
    const rows = await db.workerLedger.toArray();
    expect(rows.map((r) => r.id)).toEqual(['wl2']);
  });

  it('sale se bana package account delete, redemption ke usedVisits wapas', async () => {
    await db.packageAccounts.add({ id: 'pk_new', customerId: 'c1', packageProductId: 'pkg', saleId: 'sa_1', totalVisits: 10, usedVisits: 0, ts: 1 } as any);
    await db.packageAccounts.add({ id: 'pk_old', customerId: 'c1', packageProductId: 'pkg2', saleId: 'sa_0', totalVisits: 10, usedVisits: 3, ts: 1 } as any);
    await db.sales.add(sale({
      customerId: 'c1',
      lines: [line({ meta: { packageAccountId: 'pk_old' }, qty: 2 })],
    }));
    await voidSale('sa_1');
    expect(await db.packageAccounts.get('pk_new')).toBeUndefined();
    expect((await db.packageAccounts.get('pk_old'))!.usedVisits).toBe(1); // 3 − 2
  });

  it('coupon ka used count ek ghata hai', async () => {
    await db.coupons.add({ id: 'cp1', code: 'DIWALI', type: 'flat', value: 50, minBill: 0, used: 3, active: true } as any);
    await db.sales.add(sale({ couponCode: 'DIWALI' }));
    await voidSale('sa_1');
    expect((await db.coupons.get('cp1'))!.used).toBe(2);
  });

  it('activity log me void ki entry padti hai', async () => {
    await db.sales.add(sale());
    await voidSale('sa_1');
    const acts = await db.activity.toArray();
    expect(acts.some((a) => a.type === 'void' && a.message.includes('INV-00001'))).toBe(true);
  });
});

describe('receipt par VOID stamp', () => {
  it('void sale ke print HTML me stamp ghusta hai, completed par nahi', () => {
    const html = '<html><body><p>bill</p></body></html>';
    expect(withVoidStamp(html, sale({ status: 'void' }))).toContain('VOID');
    expect(withVoidStamp(html, sale())).not.toContain('VOID');
  });
});
