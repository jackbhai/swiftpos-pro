import type { CartLine, Coupon, Product } from '@/db/types';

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
  const gross = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const itemDiscount = lines.reduce((s, l) => s + (l.discount || 0), 0);
  const afterItem = Math.max(0, gross - itemDiscount);

  let billDiscount = 0;
  if (opts.billDiscount) {
    billDiscount = billDiscountType === 'percent'
      ? (afterItem * opts.billDiscount) / 100
      : opts.billDiscount;
  }
  billDiscount = Math.min(billDiscount, afterItem);

  let couponValue = 0;
  const c = opts.coupon;
  if (c && c.active && afterItem >= c.minBill) {
    couponValue = c.type === 'flat' ? c.value : (afterItem * c.value) / 100;
    if (c.maxDiscount) couponValue = Math.min(couponValue, c.maxDiscount);
  }
  const pointsCut = (opts.pointsRedeemed || 0) * (opts.pointValue ?? 1);
  // Exchange / buyback: value of an old item taken back against this bill.
  // It behaves like a payment in kind — it reduces what the customer pays
  // (and the shop's margin on this bill) but never below zero.
  const exchange = Math.min(Math.max(0, opts.exchangeValue || 0), Math.max(0, afterItem - billDiscount - couponValue - pointsCut));

  const net = Math.max(0, afterItem - billDiscount - couponValue - pointsCut - exchange);
  const ratio = afterItem > 0 ? net / afterItem : 0;

  let gstAmount = 0;
  for (const l of lines) {
    const lineNet = (l.price * l.qty - (l.discount || 0)) * ratio;
    gstAmount += taxInclusive ? (lineNet * l.gst) / (100 + l.gst) : (lineNet * l.gst) / 100;
  }
  const taxable = taxInclusive ? net - gstAmount : net;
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
  const profit = lines.reduce((s, l) => s + (l.price - l.cost) * l.qty - (l.discount || 0), 0) - billDiscount - couponValue - pointsCut - exchange + serviceCharge + packagingCharge;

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
    cgst: +(gstAmount / 2).toFixed(2),
    sgst: +(gstAmount / 2).toFixed(2),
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
  const diff = Math.ceil((new Date(p.expiry).getTime() - Date.now()) / 864e5);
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
