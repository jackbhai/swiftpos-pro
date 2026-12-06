import type { CartLine, Coupon, Product } from '@/db/types';
import { lineUnitPrice } from './rms';

export interface Totals {
  count: number; qty: number; subTotal: number; itemDiscount: number;
  billDiscount: number; couponValue: number; exchange: number; taxable: number; gstAmount: number;
  cgst: number; sgst: number; roundOff: number; total: number; profit: number; margin: number;
  serviceCharge: number; deliveryCharge: number; packagingCharge: number; tip: number; charges: number;
}

export function computeTotals(
  lines: CartLine[],
  opts: {
    billDiscount?: number; billDiscountType?: 'flat' | 'percent'; coupon?: Coupon | null;
    taxInclusive?: boolean; roundOff?: boolean; pointsRedeemed?: number; pointValue?: number;
    exchangeValue?: number;
    serviceChargePct?: number; deliveryCharge?: number; packagingCharge?: number; tip?: number;
    roundMode?: 'nearest' | 'up' | 'down';
  } = {},
): Totals {
  const { billDiscountType = 'flat', taxInclusive = true, roundOff: doRound = true } = opts;
  const gross = lines.reduce((s, l) => s + lineUnitPrice(l) * l.qty, 0);
  const clampedLineDiscount = (l: CartLine) => Math.max(0, Math.min(l.discount || 0, lineUnitPrice(l) * l.qty));
  const itemDiscount = lines.reduce((s, l) => s + clampedLineDiscount(l), 0);
  const afterItem = Math.max(0, gross - itemDiscount);

  let billDiscount = 0;
  if (opts.billDiscount) {
    billDiscount = billDiscountType === 'percent'
      ? (afterItem * Math.max(0, opts.billDiscount)) / 100
      : Math.max(0, opts.billDiscount);
  }
  billDiscount = Math.min(billDiscount, afterItem);

  let couponValue = 0;
  const c = opts.coupon;
  const couponValidExpiry = !c?.expiry || new Date((/^\d{4}-\d{2}-\d{2}$/.test(c.expiry) ? `${c.expiry}T23:59:59` : c.expiry)).getTime() >= Date.now();
  const couponUnderLimit = !c?.usageLimit || (c.used || 0) < c.usageLimit;
  if (c && c.active && couponValidExpiry && couponUnderLimit && afterItem >= c.minBill) {
    couponValue = c.type === 'flat' ? c.value : (afterItem * c.value) / 100;
    if (c.maxDiscount) couponValue = Math.min(couponValue, c.maxDiscount);
  }
  couponValue = Math.min(Math.max(0, couponValue), Math.max(0, afterItem - billDiscount));
  const pointsCut = Math.min(
    Math.max(0, (opts.pointsRedeemed || 0) * (opts.pointValue ?? 1)),
    Math.max(0, afterItem - billDiscount - couponValue),
  );
  // Exchange / buyback: value of an old item taken back against this bill.
  // It behaves like a payment in kind — it reduces what the customer pays
  // (and the shop's margin on this bill) but never below zero.
  const exchange = Math.min(Math.max(0, opts.exchangeValue || 0), Math.max(0, afterItem - billDiscount - couponValue - pointsCut));

  const net = Math.max(0, afterItem - billDiscount - couponValue - pointsCut - exchange);
  const ratio = afterItem > 0 ? net / afterItem : 0;

  // Per-line tax 2-decimal par round karke jodte hain — bilkul waisi
  // hi ginati jaisi gstSummary() aur Tax Centre karte hain. Isse bill
  // ka hisaab aankh se milta hai: Taxable + CGST + SGST = Total
  // (45+58+45 @5% inclusive → tax 2.14+2.76+2.14 = 7.04, taxable
  // 140.96; bina per-line rounding ke 7.05/140.95 aata tha aur bill
  // par 1 paisa idhar-udhar dikhta tha).
  const r2 = (n: number) => Math.round(n * 100) / 100;
  let gstAmount = 0;
  for (const l of lines) {
    const lineNet = (lineUnitPrice(l) * l.qty - clampedLineDiscount(l)) * ratio;
    gstAmount += r2(taxInclusive ? (lineNet * l.gst) / (100 + l.gst) : (lineNet * l.gst) / 100);
  }
  gstAmount = r2(gstAmount);
  const taxable = taxInclusive ? net - gstAmount : net;
  // CGST/SGST ka jod hamesha kul GST ke barabar — aadha-odd paisa
  // SGST me sama jata hai (3.52 + 3.52 = 7.04; 3.52 + 3.53 = 7.05).
  const cgstAmt = +(gstAmount / 2).toFixed(2);
  const sgstAmt = +(gstAmount - cgstAmt).toFixed(2);
  const serviceCharge = +(((opts.serviceChargePct || 0) * net) / 100).toFixed(2);
  const deliveryCharge = opts.deliveryCharge || 0;
  const packagingCharge = opts.packagingCharge || 0;
  const tip = opts.tip || 0;
  const charges = +(serviceCharge + deliveryCharge + packagingCharge + tip).toFixed(2);
  const preRound = (taxInclusive ? net : net + gstAmount) + charges;
  const rm = opts.roundMode ?? 'nearest';
  const total = doRound
    ? (rm === 'up' ? Math.ceil(preRound) : rm === 'down' ? Math.floor(preRound) : Math.round(preRound))
    : +preRound.toFixed(2);
  const profit = lines.reduce((s, l) => s + (lineUnitPrice(l) - l.cost) * l.qty - clampedLineDiscount(l), 0) - billDiscount - couponValue - pointsCut - exchange + serviceCharge + packagingCharge;

  return {
    count: lines.length,
    qty: lines.reduce((s, l) => s + l.qty, 0),
    subTotal: +gross.toFixed(2),
    itemDiscount: +itemDiscount.toFixed(2),
    billDiscount: +billDiscount.toFixed(2),
    couponValue: +(couponValue + pointsCut).toFixed(2),
    exchange: +exchange.toFixed(2),
    taxable: +taxable.toFixed(2),
    gstAmount: +gstAmount.toFixed(2),
    cgst: cgstAmt,
    sgst: sgstAmt,
    roundOff: +(total - preRound).toFixed(2),
    total,
    serviceCharge, deliveryCharge, packagingCharge, tip, charges,
    profit: +profit.toFixed(2),
    margin: total > 0 ? +((profit / total) * 100).toFixed(1) : 0,
  };
}

export const stockState = (p: Product) =>
  !p.trackStock ? 'ok' : p.stock <= 0 ? 'out' : p.stock <= p.lowStock ? 'low' : 'ok';

export function expiryState(p: Product, days = 30) {
  if (!p.expiry) return null;
  // Sirf calendar-date ka hisaab (UTC date strings) — local time/end-of-day par
  // nirbhar purana hisaab timezone ke hisaab se "kal expired" ko kabhi 'soon'
  // dikha deta tha aur CI (UTC) me test fail kar deta tha.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(p.expiry) ? p.expiry : new Date(p.expiry).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const diff = Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
  if (diff < 0) return 'expired';
  if (diff <= days) return 'soon';
  return 'fresh';
}

export interface ExpiryBuckets {
  /** Expires within the alert window but not yet expired. */
  soon: Product[];
  /** Expiry date has already passed. */
  expired: Product[];
  /** soon + expired — everything that needs attention. */
  attention: Product[];
}

/**
 * THE single source of truth for expiry counts. Dashboard, Inventory,
 * Reports and Insights must all derive their numbers from this helper so
 * the counts can never disagree between screens.
 */
export function expiryBuckets(products: Product[], alertDays = 30): ExpiryBuckets {
  const soon: Product[] = [];
  const expired: Product[] = [];
  for (const p of products) {
    const st = expiryState(p, alertDays);
    if (st === 'soon') soon.push(p);
    else if (st === 'expired') expired.push(p);
  }
  return { soon, expired, attention: [...soon, ...expired] };
}

export function fuzzyScore(q: string, text: string) {
  const t = text.toLowerCase(); const s = q.toLowerCase().trim();
  if (!s) return 1;
  if (t.startsWith(s)) return 100;
  if (t.includes(s)) return 60;
  let i = 0;
  for (const ch of t) if (ch === s[i]) i++;
  return i === s.length ? 25 : 0;
}
