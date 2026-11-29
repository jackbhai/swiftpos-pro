import { useMemo, useState } from 'react';
import { Plus, Trash2, LogIn, LogOut, Shield, Clock, Pencil, Wallet, CheckCircle2 } from 'lucide-react';
import { useStaff, useShifts, useSales, useWorkerLedger, useAttendance, usePayroll } from '@/hooks/useData';
import { db, uid, logActivity } from '@/db/db';
import { money, moneyShort, dt, num } from '@/lib/format';
import { Card, Stat, Modal, Field, Input, Select, Empty, Badge, Toggle } from '@/components/ui';
import { useSession } from '@/store/session';
import { useSettings, useShop } from '@/store/settings';
import { toast } from '@/store/ui';
import {
  workerServiceOn, workerTerm, workerPeriodStats, salaryEarnedForMonth,
  attendanceSummary, recordWorkerEntry, markWorkerPaid,
} from '@/lib/workers';
import type { PayrollRule, Shift, Staff, WorkerLedgerEntry } from '@/db/types';

const monthKeyOf = (ts: number) => new Date(ts).toISOString().slice(0, 7);
const monthRange = (mk: string) => ({
  from: new Date(mk + '-01T00:00:00').getTime(),
  to: new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0, 23, 59, 59, 999).getTime(),
});

export default function StaffPage() {
  const staff = useStaff() || [];
  const shifts = useShifts() || [];
  const sales = useSales() || [];
  const ledger = useWorkerLedger() || [];
  const attendance = useAttendance() || [];
  const rules = usePayroll() || [];
  const session = useSession();
  const s = useSettings();
  const { system } = useShop();
  const workerOn = workerServiceOn(s, system.id);
  const term = workerTerm(system.id);

  const [editing, setEditing] = useState<Staff | null>(null);
  const [adding, setAdding] = useState(false);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [cash, setCash] = useState('');
  const [month, setMonth] = useState(monthKeyOf(Date.now()));
  const [detailFor, setDetailFor] = useState<Staff | null>(null);

  const activeShift = shifts.find((x: Shift) => !x.closedAt);
  const shiftSales = activeShift ? sales.filter((x: any) => x.ts >= activeShift.openedAt) : [];
  const shiftCash = shiftSales.filter((x: any) => x.payMode === 'cash').reduce((t: number, x: any) => t + x.total, 0);

  const openShift = async () => {
    const id = uid('sh_');
    await db.shifts.add({ id, staffId: session.staff?.id, staffName: session.staff?.name, openedAt: Date.now(), openingCash: +cash || 0 });
    session.setShift(id); await logActivity('shift', `Shift opened with ${money(+cash || 0, s.currency)}`);
    toast('Shift opened'); setShiftOpen(false); setCash('');
  };

  const closeShift = async () => {
    if (!activeShift) return;
    const expected = activeShift.openingCash + shiftCash;
    await db.shifts.update(activeShift.id, { closedAt: Date.now(), closingCash: +cash || expected, expected, variance: (+cash || expected) - expected });
    session.setShift(undefined); await logActivity('shift', `Shift closed · expected ${money(expected, s.currency)}`);
    toast('Shift closed'); setShiftOpen(false); setCash('');
  };

  const range = monthRange(month);
  const report = useMemo(() => staff.map((w: Staff) => {
    const stats = workerPeriodStats(ledger as WorkerLedgerEntry[], w.id, range.from, range.to);
    const rule = rules.find((r: PayrollRule) => r.staffId === w.id);
    const salary = salaryEarnedForMonth(rule, attendance, w.id, month);
    return { w, stats, salary, payable: +(salary + stats.commissionDue).toFixed(2) };
  }), [staff, ledger, rules, attendance, month, range.from, range.to]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Team members" value={num(staff.length)} icon={<Shield size={16} />} />
        <Stat label="Signed in as" value={session.staff?.name ?? 'Nobody'} />
        <Stat label="Active shift" value={activeShift ? 'Open' : 'Closed'} tone={activeShift ? 'ok' : 'warn'} icon={<Clock size={16} />} />
        <Stat label="Cash in drawer" value={moneyShort(activeShift ? activeShift.openingCash + shiftCash : 0, s.currency)} />
      </div>

      <Card className="space-y-2">
        <Toggle checked={s.enforceRoles} onChange={(v) => s.set({ enforceRoles: v })}
          label="Role Restrictions ON karo (Cashier/Manager ki pabandiyan)"
          hint="Default OFF — Freedom First: koi rok-tok nahi, har staff sab kuch kar sakta hai. ON karne par hi role ke hisaab se pages band honge, cashier ka refund band hoga aur discount seema (Cashier 10%, Manager 50%) lagu hogi. Pabandi sirf aage ke login par asar karti hai." />
      </Card>

      <Card className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-bold text-ink">Team</p>
        <button className="btn-primary ml-auto" onClick={() => setAdding(true)}><Plus size={16} /> Add staff</button>
        <button className="btn-soft" onClick={() => setShiftOpen(true)}>{activeShift ? <><LogOut size={15} /> Close shift</> : <><LogIn size={15} /> Open shift</>}</button>
      </Card>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {staff.map((m: Staff) => (
          <Card key={m.id} className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/15 text-sm font-bold text-brand">{m.name[0]}</span>
            <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(m)}>
              <p className="truncate text-sm font-bold text-ink">{m.name}</p>
              <p className="truncate text-[11px] text-ink3">
                {m.skill || m.role}{m.phone ? ` · ${m.phone}` : ''} · PIN ••••{m.commissionPct ? ` · ${m.commissionPct}% commission` : ''}
                {m.shiftIn ? ` · ${m.shiftIn}–${m.shiftOut ?? ''}` : ''}
              </p>
            </button>
            {!m.active && <Badge tone="muted">inactive</Badge>}
            {session.staff?.id === m.id ? <Badge tone="ok">signed in</Badge> :
              <button className="chip" onClick={() => { session.login(m); toast(`Signed in as ${m.name}`); }}>Sign in</button>}
            <button className="text-ink3 hover:text-brand" onClick={() => setEditing(m)} title="Edit profile"><Pencil size={14} /></button>
            <button className="text-ink3 hover:text-bad" onClick={async () => { await db.staff.delete(m.id); toast('Removed'); }}><Trash2 size={14} /></button>
          </Card>
        ))}
      </div>

      {workerOn && (
        <Card pad={false}>
          <div className="flex flex-wrap items-center gap-2 p-3 pb-2">
            <div>
              <p className="text-sm font-bold text-ink">{term} report</p>
              <p className="text-[11px] text-ink3">Services, commission, advance aur payout — worker ledger se live</p>
            </div>
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="ml-auto h-9 w-44" />
          </div>
          {staff.length === 0 ? <Empty title="No staff yet" sub="Upar se team member add karein — wahi service worker bhi hai." /> : (
            <div className="divide-y divide-line">
              {report.map(({ w, stats, salary, payable }) => (
                <div key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-xs">
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink">{w.name}{w.skill ? <span className="font-normal text-ink3"> · {w.skill}</span> : ''}</span>
                  <span className="font-mono text-ink3">services {money(stats.servicesTotal, s.currency)}</span>
                  <span className="font-mono text-ink3">comm {money(stats.commission, s.currency)}</span>
                  <span className="font-mono text-ink3">salary {money(salary, s.currency)}</span>
                  <span className="w-28 text-right font-mono font-bold text-ink">due {money(payable, s.currency)}</span>
                  <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => setDetailFor(w)}>Detail</button>
                  <button
                    className="btn-ghost px-2 py-1 text-[11px]"
                    disabled={stats.commissionDue <= 0}
                    onClick={async () => {
                      const paid = await markWorkerPaid(w, ledger as WorkerLedgerEntry[], range.from, range.to, month);
                      toast(paid > 0 ? `${w.name} ko ${money(paid, s.currency)} commission payout ho gaya` : 'Koi commission due nahi hai');
                    }}
                  ><CheckCircle2 size={12} className="mr-1 inline" />Mark paid</button>
                </div>
              ))}
            </div>
          )}
          <p className="border-t border-line px-3 py-2 text-[11px] text-ink3">
            Mark paid sirf commission due settle karta hai (advance ghata kar). Salary Attendance → Payroll payslip se jaati hai; “due” me dono ka yog dikhaya gaya hai.
          </p>
        </Card>
      )}

      <Card pad={false}>
        <p className="label p-3 pb-0">Shift history</p>
        {shifts.length === 0 ? <Empty title="No shifts recorded" /> : (
          <div className="divide-y divide-line">
            {shifts.slice(0, 20).map((x: Shift) => (
              <div key={x.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                <span className="flex-1 text-ink">{x.staffName ?? 'Staff'} · {dt(x.openedAt)}</span>
                <span className="text-ink3">open {money(x.openingCash, s.currency)}</span>
                {x.closedAt ? <>
                  <span className="text-ink3">close {money(x.closingCash ?? 0, s.currency)}</span>
                  <Badge tone={Math.abs(x.variance ?? 0) < 1 ? 'ok' : 'bad'}>{(x.variance ?? 0) >= 0 ? '+' : ''}{money(x.variance ?? 0, s.currency)}</Badge>
                </> : <Badge tone="warn">running</Badge>}
              </div>
            ))}
          </div>
        )}
      </Card>

      {(adding || editing) && (
        <StaffForm
          key={editing?.id ?? 'new'}
          staff={editing}
          rule={editing ? rules.find((r: PayrollRule) => r.staffId === editing.id) : undefined}
          workerOn={workerOn}
          term={term}
          onClose={() => { setAdding(false); setEditing(null); }}
        />
      )}

      <Modal open={shiftOpen} onClose={() => setShiftOpen(false)} title={activeShift ? 'Close shift' : 'Open shift'}
        footer={<button className="btn-primary w-full" onClick={activeShift ? closeShift : openShift}>{activeShift ? 'Close & reconcile' : 'Open shift'}</button>}>
        {activeShift && (
          <div className="mb-3 space-y-1 rounded-xl border border-line bg-surface2/50 p-3 text-xs">
            <div className="flex justify-between"><span className="text-ink3">Opening cash</span><span className="font-mono text-ink">{money(activeShift.openingCash, s.currency)}</span></div>
            <div className="flex justify-between"><span className="text-ink3">Cash sales</span><span className="font-mono text-ink">{money(shiftCash, s.currency)}</span></div>
            <div className="flex justify-between font-bold"><span className="text-ink3">Expected drawer</span><span className="font-mono text-brand">{money(activeShift.openingCash + shiftCash, s.currency)}</span></div>
            <div className="flex justify-between"><span className="text-ink3">Bills in shift</span><span className="font-mono text-ink">{shiftSales.length}</span></div>
          </div>
        )}
        <Field label={activeShift ? 'Counted cash' : 'Opening float'}><Input inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} autoFocus /></Field>
      </Modal>

      {detailFor && (
        <WorkerDetail
          worker={detailFor}
          ledger={ledger as WorkerLedgerEntry[]}
          attendance={attendance}
          rule={rules.find((r: PayrollRule) => r.staffId === detailFor.id)}
          term={term}
          onClose={() => setDetailFor(null)}
        />
      )}
    </div>
  );
}

function StaffForm({ staff, rule, workerOn, term, onClose }: {
  staff: Staff | null; rule?: PayrollRule; workerOn: boolean; term: string; onClose: () => void;
}) {
  const [f, setF] = useState({
    name: staff?.name ?? '', pin: staff?.pin ?? '', role: staff?.role ?? 'cashier',
    commissionPct: String(staff?.commissionPct ?? rule?.commissionPct ?? 0),
    phone: staff?.phone ?? '', skill: staff?.skill ?? '',
    shiftIn: staff?.shiftIn ?? '', shiftOut: staff?.shiftOut ?? '',
    joinedAt: staff?.joinedAt ?? '', notes: staff?.notes ?? '',
    monthlySalary: String(rule?.monthlySalary ?? 0),
    active: staff?.active ?? true,
  });
  const up = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    if (!f.name.trim() || f.pin.length < 4) return toast('Name and 4-digit PIN required', 'err');
    const rec: Staff = {
      id: staff?.id ?? uid('st_'), name: f.name.trim(), pin: f.pin, role: f.role as Staff['role'],
      active: f.active, commissionPct: +f.commissionPct || 0, createdAt: staff?.createdAt ?? Date.now(),
      phone: f.phone || undefined, skill: f.skill || undefined,
      shiftIn: f.shiftIn || undefined, shiftOut: f.shiftOut || undefined,
      joinedAt: f.joinedAt || undefined, notes: f.notes || undefined,
    };
    await db.staff.put(rec);
    // Salary + commission rule lives in the payroll table (Attendance uses it too).
    await db.payroll.put({
      id: rule?.id ?? uid('pr_'), staffId: rec.id,
      monthlySalary: +f.monthlySalary || 0, hourlyRate: rule?.hourlyRate ?? 0,
      commissionPct: +f.commissionPct || 0, paidTill: rule?.paidTill, note: rule?.note,
    });
    toast(staff ? 'Profile updated' : 'Staff added');
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={staff ? `${staff.name} — profile` : 'Add staff'} wide
      footer={<button className="btn-primary w-full" onClick={save}>{staff ? 'Save profile' : 'Add'}</button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name"><Input value={f.name} onChange={(e) => up('name', e.target.value)} autoFocus /></Field>
        <Field label="4-digit PIN"><Input inputMode="numeric" maxLength={4} value={f.pin} onChange={(e) => up('pin', e.target.value)} /></Field>
        <Field label="Login role" hint={f.role === 'owner' ? 'Sab kuch — settings, reports, integrations, refund.' : f.role === 'manager' ? 'Reports + billing; integrations nahi; discount 50% tak.' : 'Sirf billing screens; refund nahi; discount 10% tak.'}><Select value={f.role} onChange={(e) => up('role', e.target.value)}><option value="cashier">Cashier</option><option value="manager">Manager</option><option value="owner">Owner</option></Select></Field>
        <Field label="Phone"><Input inputMode="tel" value={f.phone} onChange={(e) => up('phone', e.target.value)} /></Field>
        {workerOn && (<>
          <Field label={`${term} skill / role`} hint="e.g. Senior Stylist, AC Specialist"><Input value={f.skill} onChange={(e) => up('skill', e.target.value)} /></Field>
          <Field label="Joining date"><Input type="date" value={f.joinedAt} onChange={(e) => up('joinedAt', e.target.value)} /></Field>
          <Field label="Shift in"><Input type="time" value={f.shiftIn} onChange={(e) => up('shiftIn', e.target.value)} /></Field>
          <Field label="Shift out"><Input type="time" value={f.shiftOut} onChange={(e) => up('shiftOut', e.target.value)} /></Field>
          <Field label="Monthly salary"><Input inputMode="decimal" value={f.monthlySalary} onChange={(e) => up('monthlySalary', e.target.value)} /></Field>
          <Field label="Commission % (default)" hint="Per-service override product par lagta hai"><Input inputMode="decimal" value={f.commissionPct} onChange={(e) => up('commissionPct', e.target.value)} /></Field>
          <Field label="Notes" className="sm:col-span-2"><Input value={f.notes} onChange={(e) => up('notes', e.target.value)} /></Field>
        </>)}
        {!workerOn && <Field label="Commission %"><Input inputMode="decimal" value={f.commissionPct} onChange={(e) => up('commissionPct', e.target.value)} /></Field>}
        <label className="flex items-center gap-2 text-xs font-bold text-ink2">
          <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={f.active} onChange={(e) => up('active', e.target.checked)} />
          Active (POS worker list me dikhega)
        </label>
      </div>
    </Modal>
  );
}

function WorkerDetail({ worker, ledger, attendance, rule, term, onClose }: {
  worker: Staff; ledger: WorkerLedgerEntry[]; attendance: any[]; rule?: PayrollRule; term: string; onClose: () => void;
}) {
  const s = useSettings();
  const todayStr = new Date().toISOString().slice(0, 10);
  const [preset, setPreset] = useState<'today' | 'month' | 'custom'>('month');
  const [fromD, setFromD] = useState(todayStr.slice(0, 7) + '-01');
  const [toD, setToD] = useState(todayStr);
  const [advAmt, setAdvAmt] = useState('');
  const [advOpen, setAdvOpen] = useState(false);

  const from = preset === 'today' ? new Date(todayStr + 'T00:00:00').getTime()
    : preset === 'month' ? new Date(todayStr.slice(0, 7) + '-01T00:00:00').getTime()
    : new Date(fromD + 'T00:00:00').getTime();
  const to = preset === 'today' || preset === 'month'
    ? new Date(todayStr + 'T23:59:59').getTime()
    : new Date(toD + 'T23:59:59').getTime();
  const fromStr = new Date(from).toISOString().slice(0, 10);
  const toStr = new Date(to).toISOString().slice(0, 10);

  const stats = workerPeriodStats(ledger, worker.id, from, to);
  const att = attendanceSummary(attendance, worker.id, fromStr, toStr);
  const salary = salaryEarnedForMonth(rule, attendance, worker.id, toStr.slice(0, 7));
  const history = ledger.filter((e) => e.workerId === worker.id && e.type === 'commission' && e.ts >= from && e.ts <= to);

  return (
    <Modal open onClose={onClose} title={`${worker.name} — ${term} detail`} wide
      footer={
        <div className="flex gap-2">
          <button className="btn-soft flex-1" onClick={() => setAdvOpen(true)}><Wallet size={14} className="mr-1 inline" />Advance do</button>
          <button
            className="btn-primary flex-1" disabled={stats.commissionDue <= 0}
            onClick={async () => {
              const paid = await markWorkerPaid(worker, ledger, from, to, toStr.slice(0, 7));
              toast(paid > 0 ? `${money(paid, s.currency)} payout ho gaya` : 'Koi due nahi hai');
              onClose();
            }}
          ><CheckCircle2 size={14} className="mr-1 inline" />Mark paid · {money(stats.commissionDue, s.currency)}</button>
        </div>
      }>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(['today', 'month', 'custom'] as const).map((p) => (
          <button key={p} className={`chip ${preset === p ? 'chip-on' : ''}`} onClick={() => setPreset(p)}>
            {p === 'today' ? 'Aaj' : p === 'month' ? 'Is mahina' : 'Custom range'}
          </button>
        ))}
        {preset === 'custom' && (
          <span className="flex items-center gap-1.5">
            <Input type="date" value={fromD} onChange={(e) => setFromD(e.target.value)} className="h-8 w-36" />
            <span className="text-ink3">→</span>
            <Input type="date" value={toD} onChange={(e) => setToD(e.target.value)} className="h-8 w-36" />
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Mini label="Services total" value={money(stats.servicesTotal, s.currency)} />
        <Mini label="Services / customers" value={`${stats.servicesCount} / ${stats.customersServed}`} />
        <Mini label="Commission" value={money(stats.commission, s.currency)} />
        <Mini label="Advance liya" value={money(stats.advances, s.currency)} />
        <Mini label="Salary earned (mahina)" value={money(salary, s.currency)} />
        <Mini label="Commission due" value={money(stats.commissionDue, s.currency)} />
        <Mini label="Attendance" value={`${att.present} present · ${att.half} half`} />
        <Mini label="Hours (period)" value={String(att.hours)} />
      </div>
      <p className="mt-2 text-[11px] text-ink3">
        Kul payable (is period): <b className="text-ink">{money(+(salary + stats.commissionDue).toFixed(2), s.currency)}</b>
        {' '}= salary earned + commission − advance − payout. Attendance wahi hai jo Attendance page par dikhti hai.
      </p>

      <p className="label mt-4">History — kis customer ko, kaunsi service</p>
      {history.length === 0 ? <Empty title="Is period me koi service nahi" /> : (
        <div className="divide-y divide-line rounded-xl border border-line">
          {history.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-x-2 px-3 py-2 text-xs">
              <span className="text-ink3">{dt(e.ts)}</span>
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{e.serviceName}</span>
              <span className="text-ink3">{e.customerName ?? 'Walk-in'}</span>
              <span className="font-mono text-ink3">{money(e.lineAmount ?? 0, s.currency)} × {e.pct}%</span>
              <span className="font-mono font-bold text-brand">{money(e.amount, s.currency)}</span>
            </div>
          ))}
        </div>
      )}

      {advOpen && (
        <div className="mt-4 rounded-xl border border-warn/40 bg-warn/10 p-3">
          <p className="text-xs font-bold text-ink">Advance — {worker.name}</p>
          <div className="mt-2 flex gap-2">
            <Input inputMode="decimal" value={advAmt} onChange={(e) => setAdvAmt(e.target.value)} placeholder="Amount ₹" autoFocus />
            <button className="btn-primary px-4" onClick={async () => {
              const amt = +advAmt || 0;
              if (!(amt > 0)) return toast('Amount sahi likhein', 'err');
              await recordWorkerEntry({ workerId: worker.id, workerName: worker.name, type: 'advance', amount: amt, note: 'Advance diya' });
              toast(`${money(amt, s.currency)} advance record ho gaya`);
              setAdvOpen(false); setAdvAmt('');
            }}>Record</button>
            <button className="btn-ghost px-3" onClick={() => setAdvOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

const Mini = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-lg border border-line bg-surface2/50 px-2 py-1.5">
    <p className="text-[10px] uppercase tracking-wider text-ink3">{label}</p>
    <p className="truncate text-xs font-bold text-ink">{value}</p>
  </div>
);
