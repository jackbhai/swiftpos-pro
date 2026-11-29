import { db, uid } from '@/db/db';
import type { Attendance, CartLine, PayrollRule, Product, Sale, Staff, WorkerLedgerEntry } from '@/db/types';
import { SERVICE_SYSTEMS } from './itemKind';

/**
 * Worker Service engine (Phase D). One system-agnostic engine: workers are
 * Staff records, salary/commission rules live in PayrollRule (+ the staff
 * record's own commissionPct), per-service overrides live on the Product,
 * and every rupee a worker earns / takes / is paid is a workerLedger row.
 * Attendance stays the existing /attendance system — workers are linked
 * to it by staffId, never duplicated.
 */

type ToggleSettings = { workerServiceEnabled?: boolean | null };

/** Is the worker-service module active? Explicit owner setting wins;
 *  otherwise it defaults ON for the service systems, OFF everywhere else. */
export function workerServiceOn(s: ToggleSettings, systemId: string): boolean {
  if (typeof s.workerServiceEnabled === 'boolean') return s.workerServiceEnabled;
  return SERVICE_SYSTEMS.includes(systemId as any);
}

/** Trade wording for the person who performs a service. */
export function workerTerm(systemId: string): string {
  switch (systemId) {
    case 'salon': return 'Stylist';
    case 'garage': return 'Mechanic';
    case 'electronics': return 'Technician';
    case 'rms': return 'Waiter';
    case 'cafe': return 'Barista';
    default: return 'Worker';
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Commission % for one bill line. A per-service override on the product
 *  wins; then the worker's payroll rule; then the staff record default. */
export function commissionPctFor(src: {
  productPct?: number | null;
  rulePct?: number | null;
  staffPct?: number | null;
}): number {
  if (src.productPct != null) return src.productPct;
  if (src.rulePct != null) return src.rulePct;
  return src.staffPct ?? 0;
}

export const lineAmountOf = (l: Pick<CartLine, 'price' | 'qty' | 'discount'>) =>
  r2(l.price * l.qty - (l.discount || 0));

export interface CommissionCtx {
  staffById: Map<string, Pick<Staff, 'name' | 'commissionPct'>>;
  rulePctByStaff: Map<string, number>;
  productById: Map<string, Pick<Product, 'commissionPct'>>;
  /** Product lines earn commission only when the shop turns this on. */
  productCommission: boolean;
}

/**
 * Commission entries for a settled sale — one per line that has a worker.
 * Service lines always qualify; product lines only when configured.
 * Lines without a worker, or with a resolved 0% rule, earn nothing.
 */
export function buildCommissionEntries(
  sale: Pick<Sale, 'id' | 'invoiceNo' | 'ts' | 'customerId' | 'customerName' | 'lines'>,
  ctx: CommissionCtx,
): Omit<WorkerLedgerEntry, 'id'>[] {
  const out: Omit<WorkerLedgerEntry, 'id'>[] = [];
  for (const l of sale.lines) {
    if (!l.workerId) continue;
    const worker = ctx.staffById.get(l.workerId);
    if (!worker) continue;
    const isService = (l.kind ?? 'product') === 'service';
    if (!isService && !ctx.productCommission) continue;
    const pct = commissionPctFor({
      productPct: ctx.productById.get(l.productId)?.commissionPct,
      rulePct: ctx.rulePctByStaff.get(l.workerId),
      staffPct: worker.commissionPct,
    });
    if (!(pct > 0)) continue;
    const lineAmount = lineAmountOf(l);
    if (!(lineAmount > 0)) continue;
    out.push({
      ts: sale.ts, workerId: l.workerId, workerName: l.workerName ?? worker.name,
      type: 'commission', amount: r2((lineAmount * pct) / 100),
      saleId: sale.id, invoiceNo: sale.invoiceNo,
      serviceId: l.productId, serviceName: l.name,
      customerId: sale.customerId, customerName: sale.customerName,
      lineAmount, pct,
    });
  }
  return out;
}

export interface WorkerPeriodStats {
  servicesTotal: number;     // ₹ value of work performed (commission-entry lines)
  servicesCount: number;     // number of commission entries (≈ services done)
  customersServed: number;   // distinct customers on those entries
  commission: number;
  advances: number;
  payouts: number;
  /** commission − advances − payouts for the period. */
  commissionDue: number;
}

const inRange = (ts: number, from: number, to: number) => ts >= from && ts <= to;

export function workerPeriodStats(
  entries: WorkerLedgerEntry[], workerId: string, from: number, to: number,
): WorkerPeriodStats {
  const mine = entries.filter((e) => e.workerId === workerId && inRange(e.ts, from, to));
  const comm = mine.filter((e) => e.type === 'commission');
  const sum = (xs: WorkerLedgerEntry[]) => r2(xs.reduce((t, e) => t + e.amount, 0));
  const commission = sum(comm);
  const advances = sum(mine.filter((e) => e.type === 'advance'));
  const payouts = sum(mine.filter((e) => e.type === 'payout'));
  return {
    servicesTotal: r2(comm.reduce((t, e) => t + (e.lineAmount ?? 0), 0)),
    servicesCount: comm.length,
    customersServed: new Set(comm.map((e) => e.customerId).filter(Boolean)).size,
    commission, advances, payouts,
    commissionDue: r2(commission - advances - payouts),
  };
}

/** Salary actually earned in a month — pro-rated by attendance, exactly the
 *  way the Attendance payroll tab computes it (present = 1, half = 0.5). */
export function salaryEarnedForMonth(
  rule: Pick<PayrollRule, 'monthlySalary'> | undefined,
  attendance: Pick<Attendance, 'staffId' | 'date' | 'status'>[],
  workerId: string, monthKey: string,
): number {
  const salary = rule?.monthlySalary ?? 0;
  if (!(salary > 0)) return 0;
  const days = new Date(+monthKey.slice(0, 4), +monthKey.slice(5, 7), 0).getDate();
  const mine = attendance.filter((a) => a.staffId === workerId && a.date.startsWith(monthKey));
  const units = mine.reduce((t, a) => t + (a.status === 'present' ? 1 : a.status === 'half' ? 0.5 : 0), 0);
  return r2((salary / days) * units);
}

/** Attendance summary for a period, from the existing attendance table. */
export function attendanceSummary(
  attendance: Pick<Attendance, 'staffId' | 'date' | 'status' | 'minutes'>[],
  workerId: string, fromDate: string, toDate: string,
) {
  const mine = attendance.filter((a) => a.staffId === workerId && a.date >= fromDate && a.date <= toDate);
  return {
    present: mine.filter((a) => a.status === 'present').length,
    half: mine.filter((a) => a.status === 'half').length,
    absent: mine.filter((a) => a.status === 'absent').length,
    leave: mine.filter((a) => a.status === 'leave').length,
    hours: r2(mine.reduce((t, a) => t + (a.minutes || 0), 0) / 60),
  };
}

/* ── DB writers ─────────────────────────────────────────────────────── */

export async function recordWorkerEntry(
  e: Omit<WorkerLedgerEntry, 'id' | 'ts'> & { ts?: number },
): Promise<WorkerLedgerEntry> {
  const row: WorkerLedgerEntry = { ...e, id: uid('wl_'), ts: e.ts ?? Date.now() };
  await db.workerLedger.add(row);
  return row;
}

/**
 * Settle a worker for a period: writes ONE payout entry equal to the
 * outstanding commission due, so the due for that period becomes zero.
 * Returns the amount paid (0 when nothing was due).
 */
export async function markWorkerPaid(
  worker: Pick<Staff, 'id' | 'name'>, entries: WorkerLedgerEntry[],
  from: number, to: number, periodKey: string,
): Promise<number> {
  const due = workerPeriodStats(entries, worker.id, from, to).commissionDue;
  if (!(due > 0)) return 0;
  await recordWorkerEntry({
    workerId: worker.id, workerName: worker.name, type: 'payout',
    amount: due, period: periodKey, note: `Payout settled · ${periodKey}`,
  });
  return due;
}
