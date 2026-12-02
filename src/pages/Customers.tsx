import { useMemo, useRef, useState } from 'react';
import { UserPlus, Download, MessageCircle, Pencil, Trash2, Crown, Gift, Wallet } from 'lucide-react';
import { useCustomers, useSales, usePackageAccounts, useCustomerNotes } from '@/hooks/useData';
import { freezeResult, packageFrozen, transferPackage, packageDunning } from '@/lib/salon';
import { db, uid } from '@/db/db';
import { money, moneyShort, num, initials, ago, cx, dt } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { Card, Stat, Modal, Field, Input, Empty, SearchBar, Badge, Tabs, Textarea } from '@/components/ui';
import { useSettings, useShop } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { useCart } from '@/store/cart';
import { toast } from '@/store/ui';
import { waLink } from '@/lib/receipt';
import { customerStats } from '@/lib/analytics';
import { exactCustomerDupCount, dupNeedsConfirm } from '@/lib/duplicates';
import ShareBillModal from '@/components/pos/ShareBillModal';
import { useNavigate } from 'react-router-dom';
import type { Customer } from '@/db/types';

const tier = (spend: number) => spend >= 25000 ? { label: 'Platinum', tone: 'brand' as const }
  : spend >= 10000 ? { label: 'Gold', tone: 'warn' as const }
  : spend >= 3000 ? { label: 'Silver', tone: 'ok' as const } : { label: 'New', tone: 'muted' as const };

export default function Customers() {
  const customers = useCustomers() || [];
  const sales = useSales() || [];
  const pkgAccounts = usePackageAccounts() || [];
  const custNotes = useCustomerNotes() || [];
  const dunning = useMemo(() => packageDunning(pkgAccounts as any, sales as any), [pkgAccounts, sales]);
  const [shareSale, setShareSale] = useState<any>(null);
  const s = useSettings();
  const { terms } = useShop();
  const cart = useCart();
  const nav = useNavigate();
  const tt = useT();
  const [q, setQ] = useState('');
  const [seg, setSeg] = useState('all');
  const [edit, setEdit] = useState<Customer | null>(null);
  const [detail, setDetail] = useState<Customer | null>(null);
  const [limit, setLimit] = useState(30);

  // Spend / visits / last-visit are computed from the actual sale records,
  // so the cards, segments and the history modal can never disagree.
  const stats = useMemo(() => customerStats(sales as any), [sales]);
  const dyn = (c: Customer) => stats.get(c.id) ?? { orders: 0, spend: 0, lastVisit: 0 };

  const list = useMemo(() => {
    let l = [...customers] as Customer[];
    if (seg === 'due') l = l.filter((c) => c.credit > 0);
    if (seg === 'vip') l = l.filter((c) => dyn(c).spend >= 10000);
    if (seg === 'lapsed') l = l.filter((c) => { const lv = dyn(c).lastVisit || c.lastVisit; return lv && Date.now() - lv > 30 * 864e5; });
    if (seg === 'points') l = l.filter((c) => c.points > 0);
    if (q.trim()) { const t = q.toLowerCase(); l = l.filter((c) => c.name.toLowerCase().includes(t) || c.phone.includes(t)); }
    return l.sort((a, b) => dyn(b).spend - dyn(a).spend);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customers, q, seg, stats]);

  const totalDue = customers.reduce((t: number, c: Customer) => t + c.credit, 0);
  const totalPoints = customers.reduce((t: number, c: Customer) => t + c.points, 0);

  const savingRef = useRef(false);
  const save = async (c: Customer) => {
    // Double-tap guard + exact-duplicate niyam (owner, 2026-11-30):
    // naam (+ phone) bilkul same wale 2 se zyada par pehle confirmation.
    if (savingRef.current) return;
    if (!c.name.trim()) return toast(tt('Name required'), 'err');
    if (!c.id) {
      const dups = exactCustomerDupCount(customers as Customer[], c.name, c.phone);
      if (dupNeedsConfirm(dups) && !window.confirm(
        `Bilkul isi naam${c.phone ? ' aur phone' : ''} ka ${terms.customer.toLowerCase()} pehle se ${dups} baar bana hua hai.\nPhir bhi ek aur banana hai?`,
      )) {
        toast('Naya record nahi bana — pehle wala hi istemal karein', 'info');
        return;
      }
    }
    savingRef.current = true;
    try {
      if (c.id) await db.customers.put(c); else await db.customers.add({ ...c, id: uid('c_'), createdAt: Date.now() });
      toast(`✓ ${terms.customer} saved — ${c.name}`); setEdit(null);
    } finally {
      savingRef.current = false;
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={terms.customers} value={num(customers.length)} icon={<UserPlus size={16} />} />
        <Stat label={tt('Credit due')} value={moneyShort(totalDue, s.currency)} tone="bad" icon={<Wallet size={16} />} />
        <Stat label={tt('Loyalty points')} value={num(totalPoints)} tone="warn" icon={<Gift size={16} />} />
        <Stat label={tt('VIP members')} value={num(customers.filter((c: Customer) => dyn(c).spend >= 10000).length)} icon={<Crown size={16} />} />
      </div>

      <Card className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <SearchBar value={q} onChange={setQ} placeholder={tt('Name or phone…')} />
          <button className="btn-primary" onClick={() => setEdit({ id: '', name: '', phone: '', points: 0, credit: 0, totalSpend: 0, visits: 0, createdAt: Date.now() } as Customer)}><UserPlus size={16} /> {tt('Add')}</button>
          <button className="btn-ghost" onClick={() => downloadCSV('customers.csv', list.map((c) => { const d = dyn(c); return { name: c.name, phone: c.phone, email: c.email ?? '', points: c.points, credit: c.credit, total_spend: +d.spend.toFixed(2), visits: d.orders, last_visit: d.lastVisit ? dt(d.lastVisit) : '' }; }))}><Download size={15} /> CSV</button>
        </div>
        <Tabs active={seg} onChange={setSeg} tabs={[
          { id: 'all', label: tt('All'), count: customers.length }, { id: 'vip', label: 'VIP' },
          { id: 'due', label: tt('Credit due') }, { id: 'points', label: tt('Has points') }, { id: 'lapsed', label: tt('Lapsed 30d+') },
        ]} />
      </Card>

      {dunning.length > 0 && (
        <Card className="border-warn/40 bg-warn/5">
          <p className="text-xs font-bold text-ink">📦 Package due reminders — visits bachi hain, customer 30+ din se nahi aaya</p>
          <div className="mt-2 space-y-1.5">
            {dunning.slice(0, 8).map(({ account: a, daysSince, remaining }: any) => {
              const c = customers.find((x: any) => x.id === a.customerId);
              return (
                <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
                  <span className="min-w-0 flex-1 truncate text-ink"><b>{a.customerName}</b> · {a.packageName} — {remaining} visits bache · {daysSince} din se gayab</span>
                  {c?.phone && <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => window.open(waLink(c.phone, `Namaste ${a.customerName}, ${s.shopName} se — aapke package me ${remaining} visits bachi hain! Slot book karne ke liye reply karein, hum aapka intezaar kar rahe hain.`), '_blank')}><MessageCircle size={12} /> Yaad dilao</button>}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {list.length === 0 ? <Empty title={tf('No {term} yet', { term: terms.customers.toLowerCase() })} /> : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {list.slice(0, limit).map((c) => {
            const d = dyn(c);
            const t = tier(d.spend);
            const lastV = d.lastVisit || c.lastVisit;
            return (
              <Card key={c.id} className="space-y-2">
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/15 text-sm font-bold text-brand">{initials(c.name)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{c.name}</p>
                    <p className="text-[11px] text-ink3">{c.phone}{lastV ? ' · ' + ago(lastV) : ''}</p>
                  </div>
                  <Badge tone={t.tone}>{tt(t.label)}</Badge>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <Mini label={tt('Spend')} value={moneyShort(d.spend, s.currency)} />
                  <Mini label={tt('Visits')} value={String(d.orders)} />
                  <Mini label={tt('Points')} value={String(c.points)} />
                </div>
                {c.credit > 0 && <div className="rounded-lg border border-bad/40 bg-bad/10 px-2 py-1 text-center text-[11px] font-bold text-bad">{tf('Outstanding {amount}', { amount: money(c.credit, s.currency) })}</div>}
                <div className="flex flex-wrap gap-1.5">
                  <button className="chip" onClick={() => { cart.setCustomer(c.id, c.name); toast(tt('Attached to bill')); nav('/pos'); }}>{tt('Bill')}</button>
                  <button className="chip" onClick={() => setDetail(c)}>{tt('History')}</button>
                  <button className="chip" onClick={() => window.open(waLink(c.phone, `Hi ${c.name}, thanks for shopping with ${s.shopName}! You have ${c.points} loyalty points.`), '_blank')}><MessageCircle size={11} className="mr-1 inline" />WA</button>
                  <button className="chip" onClick={() => setEdit(c)}><Pencil size={11} /></button>
                  <button className="chip border-bad/40 text-bad" onClick={async () => { await db.customers.delete(c.id); toast(tt('Deleted')); }}><Trash2 size={11} /></button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {list.length > limit && <button className="btn-ghost w-full" onClick={() => setLimit((l) => l + 60)}>{tt('Load more')}</button>}

      <ShareBillModal sale={shareSale} onClose={() => setShareSale(null)} />
      <CustomerEditor customer={edit} onClose={() => setEdit(null)} onSave={save} />
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.name} wide>
        {detail && (() => {
          const hist = sales.filter((x: any) => x.customerId === detail.id && x.status !== 'void');
          const lifetime = hist.reduce((t: number, x: any) => t + x.total, 0);
          const myPkgs = (pkgAccounts as any[]).filter((a) => a.customerId === detail.id);
          const styleHist = hist.flatMap((x: any) => (x.lines ?? [])
            .filter((l: any) => l.kind === 'service')
            .map((l: any) => ({ ts: x.ts, invoiceNo: x.invoiceNo, name: l.name, worker: l.workerName, note: l.note, pkg: !!l.meta?.packageAccountId })))
            .sort((a: any, b: any) => b.ts - a.ts).slice(0, 12);
          return (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Mini label={tt('Lifetime')} value={money(lifetime, s.currency)} />
                <Mini label={tt('Orders')} value={String(hist.length)} />
                <Mini label={tt('Avg')} value={money(hist.length ? lifetime / hist.length : 0, s.currency)} />
                <Mini label={tt('Points')} value={String(detail.points)} />
              </div>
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
                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink3">{tt('Style / service history')}</p>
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
              <FormulaNotes customerId={detail.id} notes={(custNotes as any[]).filter((n) => n.customerId === detail.id)} />
              <div className="flex gap-2">
                <button className="btn-soft flex-1" onClick={async () => { await db.customers.update(detail.id, { points: detail.points + 50 }); toast(tt('+50 points')); }}>{tt('+50 pts')}</button>
                <button className="btn-soft flex-1" onClick={async () => { await db.customers.update(detail.id, { credit: 0 }); toast(tt('Credit cleared')); setDetail(null); }}>{tt('Settle credit')}</button>
              </div>
              <div className="space-y-1.5">
                {hist.length === 0 && <Empty title={tt('No purchases yet')} />}
                {hist.slice(0, 30).map((x: any) => {
                  const servedBy = (x.lines ?? []).filter((l: any) => l.workerName);
                  return (
                    <div key={x.id} className="rounded-xl border border-line px-3 py-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-ink">{x.invoiceNo}</span>
                        <span className="text-ink3">{dt(x.ts)}</span>
                        <span className="ml-auto font-mono font-bold text-ink">{money(x.total, s.currency)}</span>
                        <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => setShareSale(x)} title={tt('WhatsApp / image')}>
                          <MessageCircle size={12} /> {tt('Send')}
                        </button>
                      </div>
                      {servedBy.length > 0 && (
                        <p className="mt-1 text-[11px] text-ink3">
                          {servedBy.map((l: any) => `${l.name} — ${l.workerName}`).join(' · ')}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}

const Mini = ({ label, value }: any) => (
  <div className="rounded-lg border border-line bg-surface2/50 px-2 py-1.5"><p className="text-[10px] uppercase tracking-wider text-ink3">{label}</p><p className="truncate text-xs font-bold text-ink">{value}</p></div>
);

/** Client profile par colour formula / notes — tareekh ke saath,
 *  taaki agla worker wahi formula dohra sake (Zenoti-style profile). */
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
      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink3">{tt('Colour formula / profile notes')}</p>
      <div className="flex gap-2">
        <select className="input w-28 py-1.5 text-xs" value={kind} onChange={(e) => setKind(e.target.value as any)}>
          <option value="formula">🎨 {tt('Formula')}</option><option value="note">📝 {tt('Note')}</option>
        </select>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. 6.1 + 7.0 mix, 30 vol, 35 min" className="flex-1" />
        <button className="btn-primary px-3 text-xs" onClick={add}>Jodo</button>
      </div>
      <div className="mt-2 space-y-1">
        {notes.slice(0, 10).map((n: any) => (
          <div key={n.id} className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs">
            <span>{n.kind === 'formula' ? '🎨' : '📝'}</span>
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

function CustomerEditor({ customer, onClose, onSave }: any) {
  const tt = useT();
  const [f, setF] = useState<Customer | null>(customer);
  const [busy, setBusy] = useState(false);
  useMemo(() => setF(customer), [customer]);
  if (!f) return null;
  const up = (k: keyof Customer, v: any) => setF({ ...f, [k]: v } as Customer);
  return (
    <Modal open={!!customer} onClose={onClose} title={f.id ? tt('Edit') : tt('New customer')}
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>{tt('Cancel')}</button><button className="btn-primary flex-1" disabled={busy} onClick={async () => { if (busy) return; setBusy(true); try { await onSave(f); } finally { setBusy(false); } }}>{busy ? tt('Saving…') : tt('Save')}</button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tt('Name')}><Input value={f.name} onChange={(e) => up('name', e.target.value)} autoFocus /></Field>
        <Field label={tt('Phone')}><Input value={f.phone} onChange={(e) => up('phone', e.target.value)} inputMode="tel" /></Field>
        <Field label={tt('Email')}><Input value={f.email ?? ''} onChange={(e) => up('email', e.target.value)} /></Field>
        <Field label={tt('Birthday')}><Input type="date" value={f.birthday ?? ''} onChange={(e) => up('birthday', e.target.value)} /></Field>
        <Field label="GSTIN"><Input value={f.gstin ?? ''} onChange={(e) => up('gstin', e.target.value)} /></Field>
        <Field label={tt('Credit limit')}><Input inputMode="decimal" value={f.creditLimit ?? 0} onChange={(e) => up('creditLimit', +e.target.value || 0)} /></Field>
        <Field label={tt('Points')}><Input inputMode="numeric" value={f.points} onChange={(e) => up('points', +e.target.value || 0)} /></Field>
        <Field label={tt('Outstanding credit')}><Input inputMode="decimal" value={f.credit} onChange={(e) => up('credit', +e.target.value || 0)} /></Field>
        <Field label={tt('Address')} className="sm:col-span-2"><Input value={f.address ?? ''} onChange={(e) => up('address', e.target.value)} /></Field>
        <Field label={tt('Notes')} className="sm:col-span-2"><Textarea value={f.notes ?? ''} onChange={(e) => up('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
