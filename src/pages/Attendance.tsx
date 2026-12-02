import { useMemo, useState } from 'react';
import { CalendarClock, LogIn, LogOut, Download, IndianRupee, UserCheck, Percent, Camera, FileText, Landmark } from 'lucide-react';
import { useStaff, useAttendance, usePayroll, useSales, useWorkerLedger, useLeaveRequests } from '@/hooks/useData';
import { db, uid, logActivity } from '@/db/db';
import { money, num, tOnly } from '@/lib/format';
import { downloadCSV, download } from '@/lib/csv';
import { Card, Stat, Modal, Field, Input, Select, Empty, Badge, Tabs, SectionTitle } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { toast } from '@/store/ui';
import { printHTML } from '@/lib/receipt';
import { useT, tf } from '@/lib/i18n';
import { distanceMeters, geoGate } from '@/lib/freedom';
import { emiDueForMonth, emiSettlement, pfEcrText, esiSummaryRows, bankFileRows, leaveAttendanceRows } from '@/lib/hr';
import type { Attendance as Att, LeaveRequest, PayrollRule, Staff, Sale } from '@/db/types';

const today = () => new Date().toISOString().slice(0, 10);
const monthOf = (d: string) => d.slice(0, 7);

/** Attendance & payroll — punch in/out, hours, salary, commission, payslips. */
export default function Attendance() {
  const tt = useT();
  const staff = useStaff() || [];
  const rows = useAttendance() || [];
  const rules = usePayroll() || [];
  const sales = useSales() || [];
  const ledger = useWorkerLedger() || [];
  const leaveReqs = useLeaveRequests() || [];
  const s = useSettings();

  const [tab, setTab] = useState<'today' | 'month' | 'payroll' | 'leave'>('today');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [ruleFor, setRuleFor] = useState<Staff | null>(null);
  const [selfieFor, setSelfieFor] = useState<{ st: Staff; dir: 'in' | 'out' } | null>(null);
  const [leaveForm, setLeaveForm] = useState({ staffId: '', from: today(), to: today(), type: 'casual' as LeaveRequest['type'], note: '' });

  const day = today();
  const todayRows = rows.filter((r: Att) => r.date === day);
  const monthRows = rows.filter((r: Att) => monthOf(r.date) === month);

  /** Geo-fence: dukaan se doori (meter). Location na mile to null —
   *  punch kabhi location ki wajah se nahi rukta (sirf malik ke
   *  geoBlockOutside toggle par, woh bhi jab location pakki mile). */
  const geoNow = (): Promise<number | null> => new Promise((res) => {
    if (!s.geoFenceEnabled || !s.shopLat || !navigator.geolocation) return res(null);
    const timer = setTimeout(() => res(null), 3500);
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(timer); res(Math.round(distanceMeters(s.shopLat, s.shopLng, p.coords.latitude, p.coords.longitude))); },
      () => { clearTimeout(timer); res(null); },
      { timeout: 3000, maximumAge: 60000 },
    );
  });

  const punch = async (st: Staff, dir: 'in' | 'out') => {
    // Selfie ON ho to pehle camera — selfie ke bina punch nahi
    // (ye malik ka chuna hua niyam hai, default OFF).
    if (s.selfieAttendance) { setSelfieFor({ st, dir }); return; }
    await doPunch(st, dir);
  };

  const doPunch = async (st: Staff, dir: 'in' | 'out', photo?: string) => {
    const existing = rows.find((r: Att) => r.staffId === st.id && r.date === day);
    const now = Date.now();
    const dist = await geoNow();
    const gate = geoGate(dist, s.geoFenceEnabled, s.geoBlockOutside, s.geoRadiusM);
    if (gate === 'block') return toast(tf('{name} dukaan se {dist}m door hai — bahar se punch Settings toggle ki wajah se block hai', { name: st.name, dist }), 'err');
    const geoPatch = dir === 'in'
      ? { geoInM: dist ?? undefined, geoFlag: gate === 'flag' || (existing?.geoFlag ?? false) }
      : { geoOutM: dist ?? undefined, geoFlag: gate === 'flag' || (existing?.geoFlag ?? false) };
    if (dir === 'in') {
      if (existing?.inTs) return toast(tt('Already punched in'), 'info');
      const rec: Att = existing
        ? { ...existing, inTs: now, status: 'present', photoIn: photo ?? existing.photoIn, ...geoPatch }
        : { id: uid('at_'), staffId: st.id, staffName: st.name, date: day, inTs: now, minutes: 0, status: 'present', photoIn: photo, ...geoPatch };
      await db.attendance.put(rec);
      toast(tf('{name} punched in', { name: st.name }) + (gate === 'flag' ? tf(' · ⚠ dukaan se {dist}m door', { dist }) : ''));
    } else {
      if (!existing?.inTs) return toast(tt('Punch in first'), 'err');
      const minutes = Math.max(0, Math.round((now - existing.inTs) / 60000));
      await db.attendance.put({ ...existing, outTs: now, minutes, status: minutes < 240 ? 'half' : 'present', photoOut: photo ?? existing.photoOut, ...geoPatch });
      toast(tf('{name} punched out · {hours} h', { name: st.name, hours: (minutes / 60).toFixed(1) }) + (gate === 'flag' ? tf(' · ⚠ {dist}m door', { dist }) : ''));
    }
    await logActivity('attendance', `${st.name} punch ${dir}`);
  };

  const onSelfie = async (file: File) => {
    if (!selfieFor) return;
    const dataUrl = await new Promise<string>((res, rej) => {
      const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file);
    });
    // Chhoti si thumbnail (320px) — photo attendance record ke saath
    // rehti hai, malik Staff/Attendance me dekh sakta hai.
    const small = await new Promise<string>((res) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        const scale = Math.min(1, 320 / img.width);
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = () => res(dataUrl);
      img.src = dataUrl;
    });
    const { st, dir } = selfieFor;
    setSelfieFor(null);
    await doPunch(st, dir, small);
  };

  const decideLeave = async (lr: LeaveRequest, ok: boolean) => {
    await db.leaveRequests.update(lr.id, { status: ok ? 'approved' : 'rejected', decidedAt: Date.now() });
    if (ok) {
      const attRows = leaveAttendanceRows(lr);
      for (const r of attRows) {
        const existing = rows.find((x: Att) => x.staffId === lr.staffId && x.date === r.date);
        await db.attendance.put({ ...r, id: existing?.id || uid('at_') });
      }
      toast(tf('{name} ki chhutti approve — attendance me leave lag gaya', { name: lr.staffName }));
    } else toast(tf('{name} ki chhutti reject', { name: lr.staffName }));
  };

  const mark = async (st: Staff, status: Att['status']) => {
    const existing = rows.find((r: Att) => r.staffId === st.id && r.date === day);
    await db.attendance.put({ id: existing?.id || uid('at_'), staffId: st.id, staffName: st.name, date: day, minutes: existing?.minutes || 0, status, inTs: existing?.inTs, outTs: existing?.outTs });
    toast(tf('{name} marked {status}', { name: st.name, status: tt(status) }));
  };

  const payroll = useMemo(() => staff.map((st: Staff) => {
    const rule = rules.find((r: PayrollRule) => r.staffId === st.id);
    const mine = monthRows.filter((r: Att) => r.staffId === st.id);
    const present = mine.filter((r) => r.status === 'present').length;
    const half = mine.filter((r) => r.status === 'half').length;
    const leave = mine.filter((r) => r.status === 'leave').length;
    const hours = mine.reduce((t, r) => t + r.minutes, 0) / 60;
    const monthSales = sales.filter((x: Sale) => x.staffId === st.id && x.ts >= new Date(month + '-01').getTime()).reduce((t: number, x: Sale) => t + x.total, 0);
    const days = new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate();
    const base = rule?.monthlySalary ? (rule.monthlySalary / days) * (present + half * 0.5) : (rule?.hourlyRate || 0) * hours;
    const commission = monthSales * ((rule?.commissionPct ?? st.commissionPct ?? 0) / 100);
    // Advance EMI katauti — is mahine ki due kisht (ledger se).
    const emi = emiDueForMonth(ledger as any, st.id, month);
    return { st, rule, present, half, leave, hours, monthSales, base, commission, emi, net: base + commission - emi };
  }), [staff, rules, monthRows, sales, month, ledger]);

  const settleEmi = async (p: any) => {
    const { updates, entry } = emiSettlement(ledger as any, p.st.id, p.st.name, month);
    if (!entry) return toast(tt('Is mahine koi EMI due nahi'), 'info');
    for (const u of updates) await db.workerLedger.update(u.id, { emiRemaining: u.emiRemaining });
    await db.workerLedger.add({ ...entry, id: uid('wl_'), ts: Date.now() });
    await logActivity('payroll', `${p.st.name} EMI katauti ${month}: ₹${entry.amount}`);
    toast(tf('{name} ki EMI ₹{amount} kat gayi', { name: p.st.name, amount: entry.amount }));
  };

  const exportEcr = () => {
    const { text, warnings } = pfEcrText(payroll.map((p) => ({
      staff: p.st, present: p.present, half: p.half, leave: p.leave,
      daysInMonth: new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate(), grossWages: p.base + p.commission,
    })));
    if (!text) return toast(tt('ECR ke liye kisi staff ka UAN nahi hai — Staff page me UAN bharein'), 'err');
    download(`pf-ecr-${month}.txt`, text);
    toast(warnings.length ? tf('ECR bana · ⚠ {count} staff ke statutory ID missing (file me nahi gaye)', { count: warnings.length }) : tt('PF ECR file download ho gayi'));
  };
  const exportEsi = () => {
    const { rows: rws, warnings } = esiSummaryRows(payroll.map((p) => ({
      staff: p.st, present: p.present, half: p.half, leave: p.leave,
      daysInMonth: new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate(), grossWages: p.base + p.commission,
    })));
    if (!rws.length) return toast(tt('ESI ke liye kisi staff ka ESI no. nahi hai — Staff page me bharein'), 'err');
    downloadCSV(`esi-${month}.csv`, rws as any);
    toast(warnings.length ? tf('ESI summary bana · ⚠ {count} warning', { count: warnings.length }) : tt('ESI summary download ho gayi'));
  };
  const exportBank = () => {
    const { rows: rws, warnings } = bankFileRows(payroll.map((p) => ({ staff: p.st, amount: Math.max(0, Math.round(p.net)) })));
    if (!rws.length) return toast(tt('Bank file ke liye kisi staff ka account/IFSC nahi hai — Staff page me bharein'), 'err');
    downloadCSV(`bank-payroll-${month}.csv`, rws as any);
    toast(warnings.length ? tf('Bank file bani · ⚠ {count} staff chhoota (account/IFSC missing)', { count: warnings.length }) : tt('Bank disbursement file download ho gayi'));
  };

  const payrollTotal = payroll.reduce((t, p) => t + p.net, 0);

  const payslip = (p: any) => printHTML(`<html><head><meta charset="utf-8"><title>Payslip</title><style>
    body{font-family:system-ui,Arial;padding:24px;color:#111;max-width:620px;margin:auto}
    table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px}td{border:1px solid #ddd;padding:7px}.r{text-align:right}
    .muted{color:#666;font-size:11px}</style></head><body>
    <h2 style="margin:0">${s.shopName || 'Shop'} — Payslip</h2>
    <p class=muted>${p.st.name} (${p.st.role}) · ${month}</p>
    <table>
      <tr><td>Days present</td><td class=r>${p.present}${p.half ? ' + ' + p.half + ' half' : ''}</td></tr>
      <tr><td>Hours logged</td><td class=r>${p.hours.toFixed(1)}</td></tr>
      <tr><td>Sales handled</td><td class=r>${p.monthSales.toFixed(2)}</td></tr>
      <tr><td>Basic / earned salary</td><td class=r>${p.base.toFixed(2)}</td></tr>
      <tr><td>Commission</td><td class=r>${p.commission.toFixed(2)}</td></tr>
      ${p.emi ? `<tr><td>Advance EMI katauti</td><td class=r>− ${p.emi.toFixed(2)}</td></tr>` : ''}
      <tr><td><b>Net payable</b></td><td class=r><b>${p.net.toFixed(2)}</b></td></tr>
    </table>
    <p class=muted>Signature: ______________________</p></body></html>`);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Present today')} value={`${todayRows.filter((r: Att) => r.status === 'present').length}/${staff.length}`} tone="ok" icon={<UserCheck size={16} />} />
        <Stat label={tt('Hours today')} value={(todayRows.reduce((t: number, r: Att) => t + r.minutes, 0) / 60).toFixed(1)} tone="brand" icon={<CalendarClock size={16} />} />
        <Stat label={tt('Payroll this month')} value={money(payrollTotal, s.currency)} tone="warn" icon={<IndianRupee size={16} />} />
        <Stat label={tt('On leave')} value={num(todayRows.filter((r: Att) => r.status === 'leave').length)} tone="bad" />
      </div>

      <Card>
        <SectionTitle title={tt('Attendance & payroll')} sub={tt('Punch in/out, hours, salary aur commission — sab automatic')}
          right={<div className="flex gap-2">
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9" />
            <button className="btn-soft" onClick={() => downloadCSV(`attendance-${month}.csv`, monthRows.map((r: Att) => ({
              date: r.date, staff: r.staffName, in: r.inTs ? tOnly(r.inTs) : '', out: r.outTs ? tOnly(r.outTs) : '', hours: +(r.minutes / 60).toFixed(2), status: r.status,
            })))}><Download size={15} /> CSV</button>
          </div>} />
        <Tabs active={tab} onChange={(t) => setTab(t as any)} tabs={[
          { id: 'today', label: tt('Today') }, { id: 'month', label: tt('Month sheet') }, { id: 'payroll', label: tt('Payroll') },
          { id: 'leave', label: tt('Leave'), count: (leaveReqs as LeaveRequest[]).filter((l) => l.status === 'pending').length },
        ]} />
      </Card>

      {tab === 'today' && (staff.length === 0 ? <Empty title={tt('No staff yet')} sub={tt('Staff page se users add kijiye.')} /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {staff.map((st: Staff) => {
            const r = todayRows.find((x: Att) => x.staffId === st.id);
            return (
              <Card key={st.id}>
                <div className="flex items-center gap-2">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/15 text-sm font-bold text-brand">{st.name.slice(0, 2).toUpperCase()}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{st.name}</p>
                    <p className="text-[11px] capitalize text-ink3">{st.role}</p>
                  </div>
                  <Badge tone={r?.status === 'present' ? 'ok' : r?.status === 'half' ? 'warn' : r?.status === 'leave' ? 'bad' : 'muted'}>{r?.status ? tt(r.status) : tt('not marked')}</Badge>
                </div>
                <p className="mt-2 text-[11px] text-ink3">
                  {tf('In: {intime} · Out: {outtime} · {hours} h', { intime: r?.inTs ? tOnly(r.inTs) : '—', outtime: r?.outTs ? tOnly(r.outTs) : '—', hours: ((r?.minutes || 0) / 60).toFixed(1) })}
                  {r?.geoFlag && <span className="ml-1 font-bold text-warn">{tt('⚠ dukaan se door punch')}</span>}
                  {(r?.geoInM != null || r?.geoOutM != null) && <span>{tf(' · 📍 {dist}m', { dist: r?.geoInM ?? r?.geoOutM ?? 0 })}</span>}
                </p>
                {(r?.photoIn || r?.photoOut) && (
                  <div className="mt-1.5 flex gap-1.5">
                    {r?.photoIn && <img src={r.photoIn} alt="punch-in selfie" className="h-12 w-12 rounded-lg border border-line object-cover" />}
                    {r?.photoOut && <img src={r.photoOut} alt="punch-out selfie" className="h-12 w-12 rounded-lg border border-line object-cover" />}
                  </div>
                )}
                <div className="mt-2 flex gap-1.5">
                  <button className="btn-primary flex-1 px-2 py-1.5 text-xs" onClick={() => punch(st, 'in')}><LogIn size={13} /> {tt('In')}</button>
                  <button className="btn-soft flex-1 px-2 py-1.5 text-xs" onClick={() => punch(st, 'out')}><LogOut size={13} /> {tt('Out')}</button>
                  <button className="btn-ghost px-2 py-1.5 text-xs" onClick={() => mark(st, 'leave')}>{tt('Leave')}</button>
                  <button className="btn-ghost px-2 py-1.5 text-xs" onClick={() => setRuleFor(st)}><Percent size={13} /></button>
                </div>
              </Card>
            );
          })}
        </div>
      ))}

      {tab === 'month' && (monthRows.length === 0 ? <Empty title={tt('No attendance recorded this month')} /> : (
        <Card pad={false}>
          {monthRows.sort((a: Att, b: Att) => b.date.localeCompare(a.date)).map((r: Att) => (
            <div key={r.id} className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs last:border-0">
              <span className="w-24 shrink-0 text-ink3">{r.date}</span>
              <span className="min-w-0 flex-1 truncate text-ink">{r.staffName}</span>
              <span className="text-ink3">{r.inTs ? tOnly(r.inTs) : '—'} → {r.outTs ? tOnly(r.outTs) : '—'}</span>
              <span className="w-14 text-right font-mono text-ink2">{(r.minutes / 60).toFixed(1)}h</span>
              <Badge tone={r.status === 'present' ? 'ok' : r.status === 'half' ? 'warn' : 'bad'}>{tt(r.status)}</Badge>
            </div>
          ))}
        </Card>
      ))}

      {tab === 'payroll' && (
        <Card pad={false}>
          <div className="flex flex-wrap items-center justify-between gap-2 p-3">
            <SectionTitle title={tf('Payroll · {month}', { month })} sub={tt('Attendance + commission − advance EMI se auto-calculated')} />
            <div className="flex flex-wrap gap-1.5">
              <button className="btn-ghost px-2 py-1 text-xs" onClick={exportEcr}><FileText size={13} /> {tt('PF ECR')}</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={exportEsi}><FileText size={13} /> {tt('ESI')}</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={exportBank}><Landmark size={13} /> {tt('Bank file')}</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV(`payroll-${month}.csv`, payroll.map((p) => ({
                staff: p.st.name, role: p.st.role, present: p.present, half: p.half, hours: +p.hours.toFixed(1),
                sales: +p.monthSales.toFixed(2), salary: +p.base.toFixed(2), commission: +p.commission.toFixed(2), emi_deduction: p.emi, net: +p.net.toFixed(2),
              })))}><Download size={13} /> CSV</button>
            </div>
          </div>
          {payroll.map((p) => (
            <div key={p.st.id} className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5 text-xs last:border-0">
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{p.st.name}</span>
              <span className="text-ink3">{tf('{present}d{half} · {hours}h', { present: p.present, half: p.half ? ` +${p.half}½` : '', hours: p.hours.toFixed(1) })}</span>
              <span className="font-mono text-ink3">{tf('sales {amount}', { amount: money(p.monthSales, s.currency) })}</span>
              <span className="font-mono text-ink2">+{money(p.commission, s.currency)}</span>
              {p.emi > 0 && <button className="btn-soft px-2 py-1 text-[11px]" title={tt('Is mahine ki advance EMI kaato')} onClick={() => settleEmi(p)}>{tf('EMI −{amount} kaato', { amount: money(p.emi, s.currency) })}</button>}
              <span className="w-24 text-right font-mono font-bold text-ink">{money(p.net, s.currency)}</span>
              <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => payslip(p)}>{tt('Payslip')}</button>
              <button className="btn-ghost px-2 py-1 text-[11px]" onClick={() => setRuleFor(p.st)}>{tt('Rules')}</button>
            </div>
          ))}
          <div className="flex justify-between border-t border-line p-3 text-sm font-bold text-ink">
            <span>{tt('Total payable')}</span><span className="font-mono">{money(payrollTotal, s.currency)}</span>
          </div>
        </Card>
      )}

      {tab === 'leave' && (
        <div className="space-y-3">
          <Card>
            <SectionTitle title={tt('Chhutti ki arzi')} sub={tt('Staff ki leave request — approve karte hi attendance me leave lag jata hai (payroll me LOP apne aap)')} />
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <Select value={leaveForm.staffId} onChange={(e) => setLeaveForm({ ...leaveForm, staffId: e.target.value })}>
                <option value="">{tt('Staff chunein…')}</option>
                {staff.map((st: Staff) => <option key={st.id} value={st.id}>{st.name}</option>)}
              </Select>
              <Input type="date" value={leaveForm.from} onChange={(e) => setLeaveForm({ ...leaveForm, from: e.target.value })} />
              <Input type="date" value={leaveForm.to} onChange={(e) => setLeaveForm({ ...leaveForm, to: e.target.value })} />
              <Select value={leaveForm.type} onChange={(e) => setLeaveForm({ ...leaveForm, type: e.target.value as any })}>
                <option value="casual">{tt('Casual')}</option><option value="sick">{tt('Sick')}</option><option value="earned">{tt('Earned')}</option><option value="unpaid">{tt('Unpaid')}</option>
              </Select>
              <button className="btn-primary" onClick={async () => {
                const st = staff.find((x: Staff) => x.id === leaveForm.staffId);
                if (!st) return toast(tt('Staff chunein'), 'err');
                if (leaveForm.to < leaveForm.from) return toast(tt('To date From se pehle hai'), 'err');
                await db.leaveRequests.add({ id: uid('lr_'), staffId: st.id, staffName: st.name, from: leaveForm.from, to: leaveForm.to, type: leaveForm.type, note: leaveForm.note || undefined, status: 'pending', createdAt: Date.now() });
                setLeaveForm({ ...leaveForm, note: '' });
                toast(tt('Leave request lag gayi — neeche se approve/reject karein'));
              }}>{tt('Request lagao')}</button>
            </div>
            <Input className="mt-2" value={leaveForm.note} onChange={(e) => setLeaveForm({ ...leaveForm, note: e.target.value })} placeholder={tt('Note (optional) — wajah')} />
          </Card>
          <Card pad={false}>
            {(leaveReqs as LeaveRequest[]).length === 0 && <Empty title={tt('Koi leave request nahi')} />}
            {(leaveReqs as LeaveRequest[]).map((lr) => (
              <div key={lr.id} className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5 text-xs last:border-0">
                <span className="min-w-0 flex-1 truncate font-semibold text-ink">{lr.staffName} · {lr.from} → {lr.to}</span>
                <Badge tone="muted">{tt(lr.type)}</Badge>
                {lr.note && <span className="max-w-40 truncate text-ink3">{lr.note}</span>}
                <Badge tone={lr.status === 'approved' ? 'ok' : lr.status === 'rejected' ? 'bad' : 'warn'}>{tt(lr.status)}</Badge>
                {lr.status === 'pending' && (
                  <>
                    <button className="btn-primary px-2 py-1 text-[11px]" onClick={() => decideLeave(lr, true)}>{tt('Approve')}</button>
                    <button className="btn-ghost px-2 py-1 text-[11px]" onClick={() => decideLeave(lr, false)}>{tt('Reject')}</button>
                  </>
                )}
              </div>
            ))}
          </Card>
        </div>
      )}

      {selfieFor && (
        <Modal open onClose={() => setSelfieFor(null)} title={tf('Selfie punch · {name}', { name: selfieFor.st.name })}
          footer={<button className="btn-ghost w-full" onClick={() => setSelfieFor(null)}>{tt('Cancel')}</button>}>
          <p className="mb-3 text-xs text-ink3">{tf('Selfie attendance ON hai — punch {dir} ke liye camera se photo lein. Photo attendance record ke saath rahegi.', { dir: selfieFor.dir === 'in' ? 'IN' : 'OUT' })}</p>
          <label className="btn-primary w-full cursor-pointer justify-center py-3">
            <Camera size={16} /> {tt('Camera kholo')}
            <input type="file" accept="image/*" capture="user" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onSelfie(f); e.target.value = ''; }} />
          </label>
        </Modal>
      )}

      {ruleFor && <RuleModal st={ruleFor} rule={rules.find((r: PayrollRule) => r.staffId === ruleFor.id)} onClose={() => setRuleFor(null)} />}
    </div>
  );
}

function RuleModal({ st, rule, onClose }: { st: Staff; rule?: PayrollRule; onClose: () => void }) {
  const tt = useT();
  const [f, setF] = useState({
    monthlySalary: String(rule?.monthlySalary ?? 0),
    hourlyRate: String(rule?.hourlyRate ?? 0),
    commissionPct: String(rule?.commissionPct ?? st.commissionPct ?? 0),
    note: rule?.note ?? '',
  });
  const save = async () => {
    await db.payroll.put({
      id: rule?.id || uid('pr_'), staffId: st.id, monthlySalary: +f.monthlySalary || 0,
      hourlyRate: +f.hourlyRate || 0, commissionPct: +f.commissionPct || 0, note: f.note,
    });
    toast(tt('Payroll rules saved')); onClose();
  };
  return (
    <Modal open onClose={onClose} title={tf('Payroll rules · {name}', { name: st.name })} footer={<button className="btn-primary w-full" onClick={save}>{tt('Save')}</button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tt('Monthly salary')} hint={tt('Pro-rated by attendance')}><Input inputMode="decimal" value={f.monthlySalary} onChange={(e) => setF({ ...f, monthlySalary: e.target.value })} /></Field>
        <Field label={tt('Hourly rate')} hint={tt('Used when salary is 0')}><Input inputMode="decimal" value={f.hourlyRate} onChange={(e) => setF({ ...f, hourlyRate: e.target.value })} /></Field>
        <Field label={tt('Commission %')} hint={tt('On sales handled by this user')}><Input inputMode="decimal" value={f.commissionPct} onChange={(e) => setF({ ...f, commissionPct: e.target.value })} /></Field>
        <Field label={tt('Note')}><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
