import type { Attendance, LeaveRequest, PayrollRule, Staff, WorkerLedgerEntry } from '@/db/types';

/**
 * Staff / HR depth (Phase I) — EMI advances, statutory exports
 * (PF ECR / ESI / bank file), Full & Final, leave. Sab pure
 * functions; pages inhe payroll data se jodti hain.
 */

const r2 = (n: number) => +n.toFixed(2);

/* ── Advance / loan EMI ─────────────────────────────────────────── */

/** EMI wale advances (workerLedger 'advance' entries jinpar schedule hai). */
export const emiAdvances = (entries: WorkerLedgerEntry[], staffId: string) =>
  entries.filter((e) => e.workerId === staffId && e.type === 'advance' && (e.emiMonthly ?? 0) > 0 && (e.emiRemaining ?? 0) > 0);

/** Is mahine ki EMI katauti — pehle se settle ho chuki ho to 0.
 * Settlement entry: type 'adjustment', note `EMI <YYYY-MM>` se banti hai. */
export function emiDueForMonth(entries: WorkerLedgerEntry[], staffId: string, monthKey: string): number {
  const settled = entries.some((e) => e.workerId === staffId && e.type === 'adjustment' && (e.note ?? '').includes(`EMI ${monthKey}`));
  if (settled) return 0;
  return r2(emiAdvances(entries, staffId).reduce((t, e) => t + Math.min(e.emiMonthly!, e.emiRemaining!), 0));
}

/** EMI settle karne par ledger me kya badlega — caller DB par lagata hai:
 * har advance ka emiRemaining ghatao (FIFO) + ek adjustment entry. */
export function emiSettlement(entries: WorkerLedgerEntry[], staffId: string, staffName: string, monthKey: string): {
  updates: { id: string; emiRemaining: number }[]; entry: Omit<WorkerLedgerEntry, 'id' | 'ts'> | null;
} {
  const due = emiDueForMonth(entries, staffId, monthKey);
  if (!(due > 0)) return { updates: [], entry: null };
  let left = due;
  const updates: { id: string; emiRemaining: number }[] = [];
  for (const e of emiAdvances(entries, staffId)) {
    if (left <= 0) break;
    const cut = Math.min(left, e.emiRemaining!);
    updates.push({ id: e.id, emiRemaining: r2(e.emiRemaining! - cut) });
    left = r2(left - cut);
  }
  return {
    updates,
    entry: {
      workerId: staffId, workerName: staffName, type: 'adjustment',
      amount: due, period: monthKey, note: `EMI ${monthKey} — advance katauti (payroll)`,
    },
  };
}

/** Staff ke kul outstanding advances: bina-EMI advances (poori rashi)
 * + EMI advances ka bacha hua hissa. Payouts yahan NAHI ghat-te —
 * payout commission ke khilaf adjust hota hai, isliye F&F me
 * commissionDue = kul commission − payouts lekar dono ko alag
 * ghatana hi sahi hisaab hai (double-count nahi hota). */
export function advancesOutstanding(entries: WorkerLedgerEntry[], staffId: string): number {
  const adv = entries.filter((e) => e.workerId === staffId && e.type === 'advance');
  const plain = adv.filter((e) => !(e.emiMonthly ?? 0)).reduce((t, e) => t + e.amount, 0);
  const emiLeft = adv.filter((e) => (e.emiMonthly ?? 0) > 0)
    .reduce((t, e) => t + (e.emiRemaining ?? e.amount), 0);
  return r2(plain + emiLeft);
}

/* ── Full & Final ───────────────────────────────────────────────── */

export interface FnfStatement {
  staffId: string; staffName: string; monthKey: string;
  salaryDue: number; commissionDue: number; advancesDue: number;
  netPayable: number;
}

export function fnfStatement(args: {
  staff: Staff; monthKey: string; salaryDue: number; commissionDue: number;
  entries: WorkerLedgerEntry[];
}): FnfStatement {
  const advancesDue = advancesOutstanding(args.entries, args.staff.id);
  return {
    staffId: args.staff.id, staffName: args.staff.name, monthKey: args.monthKey,
    salaryDue: r2(args.salaryDue), commissionDue: r2(args.commissionDue), advancesDue,
    netPayable: r2(args.salaryDue + args.commissionDue - advancesDue),
  };
}

/* ── Statutory: PF ECR + ESI ────────────────────────────────────── */

export interface PayrollRow {
  staff: Staff; rule?: PayrollRule;
  present: number; half: number; leave: number; daysInMonth: number;
  grossWages: number; // earned salary for the month (attendance-based)
}

const daysIn = (mk: string) => new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0).getDate();

/** NCP (non-contributory) days = mahine ke kul din − paid units. */
export const ncpDays = (r: PayrollRow) => Math.max(0, r.daysInMonth - (r.present + r.half * 0.5 + r.leave * 0));

/**
 * PF ECR file (EPFO ka standard text format, #~# separator):
 * UAN · Name · Gross · EPF wages · EPS wages · EDLI wages · EPF 12% ·
 * EPS 8.33% · Employer EPF (3.67%) · NCP days · Refund.
 * EPF wages ceiling ₹15,000 (statutory) par capped.
 */
export function pfEcrText(rows: PayrollRow[]): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  const lines: string[] = [];
  for (const r of rows) {
    if (!r.staff.uan) { warnings.push(`${r.staff.name}: UAN nahi hai — ECR me shamil nahi`); continue; }
    const epfWages = Math.min(r.grossWages, 15000);
    const epf = Math.round(epfWages * 0.12);
    const eps = Math.round(epfWages * 0.0833);
    const erEpf = epf - eps;
    lines.push([
      r.staff.uan, r.staff.name, Math.round(r.grossWages), Math.round(epfWages), Math.round(epfWages), Math.round(epfWages),
      epf, eps, erEpf, ncpDays(r), 0,
    ].join('#~#'));
  }
  return { text: lines.join('\r\n'), warnings };
}

/** ESI challan summary rows — employee 0.75%, employer 3.25%
 * (wage ceiling ₹21,000; usse upar wale row me flag). */
export function esiSummaryRows(rows: PayrollRow[]): { rows: Record<string, any>[]; warnings: string[] } {
  const warnings: string[] = [];
  const out = rows.map((r) => {
    if (!r.staff.esiNo) warnings.push(`${r.staff.name}: ESI number nahi hai`);
    const days = r.present + r.half * 0.5;
    return {
      ip_number: r.staff.esiNo ?? '', name: r.staff.name, days_paid: days,
      wages: r2(r.grossWages), employee_esi_0_75: r2(r.grossWages * 0.0075),
      employer_esi_3_25: r2(r.grossWages * 0.0325),
      above_ceiling: r.grossWages > 21000 ? 'yes (21,000 ceiling check karein)' : '',
    };
  });
  return { rows: out, warnings };
}

/** Bank disbursement file rows (generic NEFT format). */
export function bankFileRows(rows: { staff: Staff; amount: number }[]): { rows: Record<string, any>[]; warnings: string[] } {
  const warnings: string[] = [];
  const out = rows.filter((r) => r.amount > 0).map((r) => {
    if (!r.staff.bankAccount || !r.staff.bankIfsc) warnings.push(`${r.staff.name}: bank account/IFSC nahi hai`);
    return {
      beneficiary_name: r.staff.name, account_no: r.staff.bankAccount ?? '',
      ifsc: r.staff.bankIfsc ?? '', amount: r2(r.amount), narration: 'Salary',
    };
  });
  return { rows: out, warnings };
}

/* ── Leave ──────────────────────────────────────────────────────── */

/** Leave ke din (inclusive), ISO date strings se. */
export function leaveDays(from: string, to: string): string[] {
  const out: string[] = [];
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return out;
  const d = new Date(Date.UTC(fy, fm - 1, fd));
  const end = new Date(Date.UTC(ty, tm - 1, td));
  while (d <= end && out.length < 62) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** Approved leave ke liye attendance rows — payroll me ye din
 * 'leave' ginayenge (salary units me 0). */
export function leaveAttendanceRows(req: LeaveRequest): Omit<Attendance, 'id'>[] {
  return leaveDays(req.from, req.to).map((date) => ({
    staffId: req.staffId, staffName: req.staffName, date,
    minutes: 0, status: 'leave' as const, note: `Leave approved (${req.type})`,
  }));
}

export { daysIn as daysInMonth };
