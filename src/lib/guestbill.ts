/** Guest-side BILL + waiter-call + token-expiry (Phase 4, Dec 2026).
 *
 * Customer apne phone par POORA bill dekhta hai — items, GST hisaab,
 * kul rakam. GST ka hisaab POS ke EK hi engine (lib/calc computeTotals)
 * se banta hai — guest page apna alag hisaab NAHI banata, warna bill
 * aur POS ke number kabhi na kabhi alag hote. Snapshot me har item ka
 * asal GST rate (Product.gst) aur dukaan ki taxInclusive setting aati
 * hai; bina rate wale purane snapshot par rate 0 (imaandaari: jo data
 * hai wahi dikhega, gadha hua rate nahi).
 *
 * Waiter-call: guest ek halki "bulao" row bhejta hai (paani / bill /
 * waiter) — order se alag, band guest-calls raste se. POS use Orders
 * page par dekhta aur "ho gaya" karta hai.
 *
 * Table/order token ki expiry: bill banne (saleId judne) ke baad
 * guest ka order-token ek grace samay (2 ghante — bill dekhna +
 * feedback) tak chalta hai, phir band. Bill se pehle koi expiry nahi
 * (order chal raha hai to token jeevant hai). */
import { computeTotals } from '@/lib/calc';
import type { CartLine, LiveOrder } from '@/db/types';
import type { QrMenuItem } from '@/lib/qrorder';

export interface GuestBillLine {
  name: string; qty: number; unitPrice: number; amount: number;
  gstRate: number; gstAmount: number; taxable: number;
}
export interface GuestBill {
  lines: GuestBillLine[];
  subtotal: number;      // GST se pehle ki keemat (taxable kul)
  gstAmount: number;     // kul GST
  total: number;         // dena hai (order.total se mel khata hai)
  taxInclusive: boolean;
  byRate: { rate: number; taxable: number; gst: number }[];
}

/** LiveOrder ki lines + menu snapshot ke GST rates se poora bill.
 * Rate snapshot ke item se milta hai (productId mel); variant wali
 * line ka naam "Dish (500 ml)" hota hai — mel id se hi hota hai.
 * Order ki line par pehle se bandha price hi unit price hai (POS ne
 * catalog se reprice karke wahi rakha hota hai jo bill banta hai). */
export function guestBillForOrder(
  order: Pick<LiveOrder, 'lines' | 'total'>,
  items: Pick<QrMenuItem, 'id' | 'gstRate'>[],
  taxInclusive = true,
): GuestBill {
  const rateOf = new Map(items.map((i) => [i.id, i.gstRate ?? 0]));
  const cartLines: CartLine[] = (order.lines || []).map((l, i) => ({
    // LiveOrder ki line ka price addon-samet FINAL unit price hai —
    // isliye CartLine me addons khaali rakhe hain (lineUnitPrice dobara
    // na jode) aur wahi price diya hai jo POS bill me lagta hai.
    id: `gl_${i}`, productId: l.productId, name: l.name, qty: l.qty,
    price: l.price ?? 0, basePrice: l.price ?? 0, cost: 0, gst: rateOf.get(l.productId) ?? 0,
    unit: l.unit || 'pc', discount: 0,
  }));
  const t = computeTotals(cartLines, { taxInclusive, roundOff: false });
  const lines: GuestBillLine[] = cartLines.map((l, i) => {
    const amount = l.price * l.qty;
    const gstAmount = taxInclusive
      ? (amount * l.gst) / (100 + l.gst)
      : (amount * l.gst) / 100;
    return {
      name: (order.lines[i]?.name || l.name) + (order.lines[i]?.addons?.length ? ` (+ ${order.lines[i]!.addons!.join(', ')})` : ''),
      qty: l.qty, unitPrice: l.price,
      amount, gstRate: l.gst, gstAmount,
      taxable: taxInclusive ? amount - gstAmount : amount,
    };
  });
  const byRateMap = new Map<number, { rate: number; taxable: number; gst: number }>();
  for (const l of lines) {
    const cur = byRateMap.get(l.gstRate) ?? { rate: l.gstRate, taxable: 0, gst: 0 };
    cur.taxable += l.taxable; cur.gst += l.gstAmount;
    byRateMap.set(l.gstRate, cur);
  }
  return {
    lines,
    subtotal: t.taxable,
    gstAmount: t.gstAmount,
    total: order.total,
    taxInclusive,
    byRate: [...byRateMap.values()].sort((a, b) => a.rate - b.rate),
  };
}

/** Barabar hissa — kul rakam ko n logo me is tarah baanto ki yog
 * kul ke barabar hi rahe (paise ki golai pehle hisso me sama jati hai). */
export function splitEqually(total: number, people: number): number[] {
  const n = Math.max(1, Math.floor(people) || 1);
  const paise = Math.round(total * 100);
  const base = Math.floor(paise / n);
  const rest = paise - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < rest ? 1 : 0)) / 100);
}

/* ---------------- Waiter call ---------------- */
export type WaiterCallKind = 'water' | 'bill' | 'waiter';
export interface GuestCall {
  id: string; ts: number; kind: WaiterCallKind;
  tableLabel?: string; orderNo?: string; slug?: string;
  status?: 'open' | 'done'; doneAt?: number;
}
export const WAITER_CALL_KINDS: { kind: WaiterCallKind; label: string }[] = [
  { kind: 'water', label: 'Paani lao' },
  { kind: 'bill', label: 'Bill lao' },
  { kind: 'waiter', label: 'Waiter bulao' },
];

/** Ek table se baar-baar call ki baadh na aye — ek kind ki call ke
 * baad 60 sec ka thandak (guest page yahi niyam dikhata bhi hai). */
export const WAITER_CALL_COOLDOWN_MS = 60_000;
export function waiterCallAllowed(lastTs: number | undefined, now = Date.now()): boolean {
  return !lastTs || now - lastTs >= WAITER_CALL_COOLDOWN_MS;
}

/* ---------------- Order token expiry ---------------- */
/** Bill banne ke baad token kitni der aur chale (bill + feedback). */
export const GUEST_TOKEN_GRACE_MS = 2 * 60 * 60 * 1000;

/** Token band ho gaya hai ya nahi. Bill (saleId) na bana ho to kabhi
 * band nahi — order ki dhara chal rahi hai. Bill ke samay ke liye
 * meta.billedAt (POS bill judte hi bandhta hai), na ho to updatedAt. */
export function guestOrderExpired(order: Pick<LiveOrder, 'saleId' | 'updatedAt' | 'meta'>, now = Date.now()): boolean {
  if (!order.saleId) return false;
  const billedAt = Number(order.meta?.billedAt) || order.updatedAt || 0;
  if (!billedAt) return false;
  return now - billedAt > GUEST_TOKEN_GRACE_MS;
}

/* ---------------- Motion pasand ---------------- */
/** Guest ki apni motion pasand: 'auto' = system ki suno, 'off' = band.
 * Saste phone par (hardwareConcurrency <= 4 ya deviceMemory <= 2)
 * default band — animation page ko sust na kare. */
export type GuestMotionPref = 'auto' | 'off';
export function cheapDeviceHints(navLike?: { hardwareConcurrency?: number; deviceMemory?: number }): boolean {
  const n: any = navLike ?? (typeof navigator !== 'undefined' ? navigator : {});
  const cores = Number(n?.hardwareConcurrency) || 0;
  const mem = Number(n?.deviceMemory) || 0;
  return (cores > 0 && cores <= 4) || (mem > 0 && mem <= 2);
}
export function motionAllowed(pref: GuestMotionPref, reducedMotion: boolean, cheap = cheapDeviceHints()): boolean {
  if (pref === 'off') return false;
  if (reducedMotion) return false;
  if (cheap) return false;
  return true;
}
