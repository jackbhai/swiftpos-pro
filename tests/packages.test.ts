import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { packageBalance, usableAccounts, accountsForSale, redemptionsForSale, consumablesForLine } from '../src/lib/packages';
import { finalizeSale } from '../src/lib/sale';
import { db } from '../src/db/db';
import { useCart } from '../src/store/cart';
import { useSettings } from '../src/store/settings';
import type { CartLine, PackageAccount, Product, Sale } from '../src/db/types';

const acc = (over: Partial<PackageAccount> = {}): PackageAccount => ({
  id: 'pk1', customerId: 'c1', customerName: 'Aman', packageProductId: 'pkg', packageName: 'Haircut Pack x10',
  serviceId: 'svc_cut', serviceName: 'Haircut', totalVisits: 10, usedVisits: 3, ts: 1000, ...over,
});

describe('package balances (pure)', () => {
  it('sums remaining visits per customer + service, oldest usable first', () => {
    const all = [acc(), acc({ id: 'pk2', usedVisits: 10 }), acc({ id: 'pk3', serviceId: 'svc_spa', usedVisits: 1, totalVisits: 4, ts: 500 })];
    expect(packageBalance(all, 'c1', 'svc_cut')).toBe(7);
    expect(packageBalance(all, 'c1')).toBe(10);
    expect(packageBalance(all, 'nobody')).toBe(0);
    expect(usableAccounts(all, 'c1').map((a) => a.id)).toEqual(['pk3', 'pk1']);
  });
  it('accountsForSale credits visits × qty for the attached customer only', () => {
    const sale = {
      id: 's1', invoiceNo: 'INV-1', ts: 5, customerId: 'c1', customerName: 'Aman',
      lines: [{ productId: 'pkg', qty: 2 }, { productId: 'svc_cut', qty: 1 }],
    } as unknown as Sale;
    const byId = new Map<string, Product>([
      ['pkg', { id: 'pkg', name: 'Haircut Pack x10', packageVisits: 10, packageServiceId: 'svc_cut' } as Product],
      ['svc_cut', { id: 'svc_cut', name: 'Haircut' } as Product],
    ]);
    const made = accountsForSale(sale, byId);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ totalVisits: 20, usedVisits: 0, serviceId: 'svc_cut', serviceName: 'Haircut' });
    expect(accountsForSale({ ...sale, customerId: undefined } as Sale, byId)).toEqual([]);
  });
  it('redemptionsForSale groups package lines by account', () => {
    const sale = {
      lines: [
        { productId: 'svc_cut', qty: 1, meta: { packageAccountId: 'pk1' } },
        { productId: 'svc_cut', qty: 2, meta: { packageAccountId: 'pk1' } },
        { productId: 'svc_spa', qty: 1, meta: {} },
      ],
    } as unknown as Sale;
    expect(redemptionsForSale(sale)).toEqual([{ accountId: 'pk1', visits: 3 }]);
  });
  it('consumables scale with the service quantity', () => {
    const svc = { id: 'svc_facial', consumables: [{ productId: 'serum', qty: 0.02 }, { productId: 'x', qty: 0 }] } as Product;
    expect(consumablesForLine(svc, 3)).toEqual([{ productId: 'serum', qty: 0.06 }]);
    expect(consumablesForLine(undefined, 1)).toEqual([]);
  });
});

describe('finalizeSale: packages + consumables (fake-indexeddb)', () => {
  const serum: Product = {
    id: 'p_serum', name: 'Serum 100ml', sku: 'SER1', category: 'Skin', unit: 'bottle', cost: 300, price: 500,
    stock: 10, lowStock: 1, gst: 18, active: true, trackStock: true, kind: 'product', createdAt: 0, updatedAt: 0,
  } as Product;
  const facial: Product = {
    id: 'svc_facial', name: 'Facial', sku: 'SVC1', category: 'Skin', unit: 'service', cost: 100, price: 800,
    stock: 0, lowStock: 0, gst: 18, active: true, trackStock: false, kind: 'service', durationMin: 60,
    consumables: [{ productId: 'p_serum', qty: 0.5 }], createdAt: 0, updatedAt: 0,
  } as Product;
  const pack: Product = {
    id: 'pkg_facial', name: 'Facial Pack x5', sku: 'PKG1', category: 'Packages', unit: 'pc', cost: 1500, price: 3000,
    stock: 0, lowStock: 0, gst: 18, active: true, trackStock: false, kind: 'product',
    packageVisits: 5, packageServiceId: 'svc_facial', createdAt: 0, updatedAt: 0,
  } as Product;
  const line = (p: Product, over: Partial<CartLine> = {}): CartLine => ({
    id: 'l_' + p.id + Math.random(), productId: p.id, name: p.name, qty: 1, price: p.price, basePrice: p.price,
    cost: p.cost, gst: p.gst, unit: p.unit, discount: 0, kind: p.kind, ...over,
  } as CartLine);

  beforeEach(async () => {
    for (const t of ['products', 'sales', 'customers', 'stockLogs', 'packageAccounts', 'workerLedger', 'ledger', 'orders', 'coupons', 'activity', 'staff', 'payroll'] as const) {
      await (db as any)[t].clear();
    }
    useSettings.setState({ systemId: 'salon' as any, workerServiceEnabled: false });
    await db.products.bulkAdd([serum, facial, pack]);
    await db.customers.add({ id: 'c1', name: 'Aman', phone: '9810000000', points: 0, credit: 0, totalSpend: 0, visits: 0, createdAt: 0 } as any);
    useCart.setState({ lines: [], customerId: 'c1', customerName: 'Aman', coupon: null, billDiscount: 0, pointsRedeemed: 0, exchange: null });
  });

  it('selling a package credits the customer with visit accounts', async () => {
    useCart.setState({ lines: [line(pack, { qty: 2 })] });
    await finalizeSale({ payMode: 'cash' });
    const accounts = await db.packageAccounts.toArray();
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ customerId: 'c1', serviceId: 'svc_facial', totalVisits: 10, usedVisits: 0 });
  });

  it('a redemption line draws the account down and never below zero balance', async () => {
    await db.packageAccounts.add(acc({ id: 'pk1', serviceId: 'svc_facial', totalVisits: 5, usedVisits: 4 }));
    useCart.setState({ lines: [line(facial, { price: 0, meta: { packageAccountId: 'pk1' } })] });
    await finalizeSale({ payMode: 'cash' });
    const after = await db.packageAccounts.get('pk1');
    expect(after?.usedVisits).toBe(5);
    expect(packageBalance([after!], 'c1', 'svc_facial')).toBe(0);
  });

  it('service consumables deduct stock with an adjust log; the service itself moves none', async () => {
    useCart.setState({ lines: [line(facial, { qty: 2 })] });
    await finalizeSale({ payMode: 'cash' });
    expect((await db.products.get('p_serum'))?.stock).toBe(9); // 2 facials × 0.5 bottle
    const logs = await db.stockLogs.where('productId').equals('p_serum').toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ type: 'adjust', qty: -1 });
  });
});
