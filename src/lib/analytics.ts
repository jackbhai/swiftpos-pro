import type { Sale } from '@/db/types';
import { dayKey } from './format';

/**
 * Shared sales aggregation — the ONE implementation behind both the
 * Dashboard charts and the Reports page, so the two screens can never
 * diverge. All functions are pure and operate on the live Dexie sales
 * list (already fetched via useSales).
 */

/** Non-void sales inside [from, to] — the standard range filter. */
export function salesInRange<T extends { ts: number; status?: string }>(sales: T[], from: number, to: number): T[] {
  return sales.filter((x) => x.ts >= from && x.ts <= to && x.status !== 'void');
}

export interface DayRow { day: string; key: string; revenue: number; profit: number; orders: number; gst: number }

/** Zero-filled per-day revenue/profit series for the last `days` days (including today). */
export function dailySeries(sales: Sale[], days: number, now = Date.now()): DayRow[] {
  const map = new Map<string, DayRow>();
  for (let i = days - 1; i >= 0; i--) {
    const k = dayKey(now - i * 864e5);
    map.set(k, { day: k.slice(5), key: k, revenue: 0, profit: 0, orders: 0, gst: 0 });
  }
  for (const x of sales) {
    if (x.status === 'void') continue;
    const row = map.get(dayKey(x.ts));
    if (row) { row.revenue += x.total; row.profit += x.profit; row.orders += 1; row.gst += x.gstAmount || 0; }
  }
  return [...map.values()];
}

export interface PaySlice { name: string; value: number }

/** Revenue share per payment mode. */
export function paymentMix(sales: Sale[]): PaySlice[] {
  const m = new Map<string, number>();
  for (const x of sales) {
    if (x.status === 'void') continue;
    m.set(x.payMode, (m.get(x.payMode) || 0) + x.total);
  }
  return [...m].map(([name, value]) => ({ name: name.toUpperCase(), value: +value.toFixed(0) }));
}

export interface HourRow { h: string; v: number }

/** Revenue bucketed by hour of day (local time) — the "hourly heatmap". */
export function hourlyTotals(sales: Sale[]): HourRow[] {
  const arr: HourRow[] = Array.from({ length: 24 }, (_, h) => ({ h: String(h).padStart(2, '0'), v: 0 }));
  for (const x of sales) {
    if (x.status === 'void') continue;
    arr[new Date(x.ts).getHours()].v += x.total;
  }
  return arr;
}

export interface ProductStat { name: string; qty: number; revenue: number; profit: number; orders: number }

export function topProducts(sales: Sale[], limit = 6): ProductStat[] {
  const m = new Map<string, ProductStat>();
  for (const x of sales) {
    if (x.status === 'void') continue;
    for (const l of x.lines) {
      const r = m.get(l.productId) || { name: l.name, qty: 0, revenue: 0, profit: 0, orders: 0 };
      r.qty += l.qty; r.revenue += l.price * l.qty; r.profit += (l.price - l.cost) * l.qty; r.orders += 1;
      m.set(l.productId, r);
    }
  }
  return [...m.values()].sort((a, b) => b.revenue - a.revenue).slice(0, limit);
}

export interface CustomerStat { orders: number; spend: number; lastVisit: number }

/**
 * Per-customer stats computed from actual sale records — never from the
 * (possibly stale) counters stored on the customer row.
 */
export function customerStats(sales: Sale[]): Map<string, CustomerStat> {
  const m = new Map<string, CustomerStat>();
  for (const x of sales) {
    if (!x.customerId || x.status === 'void') continue;
    const r = m.get(x.customerId) || { orders: 0, spend: 0, lastVisit: 0 };
    r.orders += 1; r.spend += x.total; r.lastVisit = Math.max(r.lastVisit, x.ts);
    m.set(x.customerId, r);
  }
  return m;
}
