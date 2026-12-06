import { useMemo, useState } from 'react';
import { WhatsAppGlyph } from '@/components/icons';
import { UserPlus, Download, MessageCircle, Pencil, Trash2, Crown, Gift, Wallet } from 'lucide-react';
import { useCustomers, useSales, usePackageAccounts } from '@/hooks/useData';
import { packageDunning } from '@/lib/salon';
import { db } from '@/db/db';
import { money, moneyShort, num, initials, ago } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { Card, Stat, Empty, SearchBar, Badge, Tabs } from '@/components/ui';
import { useSettings, useShop } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { useCart } from '@/store/cart';
import { toast } from '@/store/ui';
import { waLink } from '@/lib/receipt';
import { upiLink } from '@/lib/upi';
import { customerStats } from '@/lib/analytics';
import CustomerEditor from '@/components/CustomerEditor';
import CustomerPanel from '@/components/CustomerPanel';
import { useNavigate } from 'react-router-dom';
import type { Customer } from '@/db/types';

const tier = (spend: number) => spend >= 25000 ? { label: 'Platinum', tone: 'brand' as const }
  : spend >= 10000 ? { label: 'Gold', tone: 'warn' as const }
  : spend >= 3000 ? { label: 'Silver', tone: 'ok' as const } : { label: 'New', tone: 'muted' as const };

export default function Customers() {
  const customers = useCustomers() || [];
  const sales = useSales() || [];
  const pkgAccounts = usePackageAccounts() || [];
  const dunning = useMemo(() => packageDunning(pkgAccounts as any, sales as any), [pkgAccounts, sales]);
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
  // so the cards, segments and the panel can never disagree.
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
          <button className="btn-ghost" onClick={() => downloadCSV('customers.csv', list.map((c) => { const d = dyn(c); return { name: c.name, phone: c.phone, email: c.email ?? '', points: c.points, credit: c.credit, total_spend: +d.spend.toFixed(2), visits: d.orders, last_visit: d.lastVisit ? new Date(d.lastVisit).toISOString() : '' }; }))}><Download size={15} /> CSV</button>
        </div>
        <Tabs active={seg} onChange={setSeg} tabs={[
          { id: 'all', label: tt('All'), count: customers.length }, { id: 'vip', label: 'VIP' },
          { id: 'due', label: tt('Credit due') }, { id: 'points', label: tt('Has points') }, { id: 'lapsed', label: tt('Lapsed 30d+') },
        ]} />
      </Card>

      {dunning.length > 0 && (
        <Card className="border-warn/40 bg-warn/5">
          <p className="text-xs font-bold text-ink">{tt('Package due reminders — visits left, the customer has not come for 30+ days')}</p>
          <div className="mt-2 space-y-1.5">
            {dunning.slice(0, 8).map(({ account: a, daysSince, remaining }: any) => {
              const c = customers.find((x: any) => x.id === a.customerId);
              return (
                <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
                  <span className="min-w-0 flex-1 truncate text-ink"><b>{a.customerName}</b> · {tf('{package} — {remaining} visits left · away for {days} days', { package: a.packageName, remaining, days: daysSince })}</span>
                  {c?.phone && <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => window.open(waLink(c.phone, `Namaste ${a.customerName}, ${s.shopName} se — aapke package me ${remaining} visits bachi hain! Slot book karne ke liye reply karein, hum aapka intezaar kar rahe hain.`), '_blank')}><WhatsAppGlyph size={13} /> {tt('Remind')}</button>}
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
                {/* Naam/header par click → pura Customer Panel */}
                <button className="flex w-full items-start gap-3 text-left" onClick={() => setDetail(c)} title={tt('Full customer panel')}>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/15 text-sm font-bold text-brand">{initials(c.name)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{c.name}</p>
                    <p className="text-[11px] text-ink3">{c.phone}{lastV ? ' · ' + ago(lastV) : ''}</p>
                  </div>
                  <Badge tone={t.tone}>{tt(t.label)}</Badge>
                </button>
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <Mini label={tt('Spend')} value={moneyShort(d.spend, s.currency)} />
                  <Mini label={tt('Visits')} value={String(d.orders)} />
                  <Mini label={tt('Points')} value={String(c.points)} />
                </div>
                {c.credit > 0 && <div className="rounded-lg border border-bad/40 bg-bad/10 px-2 py-1 text-center text-[11px] font-bold text-bad">{tf('Outstanding {amount}', { amount: money(c.credit, s.currency) })}</div>}
                {c.credit < 0 && <div className="rounded-lg border border-ok/40 bg-ok/10 px-2 py-1 text-center text-[11px] font-bold text-ok">{tf('Deposited {amount}', { amount: money(-c.credit, s.currency) })}</div>}
                <div className="flex flex-wrap gap-1.5">
                  <button className="chip" onClick={() => { cart.setCustomer(c.id, c.name); toast(tt('Attached to bill')); nav('/pos'); }}>{tt('Bill')}</button>
                  <button className="chip" onClick={() => setDetail(c)}>{tt('History')}</button>
                  <button className="chip" onClick={() => window.open(waLink(c.phone, `Hi ${c.name}, thanks for shopping with ${s.shopName}! You have ${c.points} loyalty points.`), '_blank')}><WhatsAppGlyph size={12} className="mr-1 inline" />WA</button>
                  {c.credit > 0 && c.phone && (
                    <button className="chip border-warn/40 text-warn" onClick={() => {
                      const defUpi = s.upiAccounts?.find((u) => u.isDefault) || s.upiAccounts?.[0];
                      const payStr = defUpi?.vpa ? `\nPay via UPI: ${upiLink(defUpi, c.credit, `Khata ${c.name}`)}` : '';
                      window.open(waLink(c.phone, `Namaste ${c.name}, ${s.shopName} se — aapka ${money(c.credit, s.currency)} khata due hai.${payStr}`), '_blank');
                    }}><WhatsAppGlyph size={12} className="mr-1 inline" />{tt('Remind')}</button>
                  )}
                  <button className="chip" onClick={() => setEdit(c)}><Pencil size={11} /></button>
                  <button className="chip border-bad/40 text-bad" onClick={async () => { await db.customers.delete(c.id); toast(tt('Deleted')); }}><Trash2 size={11} /></button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {list.length > limit && <button className="btn-ghost w-full" onClick={() => setLimit((l) => l + 60)}>{tt('Load more')}</button>}

      <CustomerEditor customer={edit} onClose={() => setEdit(null)} />
      <CustomerPanel customer={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

const Mini = ({ label, value }: any) => (
  <div className="rounded-lg border border-line bg-surface2/50 px-2 py-1.5"><p className="text-[10px] uppercase tracking-wider text-ink3">{label}</p><p className="truncate text-xs font-bold text-ink">{value}</p></div>
);
