import { describe, it, expect } from 'vitest';
import {
  resolveStation, deriveOrderStatus, canLineTransition, canOrderTransition,
  advanceLine, advanceStationLines, setOrderStatus, buildLiveOrder,
  buildCartMirror, parseCartMirror,
} from '../src/lib/live/stations';
import { getLiveConfig, LIVE_CONFIGS } from '../src/lib/live/configs';
import { isCloudConnected, cloudLockReason } from '../src/lib/cloud/status';
import type { LiveOrder, Order } from '../src/db/types';

const lo = (over: Partial<LiveOrder> = {}): LiveOrder => ({
  id: 'lo_1', orderNo: 'ORD-1', ts: 1000, updatedAt: 1000, channel: 'dine-in',
  status: 'new', total: 500,
  lines: [
    { productId: 'a', name: 'Paneer Tikka', qty: 1, station: 'Tandoor', status: 'new' },
    { productId: 'b', name: 'Dal Makhani', qty: 2, station: 'Kitchen', status: 'new' },
  ],
  ...over,
} as LiveOrder);

describe('station routing', () => {
  it('product station wins over category mapping', () => {
    expect(resolveStation({ station: 'Tandoor', category: 'Starters' }, { Starters: 'Kitchen' })).toBe('Tandoor');
  });
  it('category mapping used when product has no station', () => {
    expect(resolveStation({ category: 'Sweets' }, { Sweets: 'Mithai Counter' })).toBe('Mithai Counter');
  });
  it('falls back to default station, then Counter', () => {
    expect(resolveStation({ category: 'X' }, {}, 'Packing')).toBe('Packing');
    expect(resolveStation(undefined)).toBe('Counter');
    expect(resolveStation({ station: '  ', category: '' }, {})).toBe('Counter');
  });
});

describe('order status machine', () => {
  it('derives order status from lines', () => {
    expect(deriveOrderStatus([{ status: 'new' }, { status: 'new' }])).toBe('new');
    expect(deriveOrderStatus([{ status: 'preparing' }, { status: 'new' }])).toBe('preparing');
    expect(deriveOrderStatus([{ status: 'ready' }, { status: 'new' }])).toBe('preparing');
    expect(deriveOrderStatus([{ status: 'ready' }, { status: 'packed' }])).toBe('ready');
    expect(deriveOrderStatus([{ status: 'packed' }, { status: 'packed' }])).toBe('packed');
    expect(deriveOrderStatus([])).toBe('new');
  });
  it('only allows single-step line transitions', () => {
    expect(canLineTransition('new', 'preparing')).toBe(true);
    expect(canLineTransition('new', 'ready')).toBe(false);
    expect(canLineTransition('ready', 'packed')).toBe(true);
    expect(canLineTransition('packed', 'ready')).toBe(false);
  });
  it('order transitions: forward only, cancel anytime before delivery', () => {
    expect(canOrderTransition('new', 'preparing')).toBe(true);
    expect(canOrderTransition('new', 'ready')).toBe(false);
    expect(canOrderTransition('ready', 'cancelled')).toBe(true);
    expect(canOrderTransition('delivered', 'cancelled')).toBe(false);
    expect(canOrderTransition('packed', 'delivered')).toBe(true);
  });
  it('advanceLine moves one line and re-derives the order status', () => {
    const a = advanceLine(lo(), 0, 2000);
    expect(a.lines[0].status).toBe('preparing');
    expect(a.status).toBe('preparing');
    expect(a.updatedAt).toBe(2000);
    const b = advanceLine(a, 0);
    expect(b.lines[0].status).toBe('ready');
    expect(b.status).toBe('preparing'); // dusri line abhi new hai
  });
  it('advanceStationLines bumps only that station', () => {
    const a = advanceStationLines(lo(), 'Kitchen', 3000);
    expect(a.lines[0].status).toBe('new');
    expect(a.lines[1].status).toBe('preparing');
  });
  it('setOrderStatus refuses illegal jumps', () => {
    expect(setOrderStatus(lo(), 'ready').status).toBe('new');
    expect(setOrderStatus(lo(), 'cancelled').status).toBe('cancelled');
  });
});

describe('buildLiveOrder', () => {
  it('routes lines to stations and copies meta/table', () => {
    const order = {
      id: 'o1', orderNo: 'ORD-9', ts: 500, channel: 'dine-in', total: 300,
      lines: [
        { productId: 'a', name: 'Jalebi', qty: 1, unit: 'kg' },
        { productId: 'b', name: 'Ladoo', qty: 2, unit: 'kg' },
      ],
      customerName: 'Ram', meta: { tableNo: 'T4', orderFor: '2026-09-01', slot: '10 AM' },
    } as unknown as Order;
    const byId = new Map([
      ['a', { station: 'Mithai Counter', category: 'Sweets' }],
      ['b', { category: 'Sweets' }],
    ]);
    const out = buildLiveOrder(order, byId, { Sweets: 'Packing' }, 'Counter', { deviceId: 'dev1' });
    expect(out.id).toBe('lo_o1');
    expect(out.status).toBe('new');
    expect(out.lines[0].station).toBe('Mithai Counter'); // product station
    expect(out.lines[1].station).toBe('Packing');        // category mapping
    expect(out.tableLabel).toBe('T4');
    expect(out.meta?.slot).toBe('10 AM');
    expect(out.deviceId).toBe('dev1');
  });
});

describe('live gating', () => {
  it('locked unless provider + enabled + connected', () => {
    expect(isCloudConnected({ provider: 'none', enabled: true, connected: true })).toBe(false);
    expect(isCloudConnected({ provider: 'supabase', enabled: false, connected: true })).toBe(false);
    expect(isCloudConnected({ provider: 'supabase', enabled: true, connected: false })).toBe(false);
    expect(isCloudConnected({ provider: 'supabase', enabled: true, connected: true })).toBe(true);
  });
  it('lock reason names the next step', () => {
    expect(cloudLockReason({ provider: 'none', enabled: false, connected: false })).toContain('koi database nahi');
    expect(cloudLockReason({ provider: 'firebase', enabled: false, connected: false })).toContain('Sync OFF');
    expect(cloudLockReason({ provider: 'firebase', enabled: true, connected: false })).toContain('safal nahi');
  });
});

describe('cart mirror payload', () => {
  const lines = [
    { id: 'l1', productId: 'p1', name: 'Aata 5kg', qty: 1, price: 240, basePrice: 240, cost: 200, gst: 5, unit: 'pkt', discount: 0 },
    { id: 'l2', productId: 'p2', name: 'Cheeni', qty: 2, price: 45, basePrice: 45, cost: 38, gst: 5, unit: 'kg', discount: 5 },
  ] as any[];
  it('builds a light payload without cost data', () => {
    const m = buildCartMirror(lines, 325, 'dev1', 'Meri Dukaan', 10_000);
    expect(m.id).toBe('cart_main');
    expect(m.total).toBe(325);
    expect(m.itemCount).toBe(2);
    expect(m.lines[0]).toEqual({ name: 'Aata 5kg', qty: 1, unit: 'pkt', price: 240, discount: 0 });
    expect(JSON.stringify(m)).not.toContain('200'); // cost leak nahi
  });
  it('parse rejects stale or malformed mirrors', () => {
    const m = buildCartMirror(lines, 325, 'dev1', undefined, 10_000);
    expect(parseCartMirror(m, 20_000)).toBeTruthy();
    expect(parseCartMirror(m, 41_000)).toBeNull();       // 31s purana
    expect(parseCartMirror({ id: 'other', lines: [] }, 10_000)).toBeNull();
    expect(parseCartMirror(null)).toBeNull();
    expect(parseCartMirror({ id: 'cart_main', lines: 'x', updatedAt: 1 })).toBeNull();
  });
});

describe('niche live configs', () => {
  it('every system has stations, a default inside them and board columns (order boards par Naya order samet 4)', () => {
    for (const [id, cfg] of Object.entries(LIVE_CONFIGS)) {
      expect(cfg.stations.length, id).toBeGreaterThan(0);
      expect(cfg.stations, id).toContain(cfg.defaultStation);
      // Khana/packing/board wale order boards par 'new' (Naya order)
      // column bhi hai — guest order board par tab tak chhupa rehta
      // tha jab tak kitchen shuru na kare (Dec 2026 asal fail).
      // Token/job boards (salon/garage/repair) par 3 hi rehte hain.
      if (cfg.kind === 'food' || cfg.kind === 'packing' || cfg.kind === 'board') {
        expect(cfg.boardColumns.length, id).toBe(4);
        expect(cfg.boardColumns[0].status, id).toBe('new');
      } else {
        expect(cfg.boardColumns.length, id).toBe(3);
      }
    }
  });
  it('trade-specific skins are right', () => {
    expect(getLiveConfig('sweets').stations).toContain('Mithai Counter');
    expect(getLiveConfig('sweets').sortBySlot).toBe(true);
    expect(getLiveConfig('pharmacy').boardTitle).toBe('Dawai Taiyaar');
    expect(getLiveConfig('garage').workerTitle).toBe('Mechanic Screen');
    expect(getLiveConfig('rms').stations).toContain('Tandoor');
  });
});
