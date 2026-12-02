/** Live order routing + status machine — pure functions, fully tested.
 * Billing par kata bill kis station jayega aur uski haalat kaise
 * aage badhegi, iska ek hi sach yahi hai. */
import type { CartLine, LiveOrder, LiveOrderLine, Order, Product } from '@/db/types';

export const LINE_FLOW: LiveOrderLine['status'][] = ['new', 'preparing', 'ready', 'packed'];
export const ORDER_FLOW: LiveOrder['status'][] = ['new', 'preparing', 'ready', 'packed', 'delivered'];

export const DEFAULT_STATION = 'Counter';

/** Station resolution: product par likha station > category mapping >
 * default station. Hamesha koi na koi station milta hai. */
export function resolveStation(
  product: Pick<Product, 'station' | 'category'> | undefined,
  categoryMap: Record<string, string> = {},
  fallback: string = DEFAULT_STATION,
): string {
  const own = product?.station?.trim();
  if (own) return own;
  const byCat = product?.category ? categoryMap[product.category]?.trim() : '';
  if (byCat) return byCat;
  return fallback || DEFAULT_STATION;
}

export function canLineTransition(from: LiveOrderLine['status'], to: LiveOrderLine['status']): boolean {
  if (from === to) return true;
  // 'served' flow ke bahar ki aakhri haalat hai — sirf packed ke baad.
  if (to === 'served') return from === 'packed';
  if (from === 'served' || from === 'packed') return false;
  return LINE_FLOW.indexOf(to) === LINE_FLOW.indexOf(from) + 1;
}

export function nextLineStatus(s: LiveOrderLine['status']): LiveOrderLine['status'] | null {
  if (s === 'packed') return 'served';
  if (s === 'served') return null;
  const i = LINE_FLOW.indexOf(s);
  return i >= 0 && i < LINE_FLOW.length - 1 ? LINE_FLOW[i + 1] : null;
}

/** Poore order ki haalat uski lines se banti hai — koi line baaki ho
 * to order "taiyaar" nahi ho sakta. Cancelled/delivered haath se lagta hai.
 * 'served' ko har jagah 'packed' ke barabar gina jata hai. */
export function deriveOrderStatus(lines: Pick<LiveOrderLine, 'status'>[]): LiveOrder['status'] {
  if (!lines.length) return 'new';
  const done = (s: LiveOrderLine['status']) => s === 'packed' || s === 'served';
  if (lines.every((l) => done(l.status))) return 'packed';
  if (lines.every((l) => l.status === 'ready' || done(l.status))) return 'ready';
  if (lines.some((l) => l.status !== 'new')) return 'preparing';
  return 'new';
}

export function canOrderTransition(from: LiveOrder['status'], to: LiveOrder['status']): boolean {
  if (from === to) return true;
  if (to === 'cancelled') return from !== 'delivered' && from !== 'cancelled';
  if (from === 'cancelled' || from === 'delivered') return false;
  return ORDER_FLOW.indexOf(to) === ORDER_FLOW.indexOf(from) + 1;
}

/** Ek line ka status aage badhao — order ka status khud ban jayega. */
export function advanceLine(order: LiveOrder, lineIdx: number, now = Date.now()): LiveOrder {
  const lines = order.lines.map((l, i) => {
    if (i !== lineIdx) return l;
    const nxt = nextLineStatus(l.status);
    return nxt ? { ...l, status: nxt } : l;
  });
  return { ...order, lines, status: deriveOrderStatus(lines), updatedAt: now };
}

/** Ek station ki saari pending lines ko ek saath aage badhana
 * (kitchen "sab taiyaar" bump). */
export function advanceStationLines(order: LiveOrder, station: string, now = Date.now()): LiveOrder {
  let changed = false;
  const lines = order.lines.map((l) => {
    if (l.station !== station) return l;
    const nxt = nextLineStatus(l.status);
    if (!nxt) return l;
    changed = true;
    return { ...l, status: nxt };
  });
  if (!changed) return order;
  return { ...order, lines, status: deriveOrderStatus(lines), updatedAt: now };
}

export function setOrderStatus(order: LiveOrder, to: LiveOrder['status'], now = Date.now()): LiveOrder {
  if (!canOrderTransition(order.status, to)) return order;
  return { ...order, status: to, updatedAt: now };
}

/** Local Order record + uski lines se LiveOrder banao. Products ki
 * station jaankari yahi judti hai. */
export function buildLiveOrder(
  order: Pick<Order, 'id' | 'orderNo' | 'ts' | 'channel' | 'lines' | 'total' | 'customerName' | 'phone' | 'saleId' | 'meta'>,
  productById: Map<string, Pick<Product, 'station' | 'category'>>,
  categoryMap: Record<string, string> = {},
  fallbackStation: string = DEFAULT_STATION,
  device?: { deviceId?: string; deviceName?: string },
): LiveOrder {
  const lines: LiveOrderLine[] = (order.lines as CartLine[]).map((l) => ({
    productId: l.productId,
    name: l.name,
    qty: l.qty,
    unit: l.unit,
    note: l.note,
    station: resolveStation(productById.get(l.productId), categoryMap, fallbackStation),
    status: 'new',
    workerName: l.workerName,
    course: l.course,
    addons: l.addons?.map((a) => a.name),
  }));
  const tableLabel = order.meta?.tableNo || order.meta?.tableId || undefined;
  return {
    id: 'lo_' + order.id,
    orderNo: order.orderNo,
    ts: order.ts,
    updatedAt: Date.now(),
    channel: order.channel,
    status: 'new',
    lines,
    total: order.total,
    customerName: order.customerName,
    phone: order.phone,
    tableLabel: tableLabel ? String(tableLabel) : undefined,
    meta: order.meta,
    saleId: order.saleId,
    deviceId: device?.deviceId,
    deviceName: device?.deviceName,
  };
}

/* ------------------------------------------------------- cart mirror (CFD) */
/** Customer display ke liye cart ki halki copy — DB par ek hi row
 * (id: cart_main) baar-baar update hoti hai. */
export interface CartMirror {
  id: 'cart_main';
  updatedAt: number;
  deviceId?: string;
  shopName?: string;
  lines: { name: string; qty: number; unit: string; price: number; discount?: number }[];
  total: number;
  itemCount: number;
  /** Jama wale graahak ka asal customer-payable (lib/payDue se gin
   *  kar bhejne wala hi bhar sakta hai) + kitna khata se adjust hoga.
   *  Na ho to display kul total hi dikhayega (purana bartav). */
  payable?: number;
  balanceAdjust?: number;
}

export function buildCartMirror(
  lines: CartLine[], total: number, deviceId?: string, shopName?: string, now = Date.now(),
  due?: { payable: number; balanceAdjust: number },
): CartMirror {
  return {
    id: 'cart_main',
    updatedAt: now,
    deviceId, shopName,
    lines: lines.map((l) => ({ name: l.name, qty: l.qty, unit: l.unit, price: l.price, discount: l.discount })),
    total,
    itemCount: lines.length,
    ...(due && due.balanceAdjust > 0 ? { payable: due.payable, balanceAdjust: due.balanceAdjust } : {}),
  };
}

/** Mirror tabhi use karo jab wo taza ho (billing device band ho jaye
 * to purana cart TV par chipka na rahe). */
export function parseCartMirror(raw: any, now = Date.now(), maxAgeMs = 30_000): CartMirror | null {
  if (!raw || raw.id !== 'cart_main' || !Array.isArray(raw.lines)) return null;
  if (typeof raw.updatedAt !== 'number' || now - raw.updatedAt > maxAgeMs) return null;
  return raw as CartMirror;
}
