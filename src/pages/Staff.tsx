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
import { fnfStatement } from '@/lib/hr';
import { hashPin, isHashedPin, verifyPin } from '@/lib/pin';
import { printHTML } from '@/lib/receipt';
import { useT, tf } from '@/lib/i18n';
import type { PayrollRule, Shift, Staff, WorkerLedgerEntry } from '@/db/types';

const monthKeyOf = (ts: number) => new Date(ts).toISOString().slice(0, 7);
const monthRange = (mk: string) => ({
  from: new Date(mk + '-01T00:00:00').getTime(),
  to: new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0, 23, 59, 59, 999).getTime(),
});

export default function StaffPage() {
  const tt = useT();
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
  const [loginTarget, setLoginTarget] = useState<Staff | null>(null);
  const [loginPin, setLoginPin] = useState('');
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
    toast(tt('Shift opened')); setShiftOpen(false); setCash('');
  };

  const closeShift = async () => {
    if (!activeShift) return;
    const expected = activeShift.openingCash + shiftCash;
    await db.shifts.update(activeShift.id, { closedAt: Date.now(), closingCash: +cash || expected, expected, variance: (+cash || expected) - expected });
    session.setShift(undefined); await logActivity('shift', `Shift closed · expected ${money(expected, s.currency)}`);
    toast(tt('Shift closed')); setShiftOpen(false); setCash('');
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
        <Stat label={tt('Team members')} value={num(staff.length)} icon={<Shield size={16} />} />
        <Stat label={tt('Signed in as')} value={session.staff?.name ?? tt('Nobody')} />
        <Stat label={tt('Active shift')} value={activeShift ? tt('Open') : tt('Closed')} tone={activeShift ? 'ok' : 'warn'} icon={<Clock size={16} />} />
        <Stat label={tt('Cash in drawer')} value={moneyShort(activeShift ? activeShift.openingCash + shiftCash : 0, s.currency)} />
      </div>

      <Card className="space-y-2">
        <Toggle checked={s.enforceRoles} onChange={(v) => s.set({ enforceRoles: v })}
          label={tt('Role Restrictions ON karo (Cashier/Manager ki pabandiyan)')}
          hint={tt('Default OFF — Freedom First: koi rok-tok nahi, har staff sab kuch kar sakta hai. ON karne par hi role ke hisaab se pages band honge, cashier ka refund band hoga aur discount seema (Cashier 10%, Manager 50%) lagu hogi. Pabandi sirf aage ke login par asar karti hai.')} />
      </Card>

      <Card className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-bold text-ink">{tt('Team')}</p>
        <button className="btn-primary ml-auto" onClick={() => setAdding(true)}><Plus size={16} /> {tt('Add staff')}</button>
        <button className="btn-soft" onClick={() => setShiftOpen(true)}>{activeShift ? <><LogOut size={15} /> {tt('Close shift')}</> : <><LogIn size={15} /> {tt('Open shift')}</>}</button>
      </Card>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {staff.map((m: Staff) => (
          <Card key={m.id} className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/15 text-sm font-bold text-brand">{m.name[0]}</span>
            <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(m)}>
              <p className="truncate text-sm font-bold text-ink">{m.name}</p>
              <p className="truncate text-[11px] text-ink3">
                {m.skill || m.role}{m.phone ? ` · ${m.phone}` : ''}{tt(' · PIN ••••')}{m.commissionPct ? tf(' · {pct}% commission', { pct: m.commissionPct }) : ''}
                {m.shiftIn ? ` · ${m.shiftIn}–${m.shiftOut ?? ''}` : ''}
              </p>
            </button>
            {!m.active && <Badge tone="muted">{tt('inactive')}</Badge>}
            {session.staff?.id === m.id ? <Badge tone="ok">{tt('signed in')}</Badge> :
              <button className="chip" onClick={() => {
                if (!m.pin) { session.login(m); toast(tf('Signed in as {name}', { name: m.name })); return; }
                setLoginTarget(m); setLoginPin('');
              }}>{tt('Sign in')}</button>}
            <button className="text-ink3 hover:text-brand" onClick={() => setEditing(m)} title={tt('Edit profile')}><Pencil size={14} /></button>
            <button className="text-ink3 hover:text-bad" onClick={async () => { await db.staff.delete(m.id); toast(tt('Removed')); }}><Trash2 size={14} /></button>
          </Card>
        ))}
      </div>

      {workerOn && (
        <Card pad={false}>
          <div className="flex flex-wrap items-center gap-2 p-3 pb-2">
            <div>
              <p className="text-sm font-bold text-ink">{tf('{term} report', { term })}</p>
              <p className="text-[11px] text-ink3">{tt('Services, commission, advance aur payout — worker ledger se live')}</p>
            </div>
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="ml-auto h-9 w-44" />
          </div>
          {staff.length === 0 ? <Empty title={tt('No staff yet')} sub={tt('Upar se team member add karein — wahi service worker bhi hai.')} /> : (
            <div className="divide-y divide-line">
              {report.map(({ w, stats, salary, payable }) => (
                <div key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-xs">
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink">{w.name}{w.skill ? <span className="font-normal text-ink3"> · {w.skill}</span> : ''}</span>
                  <span className="font-mono text-ink3">{tf('services {amount}', { amount: money(stats.servicesTotal, s.currency) })}</span>
                  <span className="font-mono text-ink3">{tf('comm {amount}', { amount: money(stats.commission, s.currency) })}</span>
                  <span className="font-mono text-ink3">{tf('salary {amount}', { amount: money(salary, s.currency) })}</span>
                  <span className="w-28 text-right font-mono font-bold text-ink">{tf('due {amount}', { amount: money(payable, s.currency) })}</span>
                  <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => setDetailFor(w)}>{tt('Detail')}</button>
                  <button
                    className="btn-ghost px-2 py-1 text-[11px]"
                    disabled={stats.commissionDue <= 0}
                    onClick={async () => {
                      const paid = await markWorkerPaid(w, ledger as WorkerLedgerEntry[], range.from, range.to, month);
                      toast(paid > 0 ? tf('{name} ko {amount} commission payout ho gaya', { name: w.name, amount: money(paid, s.currency) }) : tt('Koi commission due nahi hai'));
                    }}
                  ><CheckCircle2 size={12} className="mr-1 inline" />{tt('Mark paid')}</button>
                </div>
              ))}
            </div>
          )}
          <p className="border-t border-line px-3 py-2 text-[11px] text-ink3">
            {tt('Mark paid sirf commission due settle karta hai (advance ghata kar). Salary Attendance → Payroll payslip se jaati hai; "due" me dono ka yog dikhaya gaya hai.')}
          </p>
        </Card>
      )}

      <Card pad={false}>
        <p className="label p-3 pb-0">{tt('Shift history')}</p>
        {shifts.length === 0 ? <Empty title={tt('No shifts recorded')} /> : (
          <div className="divide-y divide-line">
            {shifts.slice(0, 20).map((x: Shift) => (
              <div key={x.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                <span className="flex-1 text-ink">{x.staffName ?? tt('Staff')} · {dt(x.openedAt)}</span>
                <span className="text-ink3">{tf('open {amount}', { amount: money(x.openingCash, s.currency) })}</span>
                {x.closedAt ? <>
                  <span className="text-ink3">{tf('close {amount}', { amount: money(x.closingCash ?? 0, s.currency) })}</span>
                  <Badge tone={Math.abs(x.variance ?? 0) < 1 ? 'ok' : 'bad'}>{(x.variance ?? 0) >= 0 ? '+' : ''}{money(x.variance ?? 0, s.currency)}</Badge>
                </> : <Badge tone="warn">{tt('running')}</Badge>}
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

      <Modal open={shiftOpen} onClose={() => setShiftOpen(false)} title={activeShift ? tt('Close shift') : tt('Open shift')}
        footer={<button className="btn-primary w-full" onClick={activeShift ? closeShift : openShift}>{activeShift ? tt('Close & reconcile') : tt('Open shift')}</button>}>
        {activeShift && (
          <div className="mb-3 space-y-1 rounded-xl border border-line bg-surface2/50 p-3 text-xs">
            <div className="flex justify-between"><span className="text-ink3">{tt('Opening cash')}</span><span className="font-mono text-ink">{money(activeShift.openingCash, s.currency)}</span></div>
            <div className="flex justify-between"><span className="text-ink3">{tt('Cash sales')}</span><span className="font-mono text-ink">{money(shiftCash, s.currency)}</span></div>
            <div className="flex justify-between font-bold"><span className="text-ink3">{tt('Expected drawer')}</span><span className="font-mono text-brand">{money(activeShift.openingCash + shiftCash, s.currency)}</span></div>
            <div className="flex justify-between"><span className="text-ink3">{tt('Bills in shift')}</span><span className="font-mono text-ink">{shiftSales.length}</span></div>
          </div>
        )}
        <Field label={activeShift ? tt('Counted cash') : tt('Opening float')}><Input inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} autoFocus /></Field>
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
      {loginTarget && (
        <Modal open onClose={() => setLoginTarget(null)} title={`${tt('Sign in')} · ${loginTarget.name}`}
          footer={
            <button className="btn-primary w-full py-2.5" onClick={() => {
              const res = verifyPin(loginPin, loginTarget.pin);
              if (!res.ok) return toast(tt('Wrong PIN'), 'err');
              if (res.legacy) db.staff.update(loginTarget.id, { pin: hashPin(loginPin, loginTarget.id) }).catch(() => {});
              session.login(loginTarget);
              toast(tf('Signed in as {name}', { name: loginTarget.name }));
              setLoginTarget(null);
            }}>{tt('Sign in')}</button>
          }>
          <Field label={tt('Enter your PIN to unlock')}>
            <Input type="password" inputMode="numeric" maxLength={6} autoFocus value={loginPin}
              onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const res = verifyPin(loginPin, loginTarget.pin);
                  if (!res.ok) return toast(tt('Wrong PIN'), 'err');
                  if (res.legacy) db.staff.update(loginTarget.id, { pin: hashPin(loginPin, loginTarget.id) }).catch(() => {});
                  session.login(loginTarget);
                  toast(tf('Signed in as {name}', { name: loginTarget.name }));
                  setLoginTarget(null);
                }
              }}
              placeholder="••••" />
          </Field>
        </Modal>
      )}
    </div>
  );
}

function StaffForm({ staff, rule, workerOn, term, onClose }: {
  staff: Staff | null; rule?: PayrollRule; workerOn: boolean; term: string; onClose: () => void;
}) {
  const [f, setF] = useState({
    // PIN ab hash me rehta hai — form me purana PIN dikh hi nahi sakta.
    // Khali rakha to purana PIN (hash) jaisa hai waisa rahega.
    name: staff?.name ?? '', pin: '', role: staff?.role ?? 'cashier',
    commissionPct: String(staff?.commissionPct ?? rule?.commissionPct ?? 0),
    phone: staff?.phone ?? '', skill: staff?.skill ?? '',
    shiftIn: staff?.shiftIn ?? '', shiftOut: staff?.shiftOut ?? '',
    joinedAt: staff?.joinedAt ?? '', notes: staff?.notes ?? '',
    monthlySalary: String(rule?.monthlySalary ?? 0),
    uan: staff?.uan ?? '', esiNo: staff?.esiNo ?? '',
    bankAccount: staff?.bankAccount ?? '', bankIfsc: staff?.bankIfsc ?? '',
    active: staff?.active ?? true,
  });
  const tt = useT();
  const up = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return; // double-tap = duplicate staff (owner bug class)
    if (!f.name.trim()) return toast(tt('Name required'), 'err');
    if (!staff && f.pin.length < 4) return toast(tt('Naye staff ke liye 4–6 digit PIN required'), 'err');
    if (staff && f.pin && f.pin.length < 4) return toast(tt('PIN kam se kam 4 digit ka rakho'), 'err');
    const recId = staff?.id ?? uid('st_');
    // Naya PIN likha to hash bankar jayega; purana plain pada ho to use
    // bhi isi save par hash me badal do (value pata hai, login nahi chahiye).
    const pinStored = f.pin
      ? hashPin(f.pin, recId)
      : staff
        ? (isHashedPin(staff.pin) ? staff.pin : hashPin(staff.pin, recId))
        : '';
    const rec: Staff = {
      id: recId, name: f.name.trim(), pin: pinStored, role: f.role as Staff['role'],
      active: f.active, commissionPct: +f.commissionPct || 0, createdAt: staff?.createdAt ?? Date.now(),
      phone: f.phone || undefined, skill: f.skill || undefined,
      shiftIn: f.shiftIn || undefined, shiftOut: f.shiftOut || undefined,
      joinedAt: f.joinedAt || undefined, notes: f.notes || undefined,
      uan: f.uan || undefined, esiNo: f.esiNo || undefined,
      bankAccount: f.bankAccount || undefined, bankIfsc: f.bankIfsc || undefined,
      fnfAt: staff?.fnfAt, fnfNote: staff?.fnfNote,
    };
    setBusy(true);
    try {
      await db.staff.put(rec);
      // Salary + commission rule lives in the payroll table (Attendance uses it too).
      await db.payroll.put({
        id: rule?.id ?? uid('pr_'), staffId: rec.id,
        monthlySalary: +f.monthlySalary || 0, hourlyRate: rule?.hourlyRate ?? 0,
        commissionPct: +f.commissionPct || 0, paidTill: rule?.paidTill, note: rule?.note,
      });
      toast(staff ? tt('Profile updated') : tt('✓ Staff jud gaya'));
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={staff ? tf('{name} — profile', { name: staff.name }) : tt('Add staff')} wide
      footer={<button className="btn-primary w-full" disabled={busy} onClick={save}>{busy ? tt('Saving…') : staff ? tt('Save profile') : tt('Add')}</button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tt('Name')}><Input value={f.name} onChange={(e) => up('name', e.target.value)} autoFocus /></Field>
        <Field label={staff ? tt('PIN badlo (4–6 digit)') : tt('PIN (4–6 digit)')} hint={staff ? tt('Khali chhodo = purana PIN rahega. PIN surakshit hash me save hota hai.') : tt('PIN surakshit hash me save hota hai')}><Input inputMode="numeric" maxLength={6} value={f.pin} onChange={(e) => up('pin', e.target.value.replace(/\D/g, ''))} placeholder={staff ? '••••' : ''} /></Field>
        <Field label={tt('Login role')} hint={f.role === 'owner' ? tt('Sab kuch — settings, reports, integrations, refund.') : f.role === 'manager' ? tt('Reports + billing; integrations nahi; discount 50% tak.') : tt('Sirf billing screens; refund nahi; discount 10% tak.')}><Select value={f.role} onChange={(e) => up('role', e.target.value)}><option value="cashier">{tt('Cashier')}</option><option value="manager">{tt('Manager')}</option><option value="owner">{tt('Owner')}</option></Select></Field>
        <Field label={tt('Phone')}><Input inputMode="tel" value={f.phone} onChange={(e) => up('phone', e.target.value)} /></Field>
        {workerOn && (<>
          <Field label={tf('{term} skill / role', { term })} hint={tt('e.g. Senior Stylist, AC Specialist')}><Input value={f.skill} onChange={(e) => up('skill', e.target.value)} /></Field>
          <Field label={tt('Joining date')}><Input type="date" value={f.joinedAt} onChange={(e) => up('joinedAt', e.target.value)} /></Field>
          <Field label={tt('Shift in')}><Input type="time" value={f.shiftIn} onChange={(e) => up('shiftIn', e.target.value)} /></Field>
          <Field label={tt('Shift out')}><Input type="time" value={f.shiftOut} onChange={(e) => up('shiftOut', e.target.value)} /></Field>
          <Field label={tt('Monthly salary')}><Input inputMode="decimal" value={f.monthlySalary} onChange={(e) => up('monthlySalary', e.target.value)} /></Field>
          <Field label={tt('Commission % (default)')} hint={tt('Per-service override product par lagta hai')}><Input inputMode="decimal" value={f.commissionPct} onChange={(e) => up('commissionPct', e.target.value)} /></Field>
          <Field label={tt('Notes')} className="sm:col-span-2"><Input value={f.notes} onChange={(e) => up('notes', e.target.value)} /></Field>
        </>)}
        {!workerOn && <Field label={tt('Commission %')}><Input inputMode="decimal" value={f.commissionPct} onChange={(e) => up('commissionPct', e.target.value)} /></Field>}
        <div className="sm:col-span-2">
          <p className="label">{tt('Statutory & bank — PF ECR / ESI / bank file ke liye (na ho to export me warning aayegi, rok nahi)')}</p>
          <div className="mt-1 grid gap-3 sm:grid-cols-2">
            <Field label={tt('UAN (PF)')}><Input value={f.uan} onChange={(e) => up('uan', e.target.value)} placeholder="100xxxxxxxxx" /></Field>
            <Field label={tt('ESI number')}><Input value={f.esiNo} onChange={(e) => up('esiNo', e.target.value)} /></Field>
            <Field label={tt('Bank account no.')}><Input value={f.bankAccount} onChange={(e) => up('bankAccount', e.target.value)} /></Field>
            <Field label={tt('Bank IFSC')}><Input value={f.bankIfsc} onChange={(e) => up('bankIfsc', e.target.value)} placeholder="SBIN0001234" /></Field>
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs font-bold text-ink2">
          <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={f.active} onChange={(e) => up('active', e.target.checked)} />
          {tt('Active (POS worker list me dikhega)')}
        </label>
      </div>
    </Modal>
  );
}

function WorkerDetail({ worker, ledger, attendance, rule, term, onClose }: {
  worker: Staff; ledger: WorkerLedgerEntry[]; attendance: any[]; rule?: PayrollRule; term: string; onClose: () => void;
}) {
  const tt = useT();
  const s = useSettings();
  const todayStr = new Date().toISOString().slice(0, 10);
  const [preset, setPreset] = useState<'today' | 'month' | 'custom'>('month');
  const [fromD, setFromD] = useState(todayStr.slice(0, 7) + '-01');
  const [toD, setToD] = useState(todayStr);
  const [advAmt, setAdvAmt] = useState('');
  const [advEmi, setAdvEmi] = useState('');
  const [advOpen, setAdvOpen] = useState(false);
  const [fnfOpen, setFnfOpen] = useState(false);

  const printFnf = (fnf: ReturnType<typeof fnfStatement>) => printHTML(`<html><head><meta charset="utf-8"><title>Full & Final</title><style>
    body{font-family:system-ui,Arial;padding:24px;color:#111;max-width:620px;margin:auto}
    table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px}td{border:1px solid #ddd;padding:7px}.r{text-align:right}
    .muted{color:#666;font-size:11px}</style></head><body>
    <h2 style="margin:0">${s.shopName || 'Shop'} — Full &amp; Final Statement</h2>
    <p class=muted>${worker.name} (${worker.role}) · ${fnf.monthKey} · ${dt(Date.now())}</p>
    <table>
      <tr><td>Salary due (is mahine tak earned)</td><td class=r>${fnf.salaryDue.toFixed(2)}</td></tr>
      <tr><td>Commission due (kul commission − payouts)</td><td class=r>${fnf.commissionDue.toFixed(2)}</td></tr>
      <tr><td>Advances outstanding (plain + EMI bacha)</td><td class=r>− ${fnf.advancesDue.toFixed(2)}</td></tr>
      <tr><td><b>Net payable</b></td><td class=r><b>${fnf.netPayable.toFixed(2)}</b></td></tr>
    </table>
    <p class=muted>Received by: ______________________ · Date: ____________</p></body></html>`);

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
  // Full & Final: kul commission − kul payouts = commission position;
  // advances (plain + EMI bacha) fnfStatement khud ghatata hai.
  const fnf = useMemo(() => {
    const mine = ledger.filter((e) => e.workerId === worker.id);
    const commAll = mine.filter((e) => e.type === 'commission').reduce((t, e) => t + e.amount, 0);
    const payoutsAll = mine.filter((e) => e.type === 'payout').reduce((t, e) => t + e.amount, 0);
    return fnfStatement({
      staff: worker, monthKey: toStr.slice(0, 7), salaryDue: salary,
      commissionDue: +(commAll - payoutsAll).toFixed(2), entries: ledger,
    });
  }, [ledger, worker, salary, toStr]);
  const history = ledger.filter((e) => e.workerId === worker.id && e.type === 'commission' && e.ts >= from && e.ts <= to);

  return (
    <Modal open onClose={onClose} title={tf('{name} — {term} detail', { name: worker.name, term })} wide
      footer={
        <div className="flex flex-wrap gap-2">
          <button className="btn-soft flex-1" onClick={() => setAdvOpen(true)}><Wallet size={14} className="mr-1 inline" />{tt('Advance do')}</button>
          <button className="btn-ghost flex-1" onClick={() => setFnfOpen(true)}>{tt('Full & Final')}</button>
          <button
            className="btn-primary flex-1" disabled={stats.commissionDue <= 0}
            onClick={async () => {
              const paid = await markWorkerPaid(worker, ledger, from, to, toStr.slice(0, 7));
              toast(paid > 0 ? tf('{amount} payout ho gaya', { amount: money(paid, s.currency) }) : tt('Koi due nahi hai'));
              onClose();
            }}
          ><CheckCircle2 size={14} className="mr-1 inline" />{tf('Mark paid · {amount}', { amount: money(stats.commissionDue, s.currency) })}</button>
        </div>
      }>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(['today', 'month', 'custom'] as const).map((p) => (
          <button key={p} className={`chip ${preset === p ? 'chip-on' : ''}`} onClick={() => setPreset(p)}>
            {p === 'today' ? tt('Aaj') : p === 'month' ? tt('Is mahina') : tt('Custom range')}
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
        <Mini label={tt('Services total')} value={money(stats.servicesTotal, s.currency)} />
        <Mini label={tt('Services / customers')} value={`${stats.servicesCount} / ${stats.customersServed}`} />
        <Mini label={tt('Commission')} value={money(stats.commission, s.currency)} />
        <Mini label={tt('Advance liya')} value={money(stats.advances, s.currency)} />
        <Mini label={tt('Salary earned (mahina)')} value={money(salary, s.currency)} />
        <Mini label={tt('Commission due')} value={money(stats.commissionDue, s.currency)} />
        <Mini label={tt('Attendance')} value={tf('{present} present · {half} half', { present: att.present, half: att.half })} />
        <Mini label={tt('Hours (period)')} value={String(att.hours)} />
      </div>
      <p className="mt-2 text-[11px] text-ink3">
        {tt('Kul payable (is period):')} <b className="text-ink">{money(+(salary + stats.commissionDue).toFixed(2), s.currency)}</b>
        {' '}{tt('= salary earned + commission − advance − payout. Attendance wahi hai jo Attendance page par dikhti hai.')}
      </p>

      <p className="label mt-4">{tt('History — kis customer ko, kaunsi service')}</p>
      {history.length === 0 ? <Empty title={tt('Is period me koi service nahi')} /> : (
        <div className="divide-y divide-line rounded-xl border border-line">
          {history.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-x-2 px-3 py-2 text-xs">
              <span className="text-ink3">{dt(e.ts)}</span>
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{e.serviceName}</span>
              <span className="text-ink3">{e.customerName ?? tt('Walk-in')}</span>
              <span className="font-mono text-ink3">{money(e.lineAmount ?? 0, s.currency)} × {e.pct}%</span>
              <span className="font-mono font-bold text-brand">{money(e.amount, s.currency)}</span>
            </div>
          ))}
        </div>
      )}

      {advOpen && (
        <div className="mt-4 rounded-xl border border-warn/40 bg-warn/10 p-3">
          <p className="text-xs font-bold text-ink">{tf('Advance — {name}', { name: worker.name })}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Input inputMode="decimal" value={advAmt} onChange={(e) => setAdvAmt(e.target.value)} placeholder={tt('Amount ₹')} autoFocus className="w-32" />
            <Input inputMode="decimal" value={advEmi} onChange={(e) => setAdvEmi(e.target.value)} placeholder={tt('EMI ₹/mahina (optional)')} className="w-44" />
            <button className="btn-primary px-4" onClick={async () => {
              const amt = +advAmt || 0;
              const emi = +advEmi || 0;
              if (!(amt > 0)) return toast(tt('Amount sahi likhein'), 'err');
              await recordWorkerEntry({
                workerId: worker.id, workerName: worker.name, type: 'advance', amount: amt,
                note: emi > 0 ? `Advance diya · EMI ${money(emi, s.currency)}/mahina` : 'Advance diya',
                emiMonthly: emi > 0 ? emi : undefined, emiRemaining: emi > 0 ? amt : undefined,
              });
              toast(emi > 0 ? tf('{amount} advance · EMI {emi}/mahina payroll se kategi', { amount: money(amt, s.currency), emi: money(emi, s.currency) }) : tf('{amount} advance record ho gaya', { amount: money(amt, s.currency) }));
              setAdvOpen(false); setAdvAmt(''); setAdvEmi('');
            }}>{tt('Record')}</button>
            <button className="btn-ghost px-3" onClick={() => setAdvOpen(false)}>{tt('Cancel')}</button>
          </div>
          <p className="mt-1.5 text-[11px] text-ink3">{tt('EMI bharoge to har mahine Payroll se utni rashi apne aap kategi, jab tak advance khatm na ho.')}</p>
        </div>
      )}

      {fnfOpen && (
        <div className="mt-4 rounded-xl border border-bad/40 bg-bad/5 p-3">
          <p className="text-xs font-bold text-ink">{tf('Full & Final — {name}', { name: worker.name })}</p>
          <div className="mt-2 space-y-1 text-xs">
            <div className="flex justify-between"><span className="text-ink3">{tt('Salary due')}</span><span className="font-mono text-ink">{money(fnf.salaryDue, s.currency)}</span></div>
            <div className="flex justify-between"><span className="text-ink3">{tt('Commission due')}</span><span className="font-mono text-ink">{money(fnf.commissionDue, s.currency)}</span></div>
            <div className="flex justify-between"><span className="text-ink3">{tt('Advances outstanding')}</span><span className="font-mono text-bad">−{money(fnf.advancesDue, s.currency)}</span></div>
            <div className="flex justify-between border-t border-line pt-1 font-bold"><span className="text-ink">{tt('Net payable')}</span><span className="font-mono text-brand">{money(fnf.netPayable, s.currency)}</span></div>
          </div>
          <div className="mt-2 flex gap-2">
            <button className="btn-soft flex-1" onClick={() => printFnf(fnf)}>{tt('Statement print')}</button>
            <button className="btn-primary flex-1" onClick={async () => {
              await db.staff.update(worker.id, { active: false, fnfAt: Date.now(), fnfNote: `F&F ${fnf.monthKey}: net ${money(fnf.netPayable, s.currency)}` });
              await logActivity('staff', `${worker.name} Full & Final · net ${money(fnf.netPayable, s.currency)}`);
              toast(tf('{name} ka F&F ho gaya — staff inactive mark ho gaya', { name: worker.name }));
              setFnfOpen(false); onClose();
            }}>{tt('F&F pakka karo (inactive)')}</button>
            <button className="btn-ghost px-3" onClick={() => setFnfOpen(false)}>{tt('Cancel')}</button>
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
