import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartLine, Coupon, Product } from '@/db/types';
import { uid } from '@/db/db';
import { itemKind } from '@/lib/itemKind';
import { stockTracked } from '@/lib/freedom';

/** cart.add ka nateeja: 'added' pura add hua · 'capped' stock ki wajah
 * se utna hi add hua jitna shelf par tha · 'out' Out of Stock, kuch
 * add nahi hua. Services / untracked items hamesha 'added'. */
export type CartAddResult = 'added' | 'capped' | 'out';

interface CartStore {
  lines: CartLine[];
  customerId?: string;
  customerName?: string;
  billDiscount: number;
  billDiscountType: 'flat' | 'percent';
  coupon: Coupon | null;
  pointsRedeemed: number;
  /** Exchange / buyback against this bill (old phone, old item, or a
   * returns-desk exchange credit). Deducted from the payable total. */
  exchange: { description: string; value: number } | null;
  note: string;
  channel: 'counter' | 'delivery' | 'takeaway' | 'online';
  tableId?: string;
  /** RMS: table ka naam snapshot (reports/bill ke liye) aur waiter. */
  tableName?: string;
  waiterName?: string;
  deliveryAddr?: string;
  riderName?: string;
  serviceChargePct: number;
  deliveryCharge: number;
  packagingCharge: number;
  tip: number;
  add: (p: Product, qty?: number, variant?: string, meta?: Record<string, string>) => CartAddResult;
  setQty: (lineId: string, qty: number) => void;
  inc: (lineId: string, d: number) => void;
  setPrice: (lineId: string, price: number) => void;
  setLineDiscount: (lineId: string, amt: number) => void;
  setLineNote: (lineId: string, note: string) => void;
  setLineMeta: (lineId: string, key: string, value: string) => void;
  setLineWorker: (lineId: string, workerId?: string, workerName?: string) => void;
  setLineAddons: (lineId: string, addons: { name: string; price: number }[]) => void;
  setLineCourse: (lineId: string, course?: CartLine['course']) => void;
  /** Swap the product behind a cart line (pharmacy same-salt substitute):
   * qty, discount and worker survive; price/cost/gst/name and the
   * batch/expiry meta come from the new product. */
  swapLineProduct: (lineId: string, p: Product, meta?: Record<string, string>) => void;
  setExchange: (x: { description: string; value: number } | null) => void;
  remove: (lineId: string) => void;
  clear: () => void;
  setCustomer: (id?: string, name?: string) => void;
  setBillDiscount: (v: number, t?: 'flat' | 'percent') => void;
  setCoupon: (c: Coupon | null) => void;
  setPoints: (n: number) => void;
  setNote: (s: string) => void;
  setChannel: (c: CartStore['channel']) => void;
  setTable: (id?: string, name?: string) => void;
  setWaiter: (name?: string) => void;
  setDeliveryMeta: (p: Partial<{ deliveryAddr: string; riderName: string }>) => void;
  setCharges: (p: Partial<{ serviceChargePct: number; deliveryCharge: number; packagingCharge: number; tip: number }>) => void;
  /** Zero every mode-specific charge and clear bill metadata anchors (table/channel).
   * Called whenever the business system / shop type changes so a charge that
   * belongs to the previous mode (e.g. a restaurant service charge) can never
   * leak into the new mode's totals. Cart lines and customer are kept. */
  resetModeCharges: () => void;
  load: (lines: CartLine[], customerId?: string, customerName?: string) => void;
}

export const useCart = create<CartStore>()(
  persist(
    (set, get) => ({
      lines: [], billDiscount: 0, billDiscountType: 'flat', coupon: null,
      pointsRedeemed: 0, exchange: null, note: '', channel: 'counter',
      serviceChargePct: 0, deliveryCharge: 0, packagingCharge: 0, tip: 0,
      add: (p, qty = 1, variant, meta) => {
        let result: CartAddResult = 'added';
        set((s) => {
          // RMS — aaj ke liye band (sold out) item bill me nahi judta.
          if ((p as Product).soldOut) { result = 'out'; return s; }
          const tracked = stockTracked(p);
          const v = variant ? p.variants?.find((x) => x.name === variant) : undefined;
          // Variant ka apna stock hota hai (VariantPicker bhi wahi dikhata hai).
          const cap = variant ? (v?.stock ?? p.stock) : p.stock;
          let addQty = qty;
          if (tracked) {
            const inCart = s.lines
              .filter((l) => l.productId === p.id && l.variant === variant)
              .reduce((a, l) => a + l.qty, 0);
            const avail = +(cap - inCart).toFixed(3);
            if (avail <= 0) { result = 'out'; return s; }
            if (addQty > avail) { addQty = avail; result = 'capped'; }
          }
          const snap = tracked ? { trackStock: true, stockCap: cap } : {};
          const hasCustomMeta = !!(meta && Object.keys(meta).length);
          const found = hasCustomMeta
            ? undefined
            : s.lines.find((l) => l.productId === p.id && l.variant === variant && !l.addons?.length && !l.note && (!l.meta || !Object.keys(l.meta).length));
          if (found) return { lines: s.lines.map((l) => (l === found ? { ...l, qty: +(l.qty + addQty).toFixed(3), ...snap } : l)) };
          const line: CartLine = {
            id: uid('l_'), productId: p.id, name: p.name + (variant ? ` (${variant})` : ''),
            qty: addQty, price: v?.price ?? p.price, basePrice: v?.price ?? p.price, cost: p.cost,
            gst: p.gst, unit: p.unit, discount: 0, variant,
            kind: itemKind(p), durationMin: p.durationMin, ...snap,
            ...(meta && Object.keys(meta).length ? { meta } : {}),
          };
          return { lines: [...s.lines, line] };
        });
        return result;
      },
      setQty: (id, qty) => set((s) => {
        if (!Number.isFinite(qty)) return s;
        if (qty <= 0) return { lines: s.lines.filter((l) => l.id !== id) };
        return {
          lines: s.lines.map((l) => {
            if (l.id !== id) return l;
            let q = +qty.toFixed(3);
            // Stock cap: is product+variant ki baaki lines ke saath milakar
            // kul qty stockCap se upar kabhi nahi.
            if (l.trackStock && l.stockCap != null) {
              const others = s.lines
                .filter((x) => x.id !== id && x.productId === l.productId && x.variant === l.variant)
                .reduce((a, x) => a + x.qty, 0);
              const capLeft = Math.max(0, +(l.stockCap - others).toFixed(3));
              if (q > capLeft) q = capLeft;
            }
            return { ...l, qty: q };
          }).filter((l) => l.qty > 0),
        };
      }),
      inc: (id, d) => { const l = get().lines.find((x) => x.id === id); if (l && Number.isFinite(d)) get().setQty(id, l.qty + d); },
      setPrice: (id, price) => set((s) => Number.isFinite(price) && price >= 0 ? ({ lines: s.lines.map((l) => (l.id === id ? { ...l, price } : l)) }) : s),
      setLineDiscount: (id, amt) => set((s) => Number.isFinite(amt) && amt >= 0 ? ({ lines: s.lines.map((l) => (l.id === id ? { ...l, discount: amt } : l)) }) : s),
      setLineNote: (id, note) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, note } : l)) })),
      setLineMeta: (id, key, value) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, meta: { ...(l.meta ?? {}), [key]: value } } : l)) })),
      setLineWorker: (id, workerId, workerName) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, workerId, workerName } : l)) })),
      setLineAddons: (id, addons) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, addons: addons.length ? addons : undefined } : l)) })),
      setLineCourse: (id, course) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, course } : l)) })),
      swapLineProduct: (id, p, meta) => set((s) => ({
        lines: s.lines.map((l) => {
          if (l.id !== id) return l;
          const tracked = stockTracked(p);
          // Substitute bhi stock ke andar hi rahega: naya product khatam
          // ho to swap nahi; qty uske stock se zyada ho to utni hi.
          if (tracked && p.stock <= 0) return l;
          const qty = tracked && l.qty > p.stock ? p.stock : l.qty;
          return {
            ...l, productId: p.id, name: p.name, price: p.price, basePrice: p.price,
            cost: p.cost, gst: p.gst, unit: p.unit, kind: itemKind(p), durationMin: p.durationMin,
            qty, trackStock: tracked ? true : undefined, stockCap: tracked ? p.stock : undefined,
            ...(meta ? { meta } : {}),
          };
        }),
      })),
      setExchange: (exchange) => set({ exchange }),
      remove: (id) => set((s) => ({ lines: s.lines.filter((l) => l.id !== id) })),
      clear: () => set({ lines: [], billDiscount: 0, coupon: null, pointsRedeemed: 0, exchange: null, note: '', customerId: undefined, customerName: undefined, tableId: undefined, tableName: undefined, waiterName: undefined, deliveryAddr: undefined, riderName: undefined, serviceChargePct: 0, deliveryCharge: 0, packagingCharge: 0, tip: 0 }),
      setCustomer: (customerId, customerName) => set({ customerId, customerName }),
      setBillDiscount: (billDiscount, billDiscountType) => set((s) => Number.isFinite(billDiscount) && billDiscount >= 0 ? ({ billDiscount, ...(billDiscountType ? { billDiscountType } : {}) }) : s),
      setCoupon: (coupon) => set({ coupon }),
      setPoints: (pointsRedeemed) => set((s) => Number.isFinite(pointsRedeemed) && pointsRedeemed >= 0 ? ({ pointsRedeemed }) : s),
      setNote: (note) => set({ note }),
      setChannel: (channel) => set({ channel }),
      setTable: (tableId, tableName) => set({ tableId, tableName }),
      setWaiter: (waiterName) => set({ waiterName }),
      setDeliveryMeta: (p) => set(p),
      setCharges: (p) => set((s) => ({
        serviceChargePct: p.serviceChargePct != null && Number.isFinite(p.serviceChargePct) ? Math.max(0, p.serviceChargePct) : s.serviceChargePct,
        deliveryCharge: p.deliveryCharge != null && Number.isFinite(p.deliveryCharge) ? Math.max(0, p.deliveryCharge) : s.deliveryCharge,
        packagingCharge: p.packagingCharge != null && Number.isFinite(p.packagingCharge) ? Math.max(0, p.packagingCharge) : s.packagingCharge,
        tip: p.tip != null && Number.isFinite(p.tip) ? Math.max(0, p.tip) : s.tip,
      })),
      resetModeCharges: () => set({ serviceChargePct: 0, deliveryCharge: 0, packagingCharge: 0, tip: 0, tableId: undefined, tableName: undefined, waiterName: undefined, deliveryAddr: undefined, riderName: undefined, channel: 'counter' }),
      load: (lines, customerId, customerName) => set({
        lines, customerId, customerName,
        billDiscount: 0, coupon: null, pointsRedeemed: 0, exchange: null,
        serviceChargePct: 0, deliveryCharge: 0, packagingCharge: 0, tip: 0,
        tableId: undefined, tableName: undefined, waiterName: undefined,
        deliveryAddr: undefined, riderName: undefined, channel: 'counter',
      }),
    }),
    { name: 'swiftpos-cart' },
  ),
);
