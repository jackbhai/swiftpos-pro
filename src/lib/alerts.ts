import type { Customer, Product } from '@/db/types';
import { stockState, expiryBuckets } from './calc';

/**
 * Alerts Centre ka hisaab — har alert ke peeche ASAL data hai.
 * Koi ginati yahan andaz se nahi banti: low-stock alert ka number
 * stockState() se, expiry expiryBuckets() se (wahi jo Dashboard /
 * Inventory use karte hain), dues customer.credit se. Isi liye
 * alert ki ginati aur asal screen ki ginati kabhi nahi ladegi.
 *
 * Alert ki id uske content se banti hai (jaise 'lowstock:3') —
 * haalat badli to id badli, matlab wo ek NAYA alert hai (badge
 * dobara badhega); wahi purani haalat read/dismiss ki hui dobara
 * pareshan nahi karegi.
 */

export type AlertKind = 'update' | 'outstock' | 'lowstock' | 'dues' | 'expiry' | 'backup' | 'nudge';
export type AlertSeverity = 'critical' | 'warn' | 'info';

export interface AppAlert {
  id: string;
  kind: AlertKind;
  severity: AlertSeverity;
  /** Us screen ka rasta jahan ye theek hoga. */
  to: string;
  count?: number;
  amount?: number;
  name?: string;
  /** Sirf nudge ke liye — health engine ka taiyaar title. */
  title?: string;
  nudgeId?: string;
}

export interface AlertsInput {
  hasUpdate: boolean;
  products: Product[];
  customers: Customer[];
  expiryAlertDays: number;
  lastBackup: number;
  backupReminderDays: number;
  nudges?: { id: string; severity: AlertSeverity; title: string; to: string }[];
  now?: number;
}

export function buildAlerts(inp: AlertsInput): AppAlert[] {
  const now = inp.now ?? Date.now();
  const out: AppAlert[] = [];

  // 1) Update — sabse upar, sabse pehle.
  if (inp.hasUpdate) {
    out.push({ id: 'update', kind: 'update', severity: 'info', to: '/settings?tab=about' });
  }

  const active = inp.products.filter((p) => p.active);

  // 2) Stock — out pehle (critical), phir low (warn).
  const outItems = active.filter((p) => stockState(p) === 'out');
  const lowItems = active.filter((p) => stockState(p) === 'low');
  if (outItems.length) {
    out.push({ id: `outstock:${outItems.length}`, kind: 'outstock', severity: 'critical', count: outItems.length, to: '/inventory?filter=out' });
  }
  if (lowItems.length) {
    out.push({ id: `lowstock:${lowItems.length}`, kind: 'lowstock', severity: 'warn', count: lowItems.length, to: '/inventory?filter=low' });
  }

  // 3) Khata dues — sabse bada baki wala graahak (ek alert, kul
  //    due ke saath). Click Ledger par le jata hai.
  const debtors = inp.customers.filter((c) => c.credit > 0).sort((a, b) => b.credit - a.credit);
  if (debtors.length) {
    const totalDue = debtors.reduce((t, c) => t + c.credit, 0);
    const top = debtors[0];
    out.push({
      id: `dues:${debtors.length}:${Math.round(totalDue)}`,
      kind: 'dues', severity: totalDue >= 10000 ? 'critical' : 'warn',
      count: debtors.length, amount: +totalDue.toFixed(2), name: top.name, to: '/ledger',
    });
  }

  // 4) Expiry — pehle expired (critical), phir paas wali (warn).
  const exp = expiryBuckets(active, inp.expiryAlertDays);
  if (exp.expired.length) {
    out.push({ id: `expired:${exp.expired.length}`, kind: 'expiry', severity: 'critical', count: exp.expired.length, to: '/inventory?filter=expiry' });
  }
  if (exp.soon.length) {
    out.push({ id: `expirysoon:${exp.soon.length}`, kind: 'expiry', severity: 'warn', count: exp.soon.length, to: '/inventory?filter=expiry' });
  }

  // 5) Backup yaad-dihani — kabhi backup nahi hua, ya reminder
  //    dinon se zyada purana hai.
  const daysSince = inp.lastBackup > 0 ? Math.floor((now - inp.lastBackup) / 864e5) : Infinity;
  if (inp.lastBackup <= 0 || daysSince >= inp.backupReminderDays) {
    out.push({
      id: `backup:${inp.lastBackup > 0 ? daysSince : 'never'}`,
      kind: 'backup', severity: 'warn',
      count: inp.lastBackup > 0 ? daysSince : undefined, to: '/settings?tab=backup',
    });
  }

  // 6) Health ke sabse bade nudge (upar wale 2) — Dashboard wale hi,
  //    naye nahi bane.
  for (const n of (inp.nudges ?? []).slice(0, 2)) {
    out.push({ id: `nudge:${n.id}`, kind: 'nudge', severity: n.severity, title: n.title, to: n.to, nudgeId: n.id });
  }

  return out;
}

/** Read/dismiss haalat — localStorage me (data nahi, sirf suchna
 *  ki haalat hai; update/data se iska koi lena-dena nahi). */
const READ_KEY = 'swiftpos-alerts-read';
const DISMISS_KEY = 'swiftpos-alerts-dismissed';
const readSet = (k: string): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(k) || '[]')); } catch { return new Set(); }
};
const writeSet = (k: string, s: Set<string>) => {
  try { localStorage.setItem(k, JSON.stringify([...s].slice(-200))); } catch { /* ignore */ }
};
export const getReadAlertIds = () => readSet(READ_KEY);
export const getDismissedAlertIds = () => readSet(DISMISS_KEY);
export const markAlertsRead = (ids: string[]) => {
  const s = readSet(READ_KEY);
  ids.forEach((i) => s.add(i));
  writeSet(READ_KEY, s);
};
export const dismissAlerts = (ids: string[]) => {
  const s = readSet(DISMISS_KEY);
  ids.forEach((i) => s.add(i));
  writeSet(DISMISS_KEY, s);
  markAlertsRead(ids);
};
export const visibleAlerts = (alerts: AppAlert[]): AppAlert[] => {
  const d = getDismissedAlertIds();
  return alerts.filter((a) => !d.has(a.id));
};
export const unreadCount = (alerts: AppAlert[]): number => {
  const r = getReadAlertIds();
  return visibleAlerts(alerts).filter((a) => !r.has(a.id)).length;
};
