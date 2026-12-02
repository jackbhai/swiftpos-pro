import { useMemo, useState } from 'react';
import { WhatsAppGlyph } from '@/components/icons';
import {
  Pencil, MessageCircle, PhoneCall, Wallet, Gift, Cake, Heart,
  TrendingUp, Clock3, CalendarDays, Sparkles, Trash2, Gem, NotebookPen, Palette } from 'lucide-react';
import { Modal, Badge, Empty, Input } from '@/components/ui';
import { useCustomers, useVendors, useSales, useLedger, useProducts, usePackageAccounts, useCustomerNotes } from '@/hooks/useData';
import { db, uid, logActivity } from '@/db/db';
import { money, moneyShort, num, initials, ago, dt, dOnly, cx } from '@/lib/format';
import { useSettings } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { toast } from '@/store/ui';
import { waLink } from '@/lib/receipt';
import { customerStats } from '@/lib/analytics';
import { customerBills, topItems, favouriteCategory, visitPattern } from '@/lib/customerInsights';
import { freezeResult, packageFrozen, transferPackage } from '@/lib/salon';
import CustomerEditor from './CustomerEditor';
import PaymentEntryModal from './PaymentEntryModal';
import SaleDetailModal from './pos/SaleDetailModal';
import type { Customer, Sale } from '@/db/types';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYPARTS = [
  { id: 'morning', label: 'Morning' }, { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' }, { id: 'night', label: 'Night' },
] as const;

/** Kuch dinon me aane wala birthday/anniversary — is saal ki tareekh
 * nikal kar din gin lo (30 din ke andar ho to nishan dikhega). */
function daysUntilAnnual(dateStr?: string): number | null {
  if (!dateStr) return null;
  const [, m, d] = dateStr.split('-').map(Number);
  if (!m || !d) return null;
  const now = new Date();
  let next = new Date(now.getFullYear(), m - 1, d);
  if (next.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
    next = new Date(now.getFullYear() + 1, m - 1, d);
  }
  const days = Math.round((next.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5);
  return days <= 30 ? days : null;
}

/**
 * Customer ka pura Management Panel — naam par click karte hi
 * uski poori duniya: pehchan, hisaab (wahi ginati jo Customers
 * list ki hai — customerStats), sabse zyada kya kharidta hai,
 * kab aata hai, saare bills (click par pura bill), khata history
 * + payment, aur saare manage wale kaam ek hi jagah.
 */
export default function CustomerPanel({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const tt = useT();
  const s = useSettings();
  const customers = useCustomers() || [];
  const vendors = useVendors() || [];
  const sales = useSales() || [];
  const entries = useLedger() || [];
  const products = useProducts() || [];
  const pkgAccounts = usePackageAccounts() || [];
  const custNotes = useCustomerNotes() || [];

  const [edit, setEdit] = useState<Customer | null>(null);
  const [bill, setBill] = useState<Sale | null>(null);
  const [pay, setPay] = useState(false);
  const [billsShown, setBillsShown] = useState(30);
  const [ptsAmt, setPtsAmt] = useState('');
  const [ptsReason, setPtsReason] = useState('');
  const [ptsBusy, setPtsBusy] = useState(false);

  // Hamesha taaza record (points/credit panel khule-khule badal sakte hain).
  const c = customer ? (customers.find((x: any) => x.id === customer.id) ?? customer) : null;

  const stats = useMemo(() => customerStats(sales as any), [sales]);
  const bills = useMemo(() => (c ? customerBills(sales as any, c.id) : []), [sales, c]);
  const tops = useMemo(() => (c ? topItems(sales as any, c.id, 5) : { byQty: [], byAmount: [] }), [sales, c]);
  const pattern = useMemo(() => (c ? visitPattern(sales as any, c.id) : null), [sales, c]);
  const favCat = useMemo(() => {
    if (!c) return null;
    const catOf = new Map((products as any[]).map((p) => [p.id, p.category as string]));
    return favouriteCategory(sales as any, c.id, (pid) => catOf.get(pid));
  }, [sales, products, c]);
  const myEntries = useMemo(
    () => (c ? (entries as any[]).filter((e) => e.party === 'customer' && e.partyId === c.id) : []),
    [entries, c],
  );

  if (!c) return null;
  const st = stats.get(c.id) ?? { orders: 0, spend: 0, lastVisit: 0 };
  const firstBill = bills.length ? bills[bills.length - 1].ts : null;
  const memberSince = firstBill ?? c.createdAt;
  const bdayIn = daysUntilAnnual(c.birthday);
  const annivIn = daysUntilAnnual(c.anniversary);
  const myPkgs = (pkgAccounts as any[]).filter((a) => a.customerId === c.id);
  const styleHist = bills.flatMap((x: any) => (x.lines ?? [])
    .filter((l: any) => l.kind === 'service')
    .map((l: any) => ({ ts: x.ts, invoiceNo: x.invoiceNo, name: l.name, worker: l.workerName, note: l.note, pkg: !!l.meta?.packageAccountId })))
    .sort((a: any, b: any) => b.ts - a.ts).slice(0, 12);
  const maxWeekday = pattern ? Math.max(1, ...pattern.weekday) : 1;

  const adjustPoints = async (sign: 1 | -1) => {
    const amt = Math.abs(parseInt(ptsAmt) || 0);
    if (!amt) return toast(tt('Enter points'), 'err');
    if (!ptsReason.trim()) return toast(tt('Reason required'), 'err');
    if (ptsBusy) return;
    setPtsBusy(true);
    try {
      const delta = sign * amt;
      const next = Math.max(0, c.points + delta);
      await db.customers.update(c.id, { points: next });
      await logActivity('loyalty', `Points ${delta > 0 ? '+' : ''}${delta} — ${c.name} — ${ptsReason.trim()}`);
      toast(`✓ Points ${delta > 0 ? '+' : ''}${delta} — ${c.name}`);
      setPtsAmt(''); setPtsReason('');
    } finally {
      setPtsBusy(false);
    }
  };

  return (
    <>
      <Modal open onClose={onClose} title={c.name} wide>
        <div className="space-y-4">
          {/* Pehchan */}
          <div className="flex flex-wrap items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand/15 text-base font-bold text-brand">{initials(c.name)}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-bold text-ink">{c.name}</p>
              <p className="text-xs text-ink3">
                {c.phone || '—'}{c.email ? ' · ' + c.email : ''}
                {memberSince ? ' · ' + tf('Customer since {date}', { date: dOnly(memberSince) }) : ''}
              </p>
              {c.address && <p className="truncate text-xs text-ink3">{c.address}</p>}
              <div className="mt-1 flex flex-wrap gap-1">
                {(c.tags ?? []).map((t) => <Badge key={t} tone="muted">{t}</Badge>)}
                {bdayIn !== null && <Badge tone="warn"><Cake size={11} className="mr-1 inline" />{bdayIn === 0 ? tt('Birthday today!') : tf('Birthday in {days} days', { days: bdayIn })}</Badge>}
                {annivIn !== null && <Badge tone="warn"><Heart size={11} className="mr-1 inline" />{annivIn === 0 ? tt('Anniversary today!') : tf('Anniversary in {days} days', { days: annivIn })}</Badge>}
              </div>
            </div>
            <div className="flex gap-1.5">
              {c.phone && <a className="chip" href={`tel:${c.phone}`}><PhoneCall size={12} className="mr-1 inline" />{tt('Call')}</a>}
              {c.phone && <button className="chip" onClick={() => window.open(waLink(c.phone, `Namaste ${c.name}, ${s.shopName} se!`), '_blank')}><WhatsAppGlyph size={13} className="mr-1 inline" />WhatsApp</button>}
              <button className="chip" onClick={() => setEdit(c)}><Pencil size={12} className="mr-1 inline" />{tt('Edit')}</button>
            </div>
          </div>
          {(c.birthday || c.anniversary) && (
            <p className="text-[11px] text-ink3">
              {c.birthday ? <span className="inline-flex items-center gap-1"><Cake size={11} /> {tt('Birthday')}: {c.birthday.split('-').reverse().join('/')}</span> : ''}
              {c.birthday && c.anniversary ? ' · ' : ''}
              {c.anniversary ? <span className="inline-flex items-center gap-1"><Gem size={11} /> {tt('Anniversary')}: {c.anniversary.split('-').reverse().join('/')}</span> : ''}
            </p>
          )}
          {c.notes && <p className="flex items-start gap-1.5 rounded-lg border border-line bg-surface2/50 px-2.5 py-1.5 text-xs text-ink2"><NotebookPen size={12} className="mt-0.5 shrink-0" /> {c.notes}</p>}

          {/* Hisaab ek nazar me — ginati Customers list wali hi hai */}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <Mini label={tt('Lifetime')} value={moneyShort(st.spend, s.currency)} />
            <Mini label={tt('Bills')} value={num(st.orders)} />
            <Mini label={tt('Avg bill')} value={moneyShort(st.orders ? st.spend / st.orders : 0, s.currency)} />
            <Mini label={tt('Last visit')} value={st.lastVisit ? ago(st.lastVisit) : '—'} />
            <Mini label={tt('Points')} value={num(c.points)} />
            <div className={cx('rounded-lg border px-2 py-1.5', c.credit > 0 ? 'border-bad/40 bg-bad/10' : c.credit < 0 ? 'border-ok/40 bg-ok/10' : 'border-line bg-surface2/50')}>
              <p className="text-[10px] uppercase tracking-wider text-ink3">{tt('Khata')}</p>
              <p className={cx('truncate text-xs font-bold', c.credit > 0 ? 'text-bad' : c.credit < 0 ? 'text-ok' : 'text-ink')}>
                {c.credit > 0 ? tf('{amount} due', { amount: money(c.credit, s.currency) })
                  : c.credit < 0 ? tf('{amount} deposited', { amount: money(-c.credit, s.currency) })
                  : tt('Clear')}
              </p>
            </div>
          </div>

          {st.orders === 0 ? (
            <Empty title={tt('No purchases yet')} sub={tt('Bills, favourite items and visit pattern will appear here after the first purchase')} />
          ) : (
            <>
              {/* Sabse zyada kya kharidta hai */}
              <div>
                <SectionHead icon={<TrendingUp size={13} />} title={tt('Top items')} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <TopList title={tt('By quantity')} rows={tops.byQty.map((r) => ({ name: r.name, right: `×${num(r.qty)}`, sub: money(r.amount, s.currency) }))} />
                  <TopList title={tt('By amount')} rows={tops.byAmount.map((r) => ({ name: r.name, right: money(r.amount, s.currency), sub: `×${num(r.qty)}` }))} />
                </div>
                {favCat && <p className="mt-1.5 text-[11px] text-ink3">{tf('Favourite category: {cat}', { cat: favCat })}</p>}
              </div>

              {/* Kab shopping karta hai */}
              {pattern && (
                <div>
                  <SectionHead icon={<Clock3 size={13} />} title={tt('When they visit')} />
                  {pattern.bills >= 3 && pattern.peakWeekday !== null && pattern.peakDaypart ? (
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-brand">
                      <Sparkles size={13} />
                      {tf('Usually visits on {day} in the {part}', { day: tt(WEEKDAYS[pattern.peakWeekday]), part: tt(DAYPARTS.find((d) => d.id === pattern.peakDaypart)!.label) })}
                      {pattern.avgGapDays ? ' · ' + tf('about every {days} days', { days: pattern.avgGapDays }) : ''}
                    </p>
                  ) : (
                    <p className="mb-2 text-xs text-ink3">{tt('Not enough visits yet to show a pattern')}</p>
                  )}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-xl border border-line p-2.5">
                      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-ink3">{tt('By day')}</p>
                      <div className="flex items-end gap-1.5">
                        {pattern.weekday.map((v, i) => (
                          <div key={i} className="flex flex-1 flex-col items-center gap-1">
                            <div className={cx('w-full rounded-t', i === pattern.peakWeekday ? 'bg-brand' : 'bg-surface2')} style={{ height: `${Math.max(4, (v / maxWeekday) * 44)}px` }} title={`${WEEKDAYS[i]}: ${v}`} />
                            <span className="text-[9px] text-ink3">{tt(WEEKDAY_SHORT[i])}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-xl border border-line p-2.5">
                      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-ink3">{tt('By time')}</p>
                      <div className="space-y-1">
                        {DAYPARTS.map((d) => (
                          <div key={d.id} className="flex items-center gap-2 text-[11px]">
                            <span className="w-16 shrink-0 text-ink2">{tt(d.label)}</span>
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface2">
                              <div className={cx('h-full rounded-full', d.id === pattern.peakDaypart ? 'bg-brand' : 'bg-ink3/40')} style={{ width: `${pattern.bills ? (pattern.dayparts[d.id] / pattern.bills) * 100 : 0}%` }} />
                            </div>
                            <span className="w-6 text-right font-mono text-ink">{pattern.dayparts[d.id]}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Saare bills — click par pura bill */}
              <div>
                <SectionHead icon={<CalendarDays size={13} />} title={tf('All bills ({count})', { count: bills.length })} />
                <div className="space-y-1.5">
                  {bills.slice(0, billsShown).map((x) => (
                    <button key={x.id} onClick={() => setBill(x)}
                      className="flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2 text-left text-xs transition hover:border-brand/50">
                      <span className="font-semibold text-ink">{x.invoiceNo}</span>
                      <span className="text-ink3">{dt(x.ts)}</span>
                      <Badge tone="muted">{x.payMode}</Badge>
                      {x.status === 'void' && <Badge tone="bad">VOID</Badge>}
                      {x.status === 'refunded' && <Badge tone="warn">{x.status}</Badge>}
                      <span className="ml-auto font-mono font-bold text-ink">{money(x.total, s.currency)}</span>
                    </button>
                  ))}
                  {bills.length > billsShown && (
                    <button className="btn-ghost w-full text-xs" onClick={() => setBillsShown((n) => n + 30)}>{tt('Load more')}</button>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Khata history + payment */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <SectionHead icon={<Wallet size={13} />} title={tt('Khata history')} />
              <button className="btn-soft px-2.5 py-1 text-[11px]" onClick={() => setPay(true)}>{tt('Record payment')}</button>
            </div>
            {myEntries.length === 0 ? (
              <p className="text-[11px] text-ink3">{tt('No khata entries yet')}</p>
            ) : (
              <div className="space-y-1">
                {myEntries.slice(0, 20).map((e: any) => (
                  <div key={e.id} className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs">
                    <span className={cx('font-mono font-bold', e.direction === 'in' ? 'text-ok' : 'text-bad')}>
                      {e.direction === 'in' ? '+' : '−'}{money(e.amount, s.currency)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ink2">{e.mode}{e.note ? ' · ' + e.note : ''}{e.ref ? ' · ' + e.ref : ''}</span>
                    <span className="shrink-0 text-ink3">{dt(e.ts)}</span>
                    {e.balanceAfter !== undefined && <span className="shrink-0 font-mono text-ink3">→ {money(e.balanceAfter, s.currency)}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Points adjust — wajah ke saath */}
          <div>
            <SectionHead icon={<Gift size={13} />} title={tt('Adjust points')} />
            <div className="flex flex-wrap gap-2">
              <Input className="w-24" inputMode="numeric" placeholder={tt('Points')} value={ptsAmt} onChange={(e) => setPtsAmt(e.target.value)} />
              <Input className="min-w-40 flex-1" placeholder={tt('Reason (e.g. birthday bonus, correction)')} value={ptsReason} onChange={(e) => setPtsReason(e.target.value)} />
              <button className="btn-soft px-3 text-xs" disabled={ptsBusy} onClick={() => adjustPoints(1)}>+ {tt('Add')}</button>
              <button className="btn-ghost px-3 text-xs text-bad" disabled={ptsBusy} onClick={() => adjustPoints(-1)}>− {tt('Remove')}</button>
            </div>
          </div>

          {/* Salon: packages + style history + formula notes (purane
              detail modal se yahin aa gaye — kuch gayab nahi) */}
          {myPkgs.length > 0 && (
            <div className="rounded-xl border border-brand/30 bg-brand/5 p-3">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-brand">{tt('Service packages')}</p>
              <div className="space-y-1">
                {myPkgs.map((a: any) => (
                  <div key={a.id} className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-ink">{a.packageName} → {a.serviceName}{a.transferredFrom ? ` · ${a.transferredFrom} se transfer` : ''}</span>
                    {packageFrozen(a)
                      ? <Badge tone="warn">frozen · {new Date(a.frozenUntil).toLocaleDateString('en-IN')} tak</Badge>
                      : <span className={cx('font-mono font-bold', a.usedVisits >= a.totalVisits ? 'text-ink3' : 'text-ok')}>
                          {a.totalVisits - a.usedVisits}/{a.totalVisits} visits bache
                        </span>}
                    {a.usedVisits < a.totalVisits && !packageFrozen(a) && (
                      <button className="btn-ghost px-2 py-0.5 text-[11px]" onClick={async () => {
                        await db.packageAccounts.update(a.id, freezeResult(a, 15));
                        toast('Package 15 din ke liye freeze — validity aage badh gayi');
                      }}>{tt('Freeze 15d')}</button>
                    )}
                    {a.usedVisits < a.totalVisits && (
                      <button className="btn-ghost px-2 py-0.5 text-[11px]" onClick={async () => {
                        const name = window.prompt('Package kis customer ko transfer karein? Unka exact naam likhein:');
                        if (!name) return;
                        const target = customers.find((x: any) => x.name.toLowerCase() === name.trim().toLowerCase());
                        if (!target) return toast('Is naam ka customer nahi mila', 'err');
                        const { closeOld, createNew } = transferPackage(a, { id: target.id, name: target.name }, uid('pk_'));
                        await db.packageAccounts.update(a.id, { usedVisits: closeOld.usedVisits });
                        await db.packageAccounts.add(createNew as any);
                        toast(`Package ${target.name} ko transfer ho gaya (${createNew.totalVisits} visits)`);
                      }}>{tt('Transfer')}</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {styleHist.length > 0 && (
            <div>
              <SectionHead icon={<Sparkles size={13} />} title={tt('Style / service history')} />
              <div className="space-y-1">
                {styleHist.map((h: any, i: number) => (
                  <div key={i} className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs">
                    <span className="min-w-0 flex-1 truncate text-ink">{h.name}{h.note ? <span className="text-ink3"> · “{h.note}”</span> : ''}</span>
                    {h.pkg && <Badge tone="ok">{tt('package')}</Badge>}
                    <span className="shrink-0 text-ink3">{h.worker ? 'by ' + h.worker + ' · ' : ''}{dt(h.ts)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <FormulaNotes customerId={c.id} notes={(custNotes as any[]).filter((n) => n.customerId === c.id)} />
        </div>
      </Modal>

      <CustomerEditor customer={edit} onClose={() => setEdit(null)} />
      {pay && <PaymentEntryModal init={{ party: 'customer', id: c.id, name: c.name, balance: c.credit }} customers={customers} vendors={vendors} onClose={() => setPay(false)} />}
      <SaleDetailModal sale={bill} onClose={() => setBill(null)} />
    </>
  );
}

const Mini = ({ label, value }: any) => (
  <div className="rounded-lg border border-line bg-surface2/50 px-2 py-1.5"><p className="text-[10px] uppercase tracking-wider text-ink3">{label}</p><p className="truncate text-xs font-bold text-ink">{value}</p></div>
);

const SectionHead = ({ icon, title }: any) => (
  <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink3">{icon}{title}</p>
);

const TopList = ({ title, rows }: { title: string; rows: { name: string; right: string; sub: string }[] }) => (
  <div className="rounded-xl border border-line p-2.5">
    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-ink3">{title}</p>
    {rows.length === 0 ? <p className="text-[11px] text-ink3">—</p> : rows.map((r, i) => (
      <div key={i} className="flex items-center gap-2 py-0.5 text-xs">
        <span className="w-4 shrink-0 font-mono text-ink3">{i + 1}.</span>
        <span className="min-w-0 flex-1 truncate text-ink">{r.name}</span>
        <span className="shrink-0 text-[11px] text-ink3">{r.sub}</span>
        <span className="shrink-0 font-mono font-bold text-ink">{r.right}</span>
      </div>
    ))}
  </div>
);

/** Client profile par colour formula / notes — tareekh ke saath,
 * taaki agla worker wahi formula dohra sake (Zenoti-style profile). */
function FormulaNotes({ customerId, notes }: { customerId: string; notes: any[] }) {
  const tt = useT();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<'formula' | 'note'>('formula');
  const add = async () => {
    if (!text.trim()) return toast('Pehle formula/note likhein', 'err');
    await db.customerNotes.add({ id: uid('cn_'), customerId, ts: Date.now(), kind, text: text.trim() });
    setText(''); toast('Profile par note jud gaya');
  };
  return (
    <div>
      <SectionHead icon={<Sparkles size={13} />} title={tt('Colour formula / profile notes')} />
      <div className="flex gap-2">
        <select className="input w-28 py-1.5 text-xs" value={kind} onChange={(e) => setKind(e.target.value as any)}>
          <option value="formula">{tt('Formula')}</option><option value="note">{tt('Note')}</option>
        </select>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. 6.1 + 7.0 mix, 30 vol, 35 min" className="flex-1" />
        <button className="btn-primary px-3 text-xs" onClick={add}>Jodo</button>
      </div>
      <div className="mt-2 space-y-1">
        {notes.slice(0, 10).map((n: any) => (
          <div key={n.id} className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs">
            <span className="text-ink3">{n.kind === 'formula' ? <Palette size={12} /> : <NotebookPen size={12} />}</span>
            <span className="min-w-0 flex-1 text-ink">{n.text}</span>
            <span className="shrink-0 text-ink3">{dt(n.ts)}</span>
            <button className="text-ink3 hover:text-bad" onClick={async () => { await db.customerNotes.delete(n.id); toast(tt('Note removed')); }}><Trash2 size={12} /></button>
          </div>
        ))}
        {notes.length === 0 && <p className="text-[11px] text-ink3">Abhi koi formula note nahi — pehla formula yahan likhein, agli visit par yahi khulega.</p>}
      </div>
    </div>
  );
}
