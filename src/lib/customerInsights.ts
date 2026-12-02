import type { Sale } from '@/db/types';

/**
 * Customer Panel ka hisaab — saare number ASAL sale records se
 * bante hain. Lifetime/bills/avg yahan dobara nahi gine jate —
 * wo lib/analytics.customerStats() se hi aate hain (wahi jo
 * Customers list dikhati hai), taaki panel aur list ke number
 * kabhi na ladein. Yahan sirf wo hai jo pehle kahin nahi tha:
 * top items, pasandeeda category, aane ka pattern, aur bill
 * barcode se exact khoj.
 */

/** Us graahak ke SAARE bills (void samet), naye se purane. */
export function customerBills(sales: Sale[], customerId: string): Sale[] {
  return sales
    .filter((x) => x.customerId === customerId)
    .sort((a, b) => b.ts - a.ts);
}

/** Void bills kharidi me nahi gine jate — har jagah yahi niyam. */
const live = (sales: Sale[], customerId: string) =>
  sales.filter((x) => x.customerId === customerId && x.status !== 'void');

export interface TopItem { productId: string; name: string; qty: number; amount: number; bills: number }

/** Sabse zyada kharida — ginati (qty) se bhi, rakam se bhi. */
export function topItems(sales: Sale[], customerId: string, limit = 5): { byQty: TopItem[]; byAmount: TopItem[] } {
  const m = new Map<string, TopItem>();
  for (const x of live(sales, customerId)) {
    const seen = new Set<string>();
    for (const l of x.lines) {
      const r = m.get(l.productId) ?? { productId: l.productId, name: l.name, qty: 0, amount: 0, bills: 0 };
      r.qty += l.qty;
      r.amount += +(l.price * l.qty - (l.discount || 0)).toFixed(2);
      if (!seen.has(l.productId)) { r.bills += 1; seen.add(l.productId); }
      m.set(l.productId, r);
    }
  }
  const all = [...m.values()];
  return {
    byQty: [...all].sort((a, b) => b.qty - a.qty || b.amount - a.amount).slice(0, limit),
    byAmount: [...all].sort((a, b) => b.amount - a.amount || b.qty - a.qty).slice(0, limit),
  };
}

/** Pasandeeda category — kharidi ki rakam ke hisaab se pehli. */
export function favouriteCategory(
  sales: Sale[], customerId: string,
  categoryOf: (productId: string) => string | undefined,
): string | null {
  const m = new Map<string, number>();
  for (const x of live(sales, customerId)) {
    for (const l of x.lines) {
      const cat = categoryOf(l.productId);
      if (!cat) continue;
      m.set(cat, (m.get(cat) ?? 0) + l.price * l.qty - (l.discount || 0));
    }
  }
  let best: string | null = null; let bestVal = 0;
  for (const [k, v] of m) if (v > bestVal) { best = k; bestVal = v; }
  return best;
}

export type Daypart = 'morning' | 'afternoon' | 'evening' | 'night';

/** Din ka hissa: subah <12, dopahar 12–17, shaam 17–21, raat baaki. */
export function daypartOf(ts: number): Daypart {
  const h = new Date(ts).getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  if (h < 21) return 'evening';
  return 'night';
}

/** Somvaar-pehle wala weekday index (0=Somvaar … 6=Ravivaar). */
export const weekdayIndex = (ts: number) => (new Date(ts).getDay() + 6) % 7;

export interface VisitPattern {
  bills: number;
  /** 7 ginatiyaan, Somvaar se Ravivaar. */
  weekday: number[];
  peakWeekday: number | null;
  dayparts: Record<Daypart, number>;
  peakDaypart: Daypart | null;
  /** Do visits ke beech ka ausat antar (dinon me) — 2 se kam bill par null. */
  avgGapDays: number | null;
  firstTs: number | null;
  lastTs: number | null;
}

/** Kab shopping karta hai — asal bills ke din/samaye se pattern. */
export function visitPattern(sales: Sale[], customerId: string): VisitPattern {
  const bills = live(sales, customerId).sort((a, b) => a.ts - b.ts);
  const weekday = [0, 0, 0, 0, 0, 0, 0];
  const dayparts: Record<Daypart, number> = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  for (const x of bills) {
    weekday[weekdayIndex(x.ts)] += 1;
    dayparts[daypartOf(x.ts)] += 1;
  }
  const peak = <T,>(entries: [T, number][]): T | null => {
    let best: T | null = null; let bestVal = 0;
    for (const [k, v] of entries) if (v > bestVal) { best = k; bestVal = v; }
    return best;
  };
  let avgGapDays: number | null = null;
  if (bills.length >= 2) {
    let gapSum = 0;
    for (let i = 1; i < bills.length; i++) gapSum += bills[i].ts - bills[i - 1].ts;
    avgGapDays = +(gapSum / (bills.length - 1) / 864e5).toFixed(1);
  }
  return {
    bills: bills.length,
    weekday,
    peakWeekday: bills.length ? peak(weekday.map((v, i) => [i, v] as [number, number])) : null,
    dayparts,
    peakDaypart: bills.length ? peak((Object.entries(dayparts) as [Daypart, number][])) : null,
    avgGapDays,
    firstTs: bills.length ? bills[0].ts : null,
    lastTs: bills.length ? bills[bills.length - 1].ts : null,
  };
}

/**
 * Bill ke neeche chhape barcode se khoj — barcode me sirf invoice
 * number hota hai, match EXACT usi par (aadha number kabhi galat
 * bill nahi kholega). Chhota/bada akshar aur aas-paas ki khaali
 * jagah maaf hai (haath se type karne par kaam aata hai).
 */
export function findSaleByInvoiceNo<T extends { invoiceNo: string }>(sales: T[], code: string): T | undefined {
  const c = (code ?? '').trim().toLowerCase();
  if (!c) return undefined;
  return sales.find((x) => x.invoiceNo.trim().toLowerCase() === c);
}
