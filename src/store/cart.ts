import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartLine, Coupon, Product } from '@/db/types';
import { uid } from '@/db/db';
import { itemKind } from '@/lib/itemKind';

interface CartStore {
  lines: CartLine[];
  customerId?: string;
  customerName?: string;
  billDiscount: number;
  billDiscountType: 'flat' | 'percent';
  coupon: Coupon | null;
  pointsRedeemed: number;
  /** Exchange / buyback against this bill (old phone, old item, or a
   *  returns-desk exchange credit). Deducted from the payable total. */
  exchange: { description: string; value: number } | null;
  note: string;
  channel: 'counter' | 'delivery' | 'takeaway' | 'online';
  tableId?: string;
  serviceChargePct: number;
  deliveryCharge: number;
  packagingCharge: number;
  tip: number;
  add: (p: Product, qty?: number, variant?: string, meta?: Record<string, string>) => void;
  setQty: (lineId: string, qty: number) => void;
  inc: (lineId: string, d: number) => void;
  setPrice: (lineId: string, price: number) => void;
  setLineDiscount: (lineId: string, amt: number) => void;
  setLineNote: (lineId: string, note: string) => void;
  setLineMeta: (lineId: string, key: string, value: string) => void;
  setLineWorker: (lineId: string, workerId?: string, workerName?: string) => void;
  /** Swap the product behind a cart line (pharmacy same-salt substitute):
   *  qty, discount and worker survive; price/cost/gst/name and the
   *  batch/expiry meta come from the new product. */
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
  setTable: (id?: string) => void;
  setCharges: (p: Partial<{ serviceChargePct: number; deliveryCharge: number; packagingCharge: number; tip: number }>) => void;
  /** Zero every mode-specific charge and clear bill metadata anchors (table/channel).
   *  Called whenever the business system / shop type changes so a charge that
   *  belongs to the previous mode (e.g. a restaurant service charge) can never
   *  leak into the new mode's totals. Cart lines and customer are kept. */
  resetModeCharges: () => void;
  load: (lines: CartLine[], customerId?: string, customerName?: string) => void;
}

export const useCart = create<CartStore>()(
  persist(
    (set, get) => ({
      lines: [], billDiscount: 0, billDiscountType: 'flat', coupon: null,
      pointsRedeemed: 0, exchange: null, note: '', channel: 'counter',
      serviceChargePct: 0, deliveryCharge: 0, packagingCharge: 0, tip: 0,
      add: (p, qty = 1, variant, meta) =>
        set((s) => {
          const found = s.lines.find((l) => l.productId === p.id && l.variant === variant);
          if (found) return { lines: s.lines.map((l) => (l === found ? { ...l, qty: +(l.qty + qty).toFixed(3) } : l)) };
          const v = variant ? p.variants?.find((x) => x.name === variant) : undefined;
          const line: CartLine = {
            id: uid('l_'), productId: p.id, name: p.name + (variant ? ` (${variant})` : ''),
            qty, price: v?.price ?? p.price, basePrice: v?.price ?? p.price, cost: p.cost,
            gst: p.gst, unit: p.unit, discount: 0, variant,
            kind: itemKind(p), durationMin: p.durationMin,
            ...(meta && Object.keys(meta).length ? { meta } : {}),
          };
          return { lines: [...s.lines, line] };
        }),
      setQty: (id, qty) => set((s) => ({ lines: qty <= 0 ? s.lines.filter((l) => l.id !== id) : s.lines.map((l) => (l.id === id ? { ...l, qty: +qty.toFixed(3) } : l)) })),
      inc: (id, d) => { const l = get().lines.find((x) => x.id === id); if (l) get().setQty(id, l.qty + d); },
      setPrice: (id, price) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, price } : l)) })),
      setLineDiscount: (id, amt) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, discount: amt } : l)) })),
      setLineNote: (id, note) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, note } : l)) })),
      setLineMeta: (id, key, value) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, meta: { ...(l.meta ?? {}), [key]: value } } : l)) })),
      setLineWorker: (id, workerId, workerName) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, workerId, workerName } : l)) })),
      swapLineProduct: (id, p, meta) => set((s) => ({
        lines: s.lines.map((l) => (l.id === id ? {
          ...l, productId: p.id, name: p.name, price: p.price, basePrice: p.price,
          cost: p.cost, gst: p.gst, unit: p.unit, kind: itemKind(p), durationMin: p.durationMin,
          ...(meta ? { meta } : {}),
        } : l)),
      })),
      setExchange: (exchange) => set({ exchange }),
      remove: (id) => set((s) => ({ lines: s.lines.filter((l) => l.id !== id) })),
      clear: () => set({ lines: [], billDiscount: 0, coupon: null, pointsRedeemed: 0, exchange: null, note: '', customerId: undefined, customerName: undefined, tableId: undefined, serviceChargePct: 0, deliveryCharge: 0, packagingCharge: 0, tip: 0 }),
      setCustomer: (customerId, customerName) => set({ customerId, customerName }),
      setBillDiscount: (billDiscount, billDiscountType) => set({ billDiscount, ...(billDiscountType ? { billDiscountType } : {}) }),
      setCoupon: (coupon) => set({ coupon }),
      setPoints: (pointsRedeemed) => set({ pointsRedeemed }),
      setNote: (note) => set({ note }),
      setChannel: (channel) => set({ channel }),
      setTable: (tableId) => set({ tableId }),
      setCharges: (p) => set(p as any),
      resetModeCharges: () => set({ serviceChargePct: 0, deliveryCharge: 0, packagingCharge: 0, tip: 0, tableId: undefined, channel: 'counter' }),
      load: (lines, customerId, customerName) => set({ lines, customerId, customerName }),
    }),
    { name: 'swiftpos-cart' },
  ),
);
