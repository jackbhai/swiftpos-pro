import type { Sale, Customer, Product } from '@/db/types';
import { stockState, expiryState } from './calc';
import { t, tf } from './i18n';

/**
 * Business Health — EK hi hisaab, do screens (Dashboard card +
 * Insights page) yahi istemal karte hain taaki score kahin do jagah
 * alag na bane. Saare number asal data se gine jate hain; khaali
 * dukaan par bhi score surakshit banta hai (crash nahi).
 */

export interface HealthData {
  d30: Sale[]; rev30: number; revPrev: number; profit30: number; exp30: number;
  growth: number; margin: number; avgTicket: number; discount30: number; refunds30: number;
  out: Product[]; low: Product[]; expiring: Product[]; expired: Product[];
  stockValue: number; negMargin: Product[]; dead: Product[]; deadValue: number;
  dues: number; overLimit: Customer[]; lapsed: Customer[]; repeatRate: number;
  peak: number; bestDow: string;
  todayRev: number; ydayRev: number;
}

export function healthData(input: {
  sales: Sale[]; products: Product[]; customers: Customer[]; expenses: { ts: number; amount: number }[];
  expiryAlertDays: number; now?: number;
}): HealthData {
  const { sales, products, customers, expenses, expiryAlertDays } = input;
  const now = input.now ?? Date.now();
  const d30 = sales.filter((x) => x.ts > now - 30 * 864e5 && x.status !== 'void');
  const dPrev = sales.filter((x) => x.ts <= now - 30 * 864e5 && x.ts > now - 60 * 864e5 && x.status !== 'void');
  const rev30 = d30.reduce((t, x) => t + x.total, 0);
  const revPrev = dPrev.reduce((t, x) => t + x.total, 0);
  const profit30 = d30.reduce((t, x) => t + x.profit, 0);
  const exp30 = expenses.filter((e) => e.ts > now - 30 * 864e5).reduce((t, e) => t + e.amount, 0);
  const growth = revPrev ? ((rev30 - revPrev) / revPrev) * 100 : 0;
  const margin = rev30 ? (profit30 / rev30) * 100 : 0;
  const avgTicket = d30.length ? rev30 / d30.length : 0;
  const discount30 = d30.reduce((t, x) => t + x.billDiscount + x.itemDiscount + x.couponValue, 0);
  const refunds30 = d30.reduce((t, x) => t + (x.refundedAmount || 0), 0);

  const out = products.filter((p) => p.active && stockState(p) === 'out');
  const low = products.filter((p) => p.active && stockState(p) === 'low');
  const expiring = products.filter((p) => expiryState(p, expiryAlertDays) === 'soon');
  const expired = products.filter((p) => expiryState(p, expiryAlertDays) === 'expired');
  const stockValue = products.reduce((t, p) => t + p.cost * p.stock, 0);
  const negMargin = products.filter((p) => p.active && p.price > 0 && p.price < p.cost);

  const soldIds = new Set<string>();
  d30.forEach((x) => x.lines.forEach((l) => soldIds.add(l.productId)));
  const dead = products.filter((p) => p.active && p.stock > 0 && !soldIds.has(p.id));
  const deadValue = dead.reduce((t, p) => t + p.cost * p.stock, 0);

  const dues = customers.reduce((t, c) => t + Math.max(0, c.credit), 0);
  const overLimit = customers.filter((c) => c.creditLimit && c.credit > c.creditLimit);
  const lapsed = customers.filter((c) => c.lastVisit && now - c.lastVisit > 45 * 864e5);
  const repeatRate = customers.length ? (customers.filter((c) => c.visits > 1).length / customers.length) * 100 : 0;

  const hours = Array(24).fill(0);
  d30.forEach((x) => { hours[new Date(x.ts).getHours()] += x.total; });
  const peak = hours.indexOf(Math.max(...hours));
  const dow = Array(7).fill(0);
  d30.forEach((x) => { dow[new Date(x.ts).getDay()] += x.total; });
  const bestDow = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dow.indexOf(Math.max(...dow))];

  const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
  const t0 = dayStart.getTime();
  const todayRev = sales.filter((x) => x.ts >= t0 && x.status !== 'void').reduce((t, x) => t + x.total, 0);
  const ydayRev = sales.filter((x) => x.ts >= t0 - 864e5 && x.ts < t0 && x.status !== 'void').reduce((t, x) => t + x.total, 0);

  return {
    d30, rev30, revPrev, profit30, exp30, growth, margin, avgTicket, discount30, refunds30,
    out, low, expiring, expired, stockValue, negMargin, dead, deadValue,
    dues, overLimit, lapsed, repeatRate, peak, bestDow, todayRev, ydayRev,
  };
}

/** Health score 0–100 — formula yahin ek jagah hai (Insights wala
 *  asal formula; margin wali katauti sirf tab jab bikri asal me hui
 *  ho, taaki khaali dukaan bina wajah peeche na rahe). */
export function healthScore(d: HealthData): number {
  let v = 100;
  v -= Math.min(20, d.out.length * 0.5);
  v -= Math.min(15, d.expired.length * 2);
  v -= Math.min(10, d.negMargin.length);
  v -= d.rev30 > 0 && d.margin < 15 ? 10 : 0;
  v -= d.growth < -5 ? 12 : 0;
  v -= d.rev30 && d.dues > d.rev30 * 0.2 ? 10 : 0;
  v -= d.rev30 && d.discount30 / d.rev30 > 0.08 ? 6 : 0;
  v -= d.exp30 > d.profit30 && (d.rev30 > 0 || d.exp30 > 0) ? 12 : 0;
  v += d.growth > 5 ? 5 : 0;
  return Math.max(5, Math.min(100, Math.round(v)));
}

export interface HealthNudge {
  id: string; severity: 'critical' | 'warn' | 'info';
  title: string; body: string; to: string; actionLabel: string;
}

/** Dashboard ke liye halke salah-nudge — har ek asal data se, har ek
 *  seedha usi screen/setting ka link jahan theek hoga. */
export function healthNudges(
  d: HealthData,
  opts: { loyaltyEnabled: boolean; fmt: (n: number) => string; fmtShort: (n: number) => string },
): HealthNudge[] {
  const L: HealthNudge[] = [];
  if (d.out.length) L.push({
    id: 'out', severity: 'critical', to: '/purchases', actionLabel: t('Reorder plan'),
    title: tf('{n} items out of stock hain', { n: d.out.length }),
    body: t('Har out-of-stock item ek lost sale hai — fast movers pehle reorder karein.'),
  });
  if (d.expired.length) L.push({
    id: 'expired', severity: 'critical', to: '/inventory', actionLabel: t('Inventory kholo'),
    title: tf('{n} expired items abhi bhi stock me hain', { n: d.expired.length }),
    body: t('Inhe turant shelf se hatayein — customer trust ka sawaal hai.'),
  });
  if (d.low.length) L.push({
    id: 'low', severity: 'warn', to: '/purchases', actionLabel: t('New PO'),
    title: tf('{n} items low stock par hain', { n: d.low.length }),
    body: t('Stock khatm hone se pehle purchase order bana dein.'),
  });
  if (d.dues > 0) L.push({
    id: 'dues', severity: d.rev30 && d.dues > d.rev30 * 0.2 ? 'critical' : 'warn', to: '/reminders', actionLabel: t('Reminder bhejo'),
    title: tf('{amount} khata me atka hai', { amount: opts.fmt(d.dues) }),
    body: t('Udhaar zyada atka hai — aaj reminder bhej dein, paisa ghoomega.'),
  });
  if (d.deadValue > 0) L.push({
    id: 'dead', severity: 'warn', to: '/reports', actionLabel: t('Dead stock dekho'),
    title: tf('{amount} dead stock me fasa hai', { amount: opts.fmtShort(d.deadValue) }),
    body: tf('{n} items 30 din me ek bhi nahi bike — clearance ya return sochein.', { n: d.dead.length }),
  });
  if (d.ydayRev > 0 && d.todayRev < d.ydayRev) L.push({
    id: 'today', severity: 'warn', to: '/insights', actionLabel: t('Insights dekho'),
    title: tf('Aaj ki bikri kal se kam hai ({today} vs {yday})', { today: opts.fmtShort(d.todayRev), yday: opts.fmtShort(d.ydayRev) }),
    body: t('Top items ka stock aur offers check karein — shaam tak sudhar sakta hai.'),
  });
  if (!opts.loyaltyEnabled) L.push({
    id: 'loyalty', severity: 'info', to: '/loyalty', actionLabel: t('Loyalty chalu karo'),
    title: t('Loyalty program band hai'),
    body: t('Points chalu karne se graahak dobara aata hai — repeat bikri badhti hai.'),
  });
  const order = { critical: 0, warn: 1, info: 2 };
  return L.sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 6);
}
