import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { SYSTEMS, getSystem, screenAllowed } from '../src/lib/systems';
import { NAV, visibleNav, routeAllowed, ALWAYS_ALLOWED } from '../src/components/layout/nav';
import { itemKind, isServiceItem, systemHasServices, SERVICE_SYSTEMS } from '../src/lib/itemKind';
import { modeCatalogItems, loadModeCatalog } from '../src/lib/modeCatalog';
import { finalizeSale, lineMovesStock } from '../src/lib/sale';
import { seedIfEmpty } from '../src/db/seed';
import { db } from '../src/db/db';
import { useCart } from '../src/store/cart';
import type { CartLine, Product } from '../src/db/types';

const CORE_ROUTES = ['/', '/pos', '/inventory', '/sales', '/returns', '/customers', '/ledger',
  '/reports', '/tax', '/dayclose', '/expenses', '/settings', '/activity', '/help', '/features', '/cloud', '/cleanup'];

describe('per-system screen matrix', () => {
  it('salon has no kitchen: /tables, /menu, /recipes are out', () => {
    const salon = getSystem('salon');
    for (const p of ['/tables', '/menu', '/recipes']) expect(screenAllowed(salon, p)).toBe(false);
    for (const p of ['/appointments', '/service', '/subscriptions', '/purchases']) expect(screenAllowed(salon, p)).toBe(true);
    expect(screenAllowed(salon, '/autopo')).toBe(false);
    expect(screenAllowed(salon, '/vendors')).toBe(false);
  });

  it('rms and cafe keep the full kitchen pack', () => {
    for (const id of ['rms', 'cafe']) {
      const sys = getSystem(id);
      for (const p of ['/tables', '/orders', '/menu', '/recipes']) expect(screenAllowed(sys, p)).toBe(true);
    }
  });

  it('bakery and sweets get production (orders/menu/recipes) but no dining floor', () => {
    for (const id of ['bakery', 'sweets']) {
      const sys = getSystem(id);
      for (const p of ['/orders', '/menu', '/recipes']) expect(screenAllowed(sys, p)).toBe(true);
      expect(screenAllowed(sys, '/tables')).toBe(false);
    }
  });

  it('kirana has no restaurant floor or menu, but keeps its supply chain', () => {
    const kirana = getSystem('kirana');
    expect(screenAllowed(kirana, '/tables')).toBe(false);
    expect(screenAllowed(kirana, '/menu')).toBe(false);
    expect(screenAllowed(kirana, '/recipes')).toBe(false);
    for (const p of ['/vendors', '/purchases', '/autopo', '/labels', '/writeoff', '/stocktake', '/branches', '/subscriptions'])
      expect(screenAllowed(kirana, p)).toBe(true);
  });

  it('garage runs on job cards, not kitchen', () => {
    const garage = getSystem('garage');
    for (const p of ['/service', '/appointments', '/quotes']) expect(screenAllowed(garage, p)).toBe(true);
    for (const p of ['/tables', '/menu', '/recipes', '/orders']) expect(screenAllowed(garage, p)).toBe(false);
  });

  it('subscriptions live only in pharmacy, kirana and salon', () => {
    for (const sys of SYSTEMS) {
      expect(screenAllowed(sys, '/subscriptions')).toBe(['pharmacy', 'kirana', 'salon'].includes(sys.id));
    }
  });

  it('branches live only in kirana, retail and pharmacy', () => {
    for (const sys of SYSTEMS) {
      expect(screenAllowed(sys, '/branches')).toBe(['kirana', 'retail', 'pharmacy'].includes(sys.id));
    }
  });

  it('appointments live only in salon, garage and electronics', () => {
    for (const sys of SYSTEMS) {
      expect(screenAllowed(sys, '/appointments')).toBe(['salon', 'garage', 'electronics'].includes(sys.id));
    }
  });

  it('every system keeps the full CORE and its home tiles stay inside its screens', () => {
    for (const sys of SYSTEMS) {
      for (const p of CORE_ROUTES) expect(screenAllowed(sys, p)).toBe(true);
      for (const h of sys.home) expect(screenAllowed(sys, h)).toBe(true);
    }
  });

  it('every nav route is reachable in at least one system (or always allowed)', () => {
    for (const n of NAV) {
      const somewhere = SYSTEMS.some((s) => s.screens.includes(n.path)) || ALWAYS_ALLOWED.includes(n.path);
      expect(somewhere, `${n.path} unreachable everywhere`).toBe(true);
    }
  });
});

describe('nav whitelist is enforced at the router, not just the menu', () => {
  it('visibleNav hides Tables in salon and shows it in rms', () => {
    expect(visibleNav(getSystem('salon').screens, false).some((n) => n.path === '/tables')).toBe(false);
    expect(visibleNav(getSystem('rms').screens, false).some((n) => n.path === '/tables')).toBe(true);
  });

  it('routeAllowed blocks direct URLs to pruned modules', () => {
    expect(routeAllowed('/tables', getSystem('salon').screens, false)).toBe(false);
    expect(routeAllowed('/menu', getSystem('kirana').screens, false)).toBe(false);
    expect(routeAllowed('/tables', getSystem('rms').screens, false)).toBe(true);
    expect(routeAllowed('/pos', getSystem('salon').screens, false)).toBe(true);
    expect(routeAllowed('/settings', getSystem('salon').screens, false)).toBe(true);
    expect(routeAllowed('/tables', getSystem('salon').screens, true)).toBe(true); // show-all override
  });
});

describe('dual catalogue: item kind', () => {
  it('resolves legacy rows: no kind means product, type/unit service means service', () => {
    expect(itemKind({ unit: 'pc' } as Product)).toBe('product');
    expect(itemKind({ unit: 'service' } as Product)).toBe('service');
    expect(itemKind({ unit: 'pc', type: 'service' } as any)).toBe('service');
    expect(itemKind({ unit: 'service', kind: 'product' } as Product)).toBe('product'); // explicit kind wins
    expect(isServiceItem({ unit: 'pc', kind: 'service' } as Product)).toBe(true);
  });

  it('only salon, garage, electronics and bakery sell services', () => {
    expect(SERVICE_SYSTEMS).toEqual(['salon', 'garage', 'electronics', 'bakery']);
    for (const id of ['kirana', 'pharmacy', 'retail', 'hardware', 'sweets', 'rms', 'cafe'])
      expect(systemHasServices(id)).toBe(false);
  });

  it('salon and garage catalogues mix kinded services (with duration) and products', () => {
    for (const id of ['salon', 'garage', 'electronics', 'bakery'] as const) {
      const items = modeCatalogItems(id);
      const svcs = items.filter((i) => (i.kind ?? (i.unit === 'service' ? 'service' : 'product')) === 'service');
      const prods = items.filter((i) => (i.kind ?? (i.unit === 'service' ? 'service' : 'product')) !== 'service');
      expect(svcs.length, `${id} services`).toBeGreaterThan(0);
      expect(prods.length, `${id} products`).toBeGreaterThan(0);
    }
    const salonSvcs = modeCatalogItems('salon').filter((i) => i.kind === 'service');
    expect(salonSvcs.every((i) => (i.durationMin ?? 0) > 0)).toBe(true);
    expect(salonSvcs.some((i) => (i.commissionPct ?? 0) > 0)).toBe(true);
    // salon sells shampoo etc. as real stock products
    expect(modeCatalogItems('salon').some((i) => i.kind !== 'service' && /shampoo/i.test(i.name))).toBe(true);
  });

  it('product-only catalogues contain no services', () => {
    for (const id of ['kirana', 'pharmacy', 'retail', 'hardware', 'sweets', 'rms', 'cafe'] as const) {
      const items = modeCatalogItems(id);
      expect(items.every((i) => i.kind !== 'service' && i.unit !== 'service'), id).toBe(true);
    }
  });

  it('lineMovesStock: services never move stock, products do', () => {
    expect(lineMovesStock({ kind: 'service', unit: 'service', trackStock: true })).toBe(false);
    expect(lineMovesStock({ kind: 'service', unit: 'service', trackStock: false })).toBe(false);
    expect(lineMovesStock({ kind: 'product', unit: 'pc', trackStock: true })).toBe(true);
    expect(lineMovesStock({ kind: 'product', unit: 'pc', trackStock: false })).toBe(false);
    expect(lineMovesStock({ unit: 'service', trackStock: true } as any)).toBe(false); // legacy service row
  });
});

describe('dual catalogue: database behaviour (fake-indexeddb)', () => {
  beforeEach(async () => {
    await db.products.clear(); await db.sales.clear(); await db.stockLogs.clear();
    await db.customers.clear(); await db.ledger.clear(); await db.orders.clear();
    await db.coupons.clear(); await db.activity.clear();
    useCart.setState({ lines: [], customerId: undefined, customerName: undefined, coupon: null, billDiscount: 0, pointsRedeemed: 0 });
  });

  const mkProduct = (over: Partial<Product>): Product => ({
    id: 'p_' + Math.random().toString(36).slice(2, 8), name: 'Item', sku: 'SKU1', category: 'C',
    unit: 'pc', cost: 50, price: 100, stock: 10, lowStock: 2, gst: 18, active: true,
    trackStock: true, kind: 'product', createdAt: 0, updatedAt: 0, ...over,
  } as Product);
  const mkLine = (p: Product, qty: number): CartLine => ({
    id: 'l_' + Math.random().toString(36).slice(2, 8), productId: p.id, name: p.name, qty,
    price: p.price, basePrice: p.price, cost: p.cost, gst: p.gst, unit: p.unit, discount: 0,
    kind: p.kind, durationMin: p.durationMin,
  });

  it('finalizeSale decrements product stock but never service stock', async () => {
    const shampoo = mkProduct({ name: 'Shampoo', stock: 10 });
    const haircut = mkProduct({ name: 'Haircut', kind: 'service', unit: 'service', trackStock: false, stock: 0, durationMin: 30 });
    // A service whose trackStock was accidentally left ON must still not move.
    const massage = mkProduct({ name: 'Massage', kind: 'service', unit: 'service', trackStock: true, stock: 7, durationMin: 60 });
    await db.products.bulkAdd([shampoo, haircut, massage]);

    useCart.setState({ lines: [mkLine(shampoo, 2), mkLine(haircut, 1), mkLine(massage, 1)] });
    const sale = await finalizeSale({ payMode: 'cash' });
    expect(sale.lines).toHaveLength(3);

    expect((await db.products.get(shampoo.id))?.stock).toBe(8);
    expect((await db.products.get(haircut.id))?.stock).toBe(0);
    expect((await db.products.get(massage.id))?.stock).toBe(7);
    const logs = await db.stockLogs.toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0].productId).toBe(shampoo.id);
  });

  it('seeded demo products all default to kind product', async () => {
    await seedIfEmpty(true);
    const all = await db.products.toArray();
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((p) => p.kind === 'product')).toBe(true);
  });

  it('loadModeCatalog writes kinded rows: services stock-free, products stocked', async () => {
    await loadModeCatalog('salon');
    const rows = (await db.products.toArray()).filter((p) => p.tags?.includes('sys:salon'));
    const svcs = rows.filter((p) => p.kind === 'service');
    const prods = rows.filter((p) => p.kind === 'product');
    expect(svcs.length).toBeGreaterThan(0);
    expect(prods.length).toBeGreaterThan(0);
    expect(svcs.every((p) => p.trackStock === false)).toBe(true);
    expect(prods.every((p) => p.trackStock === true && p.stock > 0)).toBe(true);
  });
});
