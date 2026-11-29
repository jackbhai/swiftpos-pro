import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Plus, Clock, MessageCircle, ShoppingCart, Trash2, UserCheck, CheckCircle2, Armchair, ListPlus, Star } from 'lucide-react';
import { useAppointments, useCustomers, useStaff, useResources, useWaitlist } from '@/hooks/useData';
import { db, uid, logActivity } from '@/db/db';
import { money, num, tOnly, dOnly, cx } from '@/lib/format';
import { Card, Stat, Modal, Field, Input, Select, Textarea, Empty, Badge, Tabs, SectionTitle } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { useCart } from '@/store/cart';
import { toast, toastUndo } from '@/store/ui';
import { waLink } from '@/lib/receipt';
import { toggleOn } from '@/lib/integrations';
import { gcalPushEvent } from '@/lib/integrationsActions';
import { appointmentConflicts } from '@/lib/salon';
import { conflictGate } from '@/lib/freedom';
import { reviewMessage } from '@/lib/salon';
import type { Appointment, Resource, WaitlistEntry } from '@/db/types';

const TONE: any = { booked: 'warn', confirmed: 'brand', arrived: 'ok', done: 'muted', 'no-show': 'bad', cancelled: 'bad' };
const HOURS = Array.from({ length: 15 }, (_, i) => i + 8); // 8am – 10pm

/** Appointments & bookings — salon, clinic, tailor, service centre, tuition, anything slot-based. */
export default function Appointments() {
  const appts = useAppointments() || [];
  const customers = useCustomers() || [];
  const staff = useStaff() || [];
  const resources = useResources() || [];
  const waitlist = useWaitlist() || [];
  const s = useSettings();
  const nav = useNavigate();

  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const [tab, setTab] = useState<'day' | 'upcoming' | 'all'>('day');
  const [editor, setEditor] = useState<Appointment | null>(null);
  const [resOpen, setResOpen] = useState(false);
  const [waitOpen, setWaitOpen] = useState(false);
  const [offerFor, setOfferFor] = useState<Appointment | null>(null);

  const dayStart = new Date(day + 'T00:00:00').getTime();
  const dayEnd = dayStart + 86399999;
  const dayList = appts.filter((a: Appointment) => a.ts >= dayStart && a.ts <= dayEnd);
  const upcoming = appts.filter((a: Appointment) => a.ts >= Date.now() && !['cancelled', 'done'].includes(a.status));
  const list = tab === 'day' ? dayList : tab === 'upcoming' ? upcoming : appts;

  const expected = dayList.filter((a: Appointment) => !['cancelled', 'no-show'].includes(a.status)).reduce((t: number, a: Appointment) => t + a.price, 0);
  const noShowRate = appts.length ? (appts.filter((a: Appointment) => a.status === 'no-show').length / appts.length) * 100 : 0;

  const setStatus = async (a: Appointment, status: Appointment['status']) => {
    const patch: Partial<Appointment> = { status };
    // No-show protection: liya hua deposit no-show par zabt (forfeit).
    if (status === 'no-show' && a.depositState === 'taken') {
      patch.depositState = 'forfeited';
      toast(`${a.customerName} no-show — deposit ${money(a.deposit ?? 0, s.currency)} forfeit`, 'err');
    } else {
      toast(`${a.customerName} → ${status}`);
    }
    await db.appointments.update(a.id, patch);
    // Slot khali hua → waitlist walon ko offer ka mauka.
    if (status === 'cancelled') {
      const waiting = (waitlist as WaitlistEntry[]).filter((w) => w.status === 'waiting');
      if (waiting.length) setOfferFor(a);
    }
  };

  const bill = (a: Appointment) => {
    useCart.getState().load([{
      id: uid('l_'), productId: 'svc-' + a.id, name: a.service, qty: 1, price: a.price, basePrice: a.price,
      cost: 0, gst: s.defaultGst ?? 18, unit: 'pc', discount: 0,
    }], a.customerId, a.customerName);
    db.appointments.update(a.id, { status: 'done' });
    nav('/pos');
  };

  const slots = useMemo(() => HOURS.map((h) => ({
    h, items: dayList.filter((a: Appointment) => new Date(a.ts).getHours() === h).sort((x: Appointment, y: Appointment) => x.ts - y.ts),
  })), [dayList]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Today's bookings" value={num(dayList.length)} tone="brand" icon={<CalendarDays size={16} />} />
        <Stat label="Expected revenue" value={money(expected, s.currency)} tone="ok" />
        <Stat label="Upcoming" value={num(upcoming.length)} tone="warn" icon={<Clock size={16} />} />
        <Stat label="No-show rate" value={noShowRate.toFixed(1) + '%'} tone={noShowRate > 10 ? 'bad' : 'ok'} />
      </div>

      <Card>
        <SectionTitle title="Appointments & bookings" sub="Salon, clinic, tailor, tuition — slot-wise schedule with reminders"
          right={<div className="flex flex-wrap gap-2">
            <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="h-9" />
            <button className="btn-soft" onClick={() => setResOpen(true)}><Armchair size={15} /> Resources ({resources.length})</button>
            <button className="btn-soft" onClick={() => setWaitOpen(true)}><ListPlus size={15} /> Waitlist ({(waitlist as WaitlistEntry[]).filter((w) => w.status === 'waiting').length})</button>
            <button className="btn-primary" onClick={() => setEditor(blank(day))}><Plus size={15} /> Book slot</button>
          </div>} />
        <Tabs active={tab} onChange={(t) => setTab(t as any)} tabs={[
          { id: 'day', label: 'Day view', count: dayList.length },
          { id: 'upcoming', label: 'Upcoming', count: upcoming.length },
          { id: 'all', label: 'All', count: appts.length },
        ]} />
      </Card>

      {tab === 'day' ? (
        <Card pad={false}>
          {slots.map(({ h, items }) => (
            <div key={h} className="flex gap-2 border-b border-line p-2 last:border-0">
              <span className="w-14 shrink-0 pt-1 font-mono text-[11px] text-ink3">{String(h).padStart(2, '0')}:00</span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                {items.length === 0 ? (
                  <button className="rounded-lg border border-dashed border-line px-2 py-1.5 text-left text-[11px] text-ink3 hover:border-brand/50 hover:text-brand"
                    onClick={() => setEditor(blank(day, h))}>+ free slot</button>
                ) : items.map((a: Appointment) => (
                  <div key={a.id} className={cx('flex flex-wrap items-center gap-2 rounded-xl border p-2',
                    a.status === 'arrived' ? 'border-ok/40 bg-ok/5' : a.status === 'cancelled' || a.status === 'no-show' ? 'border-bad/30 bg-bad/5' : 'border-line')}>
                    <span className="font-mono text-[11px] text-ink3">{tOnly(a.ts)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{a.customerName} · {a.service}</p>
                      <p className="truncate text-[10px] text-ink3">{a.durationMin} min{a.staffName ? ' · ' + a.staffName : ''}{a.phone ? ' · ' + a.phone : ''}</p>
                    </div>
                    <Badge tone={TONE[a.status]}>{a.status}</Badge>
                    {a.resourceName && <Badge tone="muted">{a.resourceName}</Badge>}
                    {a.depositState === 'taken' && <Badge tone="warn">deposit {money(a.deposit ?? 0, s.currency)}</Badge>}
                    {a.depositState === 'forfeited' && <Badge tone="bad">deposit forfeit</Badge>}
                    <span className="font-mono text-xs text-ink">{money(a.price, s.currency)}</span>
                    {s.reviewAskEnabled && s.googleReviewLink && a.status === 'done' && a.phone && (
                      <button className="btn-soft px-2 py-1 text-[11px]" title="Review mango (WhatsApp)"
                        onClick={() => window.open(waLink(a.phone!, reviewMessage(a.customerName, s.shopName, s.googleReviewLink)), '_blank')}><Star size={12} /></button>
                    )}
                    <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => setStatus(a, 'arrived')}><UserCheck size={12} /></button>
                    <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => bill(a)}><ShoppingCart size={12} /></button>
                    {a.phone && <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => window.open(waLink(a.phone!, `Namaste ${a.customerName}, aapka ${a.service} appointment ${dOnly(a.ts)} ${tOnly(a.ts)} par confirm hai — ${s.shopName}`), '_blank')}><MessageCircle size={12} /></button>}
                    <button className="btn-ghost px-2 py-1 text-[11px]" onClick={() => setEditor(a)}>Edit</button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </Card>
      ) : list.length === 0 ? <Empty title="No appointments" icon={<CalendarDays size={22} />} /> : (
        <Card pad={false}>
          {list.map((a: Appointment) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5 text-xs last:border-0">
              <span className="w-32 shrink-0 text-ink3">{dOnly(a.ts)} {tOnly(a.ts)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{a.customerName} · {a.service}</p>
                <p className="truncate text-[10px] text-ink3">{a.staffName || 'Any staff'} · {a.durationMin} min</p>
              </div>
              <Badge tone={TONE[a.status]}>{a.status}</Badge>
              <span className="font-mono text-ink">{money(a.price, s.currency)}</span>
              <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => setStatus(a, 'done')}><CheckCircle2 size={12} /></button>
              <button className="btn-ghost px-2 py-1 text-[11px]" onClick={async () => {
                await db.appointments.delete(a.id);
                toastUndo('Appointment deleted', async () => { await db.appointments.put(a); toast('Restored'); });
              }}><Trash2 size={12} /></button>
            </div>
          ))}
        </Card>
      )}

      {offerFor && (
        <Card className="border-warn/40 bg-warn/5">
          <SectionTitle title="Slot khali hua — waitlist ko offer karein?"
            sub={`${offerFor.service} · ${dOnly(offerFor.ts)} ${tOnly(offerFor.ts)} — pehle aao pehle pao`}
            right={<button className="btn-ghost px-2 py-1 text-[11px]" onClick={() => setOfferFor(null)}>Band karo</button>} />
          <div className="space-y-1.5">
            {(waitlist as WaitlistEntry[]).filter((w) => w.status === 'waiting').slice(0, 6).map((w) => (
              <div key={w.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
                <span className="min-w-0 flex-1 truncate font-semibold text-ink">{w.customerName} · {w.service}</span>
                <span className="text-ink3">{w.phone ?? ''}</span>
                {w.phone && <button className="btn-primary px-2 py-1 text-[11px]" onClick={async () => {
                  window.open(waLink(w.phone!, `Namaste ${w.customerName}, ${s.shopName} me ${offerFor.service} ka slot ${dOnly(offerFor.ts)} ${tOnly(offerFor.ts)} par khali hua hai. Chahiye to turant reply karein — pehle aao, pehle pao!`), '_blank');
                  await db.waitlist.update(w.id, { status: 'offered', offeredSlotTs: offerFor.ts });
                  toast(`${w.customerName} ko offer bheja`);
                }}><MessageCircle size={12} /> Offer bhejo</button>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {editor && <ApptEditor appt={editor} customers={customers} staff={staff} resources={resources} allAppts={appts} onClose={() => setEditor(null)} />}
      {resOpen && <ResourcesModal resources={resources} onClose={() => setResOpen(false)} />}
      {waitOpen && <WaitlistModal entries={waitlist} staff={staff} onClose={() => setWaitOpen(false)} />}
    </div>
  );
}

function ResourcesModal({ resources, onClose }: { resources: Resource[]; onClose: () => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Resource['kind']>('chair');
  const add = async () => {
    if (!name.trim()) return toast('Resource ka naam likhein', 'err');
    await db.resources.add({ id: uid('rs_'), name: name.trim(), kind, active: true, createdAt: Date.now() });
    setName(''); toast('Resource jod diya');
  };
  return (
    <Modal open onClose={onClose} title="Resources — chair / room / bay"
      footer={<button className="btn-ghost w-full" onClick={onClose}>Band karo</button>}>
      <p className="mb-3 text-[11px] text-ink3">Booking staff ke saath resource bhi pakadti hai — ek chair par ek samay par ek hi booking. Takrao par warning milegi (block sirf Settings toggle par).</p>
      <div className="flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Chair 1 / Spa Room / Bay 2" className="flex-1" />
        <Select value={kind} onChange={(e) => setKind(e.target.value as any)} className="w-28">
          <option value="chair">Chair</option><option value="room">Room</option><option value="bay">Bay</option><option value="table">Table</option><option value="other">Other</option>
        </Select>
        <button className="btn-primary px-3" onClick={add}><Plus size={15} /></button>
      </div>
      <div className="mt-3 space-y-1.5">
        {resources.length === 0 && <Empty title="Abhi koi resource nahi" />}
        {resources.map((r) => (
          <div key={r.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
            <span className="flex-1 font-semibold text-ink">{r.name}</span>
            <Badge tone="muted">{r.kind}</Badge>
            <button className="btn-ghost px-2 py-1 text-[11px]" onClick={async () => { await db.resources.update(r.id, { active: !r.active }); }}>{r.active ? 'Band' : 'Chalu'}</button>
            <button className="text-ink3 hover:text-bad" onClick={async () => { await db.resources.delete(r.id); toast('Resource hataya'); }}><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

function WaitlistModal({ entries, staff, onClose }: { entries: WaitlistEntry[]; staff: any[]; onClose: () => void }) {
  const s = useSettings();
  const [f, setF] = useState({ customerName: '', phone: '', service: '', staffId: '', wantDate: '' });
  const add = async () => {
    if (!f.customerName.trim() || !f.service.trim()) return toast('Naam aur service likhein', 'err');
    const st = staff.find((x: any) => x.id === f.staffId);
    await db.waitlist.add({
      id: uid('wl_'), createdAt: Date.now(), customerName: f.customerName.trim(), phone: f.phone || undefined,
      service: f.service.trim(), staffId: st?.id, staffName: st?.name, wantDate: f.wantDate || undefined, status: 'waiting',
    });
    setF({ customerName: '', phone: '', service: '', staffId: '', wantDate: '' });
    toast('Waitlist me jod diya');
  };
  return (
    <Modal open onClose={onClose} title="Waitlist" wide footer={<button className="btn-ghost w-full" onClick={onClose}>Band karo</button>}>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input value={f.customerName} onChange={(e) => setF({ ...f, customerName: e.target.value })} placeholder="Customer naam" />
        <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Phone (WhatsApp)" inputMode="tel" />
        <Input value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} placeholder="Service" />
        <div className="flex gap-2">
          <Select value={f.staffId} onChange={(e) => setF({ ...f, staffId: e.target.value })} className="flex-1">
            <option value="">Koi bhi staff</option>{staff.map((st: any) => <option key={st.id} value={st.id}>{st.name}</option>)}
          </Select>
          <Input type="date" value={f.wantDate} onChange={(e) => setF({ ...f, wantDate: e.target.value })} className="w-36" />
        </div>
      </div>
      <button className="btn-primary mt-2 w-full" onClick={add}><Plus size={15} /> Waitlist me jodo</button>
      <div className="mt-3 space-y-1.5">
        {entries.length === 0 && <Empty title="Waitlist khali hai" />}
        {entries.map((w) => (
          <div key={w.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
            <span className="min-w-0 flex-1 truncate font-semibold text-ink">{w.customerName} · {w.service}</span>
            <span className="text-ink3">{w.wantDate ?? ''}{w.staffName ? ' · ' + w.staffName : ''}</span>
            <Badge tone={w.status === 'waiting' ? 'warn' : w.status === 'offered' ? 'brand' : w.status === 'booked' ? 'ok' : 'muted'}>{w.status}</Badge>
            {w.status === 'waiting' && w.phone && <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => window.open(waLink(w.phone!, `Namaste ${w.customerName}, ${s.shopName} se — aap waitlist me hain, slot milte hi hum pehle aapko batayenge.`), '_blank')}><MessageCircle size={12} /></button>}
            {w.status !== 'dropped' && <button className="btn-ghost px-2 py-1 text-[11px]" onClick={async () => { await db.waitlist.update(w.id, { status: 'dropped' }); }}>Hatao</button>}
          </div>
        ))}
      </div>
    </Modal>
  );
}

const blank = (day: string, hour = 10): Appointment => ({
  id: '', ts: new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).getTime(), durationMin: 30,
  customerName: '', service: '', price: 0, status: 'booked', createdAt: Date.now(),
});

function ApptEditor({ appt, customers, staff, resources, allAppts, onClose }: { appt: Appointment; customers: any[]; staff: any[]; resources: Resource[]; allAppts: Appointment[]; onClose: () => void }) {
  const s = useSettings();
  const [f, setF] = useState<Appointment>(appt);
  const d = new Date(f.ts);
  const dateStr = d.toISOString().slice(0, 10);
  const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  const save = async () => {
    if (!f.customerName.trim()) return toast('Customer name required', 'err');
    if (!f.service.trim()) return toast('Service required', 'err');
    // Resource-aware check: staff + resource dono ka takrao. Freedom
    // First — warning hi milegi; rok sirf malik ke toggle par.
    const conflicts = appointmentConflicts(allAppts, f);
    if (conflicts.length) {
      const what = conflicts.map((c) => `${c.kind === 'staff' ? 'Staff' : 'Resource'} ${c.withName} us samay ${c.service} me busy hai`).join(' · ');
      if (conflictGate(true, s.blockResourceConflict) === 'block') {
        return toast(`Double booking roki gayi: ${what} (Settings me conflict-block ON hai)`, 'err');
      }
      toast(`⚠ Takrao: ${what} — phir bhi booking ho gayi`);
    }
    const rec = { ...f, id: f.id || uid('ap_') };
    await db.appointments.put(rec);
    await logActivity('appointment', `${rec.customerName} · ${rec.service} · ${dOnly(rec.ts)}`);
    // Phase G — Google Calendar juda ho + toggle on ho to event khud bane.
    if (toggleOn('gcal', 'autoEvent', true)) {
      const dur = (rec as any).durationMin || 30;
      gcalPushEvent(`${rec.service} — ${rec.customerName}`, rec.ts, rec.ts + dur * 60000, `SwiftPOS appointment · ${rec.customerName}${rec.phone ? ' · ' + rec.phone : ''}`).catch(() => {});
    }
    toast('Appointment saved'); onClose();
  };

  return (
    <Modal open onClose={onClose} title={f.id ? 'Edit appointment' : 'Book appointment'}
      footer={<button className="btn-primary w-full" onClick={save}>Save booking</button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date"><Input type="date" value={dateStr} onChange={(e) => setF({ ...f, ts: new Date(`${e.target.value}T${timeStr}`).getTime() })} /></Field>
        <Field label="Time"><Input type="time" value={timeStr} onChange={(e) => setF({ ...f, ts: new Date(`${dateStr}T${e.target.value}`).getTime() })} /></Field>
        <Field label="Customer">
          <Select value={f.customerId || ''} onChange={(e) => { const c = customers.find((x: any) => x.id === e.target.value); setF({ ...f, customerId: c?.id, customerName: c?.name || f.customerName, phone: c?.phone }); }}>
            <option value="">New / walk-in</option>
            {customers.map((c: any) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}
          </Select>
        </Field>
        <Field label="Customer name"><Input value={f.customerName} onChange={(e) => setF({ ...f, customerName: e.target.value })} /></Field>
        <Field label="Phone"><Input value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" /></Field>
        <Field label="Service"><Input value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} placeholder="Haircut / consultation / fitting" /></Field>
        <Field label="Duration (min)"><Input inputMode="numeric" value={f.durationMin} onChange={(e) => setF({ ...f, durationMin: +e.target.value || 30 })} /></Field>
        <Field label="Price"><Input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: +e.target.value || 0 })} /></Field>
        <Field label="Staff">
          <Select value={f.staffId || ''} onChange={(e) => { const st = staff.find((x: any) => x.id === e.target.value); setF({ ...f, staffId: st?.id, staffName: st?.name }); }}>
            <option value="">Any staff</option>{staff.map((st: any) => <option key={st.id} value={st.id}>{st.name}</option>)}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as any })}>
            {['booked', 'confirmed', 'arrived', 'done', 'no-show', 'cancelled'].map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Field>
        <Field label="Resource (chair / room / bay)">
          <Select value={f.resourceId || ''} onChange={(e) => { const r = resources.find((x) => x.id === e.target.value); setF({ ...f, resourceId: r?.id, resourceName: r?.name }); }}>
            <option value="">Koi nahi</option>
            {resources.filter((r) => r.active).map((r) => <option key={r.id} value={r.id}>{r.name} ({r.kind})</option>)}
          </Select>
        </Field>
        <Field label="Deposit / advance (₹)" hint="No-show protection — sirf chaaho to lo, zabardasti nahi">
          <Input inputMode="decimal" value={f.deposit ?? ''} placeholder="0"
            onChange={(e) => { const v = +e.target.value || 0; setF({ ...f, deposit: v || undefined, depositState: v > 0 ? (f.depositState === 'none' || !f.depositState ? 'taken' : f.depositState) : 'none' }); }} />
        </Field>
        <Field label="Deposit state">
          <Select value={f.depositState ?? 'none'} onChange={(e) => setF({ ...f, depositState: e.target.value as any })}>
            <option value="none">Koi deposit nahi</option>
            <option value="taken">Liya hua</option>
            <option value="adjusted">Bill me adjust</option>
            <option value="forfeited">Forfeit (no-show)</option>
          </Select>
        </Field>
      </div>
      <Field label="Note" className="mt-3"><Textarea rows={2} value={f.note || ''} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
    </Modal>
  );
}
