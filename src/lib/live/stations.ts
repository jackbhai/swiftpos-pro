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

/* ================= ORDER PATTERN — counter ↔ chef (Dec 2026) =================
 * Poora pattern ek hi jagah: counter order ko pakadta hai, payment
 * pakka karta hai, chef ko bhejta hai (KOT); chef checkpoint dabata
 * hai (Banana shuru → Taiyaar); counter serve karta hai; bill POS me
 * banta hai. Payment apni alag dhara hai — chef ko bhejna payment se
 * bandha NAHI (owner ki freedom neeti). Saare function shudh hain —
 * DB/live push UI ki zimmedari hai. */

export type PayState = 'due' | 'claimed' | 'confirmed';

/** Order ki asal payment haalat: darj payState hi pehla sach hai;
 * na ho to asal data se nikalo — guest ne UPI/online chuna ho to
 * 'claimed' (pushti baki), counter-cash par 'due', aur billing se
 * bana order hamesha 'confirmed' (paisa bill ke saath aya). */
export function derivePayState(o: Pick<LiveOrder, 'payState' | 'channel' | 'meta' | 'saleId'>): PayState {
  if (o.payState) return o.payState;
  if (o.saleId) return 'confirmed';
  if (o.channel === 'qr') {
    const pc = o.meta?.payChoice;
    return pc && pc !== 'counter' ? 'claimed' : 'due';
  }
  return 'confirmed';
}

/** Payment ka tareeka — darj ho to wahi, warna guest ki pasand se. */
export function payMethodLabel(o: Pick<LiveOrder, 'payMethod' | 'meta'>): string | undefined {
  if (o.payMethod) return o.payMethod;
  const pc = o.meta?.payChoice;
  if (pc === 'upi') return 'UPI';
  if (pc === 'online') return 'Online';
  if (pc === 'counter') return 'Counter cash';
  return undefined;
}

/** (2) Counter: order chef ko bhejo — KOT banta hai. Sirf naye
 * (status 'new', abhi tak na bheje) order par; dobara bhejna no-op. */
export function sendToKitchen(order: LiveOrder, now = Date.now()): LiveOrder {
  if (order.status !== 'new' || order.kotAt != null) return order;
  return { ...order, kotAt: now, updatedAt: now };
}

/** Guest order ki keematein CLIENT (guest ke phone) se aati hain —
 * bharosa wahan khatm hota hai. Counter ke 'Chef ko bhejo' aur
 * 'Bill banao' par POS har line ki keemat APNE catalog se dobara
 * lagata hai: variant line ke naam ke aakhir me "(Variant)" bandha
 * hota hai, addons naam se male jate hain. Farak mile to order par
 * `meta.repriced` + guest ki bheji kul rakam `meta.guestTotal`
 * darj hota hai — card par saaf dikhega, chhupaya nahi jayega.
 * Catalog me item hi na mile to us line ki keemat nahi chhedte
 * (item hata ho sakta hai; counter ka faisla hai). */
export function repriceQrOrder(
  order: LiveOrder,
  productsById: Map<string, { price: number; variants?: { name: string; price: number }[]; addons?: { name: string; price: number }[] }>,
  now = Date.now(),
): { order: LiveOrder; changed: boolean } {
  if (order.channel !== 'qr') return { order, changed: false };
  let changed = false;
  const lines = order.lines.map((l) => {
    const p = productsById.get(l.productId);
    if (!p || l.price == null) return l;
    const vm = l.name.match(/\(([^()]*)\)\s*$/);
    const variant = vm ? p.variants?.find((v) => v.name === vm[1]) : undefined;
    let unit = variant ? variant.price : p.price;
    for (const aName of l.addons ?? []) {
      const a = p.addons?.find((x) => x.name === aName);
      if (a) unit += a.price;
    }
    unit = +unit.toFixed(2);
    if (unit !== l.price) { changed = true; return { ...l, price: unit }; }
    return l;
  });
  if (!changed) return { order, changed: false };
  const total = +lines.reduce((t, l) => t + (l.price ?? 0) * l.qty, 0).toFixed(2);
  return {
    changed: true,
    order: {
      ...order, lines, total, updatedAt: now,
      meta: { ...(order.meta || {}), repriced: true, guestTotal: order.total },
    },
  };
}

/** Chef screen par order TABHI dikhe jab counter ne bhej diya ho.
 * Billing wale orders paida hi bheje hue hote hain — hamesha dikhte
 * hain; bandish sirf guest (QR) orders par hai. */
export function visibleToKitchen(o: Pick<LiveOrder, 'channel' | 'kotAt'>): boolean {
  return o.channel !== 'qr' || o.kotAt != null;
}

/** Counter: payment pakka karo — kisne, kab, ye order par darj
 * rehta hai. Pehle se pakka ho to no-op. */
export function confirmLivePayment(order: LiveOrder, by?: string, now = Date.now()): LiveOrder {
  if (derivePayState(order) === 'confirmed') return order;
  return { ...order, payState: 'confirmed', payConfirmedAt: now, payConfirmedBy: by || undefined, updatedAt: now };
}

/** Counter: order mana karo — wajah guest ko uske page par dikhti
 * hai, isliye wajah lazmi hai (khaali ho to aam wajah). Delivered
 * order mana nahi ho sakta. */
export function rejectLiveOrder(order: LiveOrder, reason: string, now = Date.now()): LiveOrder {
  if (order.status === 'delivered' || order.status === 'cancelled') return order;
  return { ...order, status: 'cancelled', rejectReason: reason.trim() || 'Counter ne mana kiya', updatedAt: now };
}

/** Ek station par order ki checkpoint haalat: 'start' = sab lines
 * nayi hain (Banana shuru baki) · 'finish' = kuch ban raha/taiyaar
 * hona baki (Taiyaar karna baki) · 'done' = is station ka kaam pura
 * (ya is station ki koi line hi nahi). */
export function stationPhase(lines: Pick<LiveOrderLine, 'station' | 'status'>[], station: string): 'start' | 'finish' | 'done' {
  const mine = lines.filter((l) => l.station === station && l.status !== 'served');
  if (!mine.length) return 'done';
  if (mine.every((l) => l.status === 'new')) return 'start';
  if (mine.every((l) => l.status === 'ready' || l.status === 'packed')) return 'done';
  return 'finish';
}

/** (3–4) Chef ka bada checkpoint button: ek tap me is station ki
 * saari lines agle checkpoint tak — pehle tap par sab 'preparing'
 * (Banana shuru), dusre par sab 'ready' (Taiyaar hai). Line-flow ke
 * niyam (ek-ek kadam) andar hi sambhale jate hain. */
export function advanceStationCheckpoint(order: LiveOrder, station: string, now = Date.now()): LiveOrder {
  const phase = stationPhase(order.lines, station);
  if (phase === 'done') return order;
  const target: LiveOrderLine['status'] = phase === 'start' ? 'preparing' : 'ready';
  const lines = order.lines.map((l) => {
    if (l.station !== station) return l;
    let s = l.status;
    // target tak kadam-dar-kadam (new → preparing → ready), served/packed ko chhuye bina
    while (s !== target && s !== 'packed' && s !== 'served') {
      const nxt = nextLineStatus(s);
      if (!nxt || nxt === 'packed' || nxt === 'served') break;
      s = nxt;
    }
    return s === l.status ? l : { ...l, status: s };
  });
  if (lines.every((l, i) => l === order.lines[i])) return order;
  return { ...order, lines, status: deriveOrderStatus(lines), updatedAt: now };
}

/** (5) Counter/waiter: serve ho gaya — taiyaar lines asal flow se
 * (ready → packed → served) aage badhti hain aur servedAt lagta
 * hai (stage 4). Order taiyaar hi na ho to no-op — jo bana hi nahi
 * wo serve nahi hota. */
export function serveLiveOrder(order: LiveOrder, now = Date.now()): LiveOrder {
  if (order.servedAt) return order;
  const derived = deriveOrderStatus(order.lines);
  if (derived !== 'ready' && derived !== 'packed') return order;
  const lines = order.lines.map((l) => {
    let s = l.status;
    while (s === 'ready' || s === 'packed') {
      const nxt = nextLineStatus(s);
      if (!nxt) break;
      s = nxt;
    }
    return s === l.status ? l : { ...l, status: s };
  });
  return { ...order, lines, status: deriveOrderStatus(lines), servedAt: now, updatedAt: now };
}


/** Local Order record + uski lines se LiveOrder banao. Products ki
 * station jaankari yahi judti hai. */
export function buildLiveOrder(
  order: Pick<Order, 'id' | 'orderNo' | 'ts' | 'channel' | 'lines' | 'total' | 'customerName' | 'phone' | 'saleId' | 'meta'>,
  productById: Map<string, Pick<Product, 'station' | 'category' | 'foodType'>>,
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
    foodType: productById.get(l.productId)?.foodType,
    price: +(l.price + (l.addons ?? []).reduce((t, a) => t + (a.price || 0), 0)).toFixed(2),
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
    // Billing wala order paida hi KOT ke saath hota hai (bill kata =
    // kitchen ko kaam mil gaya) aur uska paisa bill ke saath pakka —
    // isliye kotAt/payState yahi bhare jate hain.
    kotAt: order.ts,
    payState: 'confirmed',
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
