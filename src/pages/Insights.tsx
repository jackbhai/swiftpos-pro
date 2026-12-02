import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles, TrendingUp, TrendingDown, AlertTriangle, PiggyBank, Users, Package, Percent,
  ShieldCheck, Clock, ArrowRight,
} from 'lucide-react';
import { useSales, useCustomers, useExpenses } from '@/hooks/useData';
import { useCatalog } from '@/hooks/useCatalog';
import { money, moneyShort, num, pct, ago, cx } from '@/lib/format';
import { Card, Stat, Badge, SectionTitle, Empty } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { useChartTheme } from '@/lib/chartColors';
import { healthData, healthScore } from '@/lib/health';
import { useT, tf } from '@/lib/i18n';
import type { Customer } from '@/db/types';

interface Insight {
  id: string; severity: 'critical' | 'warn' | 'good' | 'info';
  title: string; body: string; action?: { label: string; to: string }; icon: ReactNode; impact?: string;
}

/** Insights — a rules engine that reads your data and tells you what to do next. */
export default function Insights() {
  const tt = useT();
  const ct = useChartTheme();
  const sales = useSales() || [];
  const customers = useCustomers() || [];
  const expenses = useExpenses() || [];
  const { products, loading } = useCatalog();
  const s = useSettings();

  // Data + score lib/health.ts se — Dashboard ka Health card bhi wahi
  // istemal karta hai, isliye score do jagah kabhi alag nahi banta.
  const data = useMemo(() => healthData({
    sales: sales as any, products: products as any, customers: customers as any,
    expenses: expenses as any, expiryAlertDays: s.expiryAlertDays,
  }), [sales, products, customers, expenses, s.expiryAlertDays]);

  const insights = useMemo<Insight[]>(() => {
    const L: Insight[] = [];
    const d = data;

    if (d.out.length) L.push({ id: 'out', severity: 'critical', icon: <Package size={16} />, title: tf('{n} items are out of stock', { n: num(d.out.length) }), body: tt('Har out-of-stock item ek lost sale hai. Sabse pehle fast movers reorder kijiye.'), action: { label: tt('Reorder plan'), to: '/reports' }, impact: tt('lost sales') });
    if (d.expired.length) L.push({ id: 'expired', severity: 'critical', icon: <AlertTriangle size={16} />, title: tf('{n} expired items still in stock', { n: num(d.expired.length) }), body: tt('Inhe turant shelf se hataiye — legal risk aur customer trust dono ka sawaal hai.'), action: { label: tt('Open inventory'), to: '/inventory' }, impact: tt('compliance risk') });
    if (d.negMargin.length) L.push({ id: 'neg', severity: 'critical', icon: <TrendingDown size={16} />, title: tf('{n} products sell below cost', { n: num(d.negMargin.length) }), body: tt('Selling price cost se kam hai — har sale par nuksaan. Bulk edit se price fix kar dijiye.'), action: { label: tt('Bulk edit prices'), to: '/inventory' }, impact: tt('direct loss') });
    if (d.overLimit.length) L.push({ id: 'limit', severity: 'warn', icon: <ShieldCheck size={16} />, title: tf('{n} customers crossed their credit limit', { n: num(d.overLimit.length) }), body: tt('Naya udhaar rokiye aur collection call kijiye.'), action: { label: tt('Open khata'), to: '/ledger' }, impact: money(d.overLimit.reduce((t, c) => t + c.credit, 0), s.currency) });
    if (d.dues > 0) L.push({ id: 'dues', severity: d.dues > d.rev30 * 0.2 ? 'warn' : 'info', icon: <PiggyBank size={16} />, title: tf('{amount} udhaar pending hai', { amount: money(d.dues, s.currency) }), body: tt('Ye paisa aapke business me stuck hai. Bulk WhatsApp reminder bhej dijiye.'), action: { label: tt('Send reminders'), to: '/reminders' }, impact: tt('cash flow') });
    if (d.expiring.length) L.push({ id: 'exp', severity: 'warn', icon: <Clock size={16} />, title: tf('{n} items expiring soon', { n: num(d.expiring.length) }), body: tt('Combo offer ya discount lagakar inhe pehle clear kijiye.'), action: { label: tt('Create offer'), to: '/offers' } });
    if (d.deadValue > 0) L.push({ id: 'dead', severity: 'warn', icon: <Package size={16} />, title: tf('{amount} dead stock me phansa hai', { amount: moneyShort(d.deadValue, s.currency) }), body: tf('{n} items 30 din me ek baar bhi nahi bike. Clearance ya vendor return sochiye.', { n: num(d.dead.length) }), action: { label: tt('ABC analysis'), to: '/reports' }, impact: moneyShort(d.deadValue, s.currency) });
    if (d.low.length) L.push({ id: 'low', severity: 'warn', icon: <Package size={16} />, title: tf('{n} items below low-stock level', { n: num(d.low.length) }), body: tt('Purchase order banaiye taaki weekend rush miss na ho.'), action: { label: tt('New PO'), to: '/purchases' } });
    if (d.rev30 && d.discount30 / d.rev30 > 0.08) L.push({ id: 'disc', severity: 'warn', icon: <Percent size={16} />, title: tf('Discounts are {p} of sales', { p: pct((d.discount30 / d.rev30) * 100) }), body: tt('Margin par asar pad raha hai. Cashier discount cap set kijiye.'), action: { label: tt('Security settings'), to: '/settings?tab=security' }, impact: money(d.discount30, s.currency) });
    if (d.margin && d.margin < 15) L.push({ id: 'margin', severity: 'warn', icon: <TrendingDown size={16} />, title: tf('Gross margin only {p}', { p: pct(d.margin) }), body: tt('Top sellers ki pricing review kijiye — 5% margin badhne se profit double ho sakta hai.'), action: { label: tt('Profit report'), to: '/reports' } });
    if (d.growth > 5) L.push({ id: 'growth', severity: 'good', icon: <TrendingUp size={16} />, title: tf('Sales up {p} vs last month', { p: pct(d.growth) }), body: tf('Best day {day} hai aur peak hour {hour}:00 — us waqt extra staff rakhiye.', { day: tt(d.bestDow), hour: d.peak }), action: { label: tt('Forecast'), to: '/reports' } });
    if (d.growth < -5) L.push({ id: 'drop', severity: 'critical', icon: <TrendingDown size={16} />, title: tf('Sales down {p} vs last month', { p: pct(Math.abs(d.growth)) }), body: tt('Lapsed customers ko win-back message bhejiye aur top items ka stock check kijiye.'), action: { label: tt('Win-back campaign'), to: '/reminders' } });
    if (d.lapsed.length) L.push({ id: 'lapsed', severity: 'info', icon: <Users size={16} />, title: tf("{n} customers haven't returned in 45 days", { n: num(d.lapsed.length) }), body: tt('Ek offer message inme se 10-20% wapas laa sakta hai.'), action: { label: tt('Win-back'), to: '/reminders' } });
    if (d.repeatRate) L.push({ id: 'repeat', severity: d.repeatRate > 40 ? 'good' : 'info', icon: <Users size={16} />, title: tf('Repeat rate is {p}', { p: pct(d.repeatRate) }), body: d.repeatRate > 40 ? tt('Bahut accha — loyalty program isi tarah chalne dijiye.') : tt('Loyalty points ya subscription plan se repeat badhaiye.'), action: { label: tt('Subscriptions'), to: '/subscriptions' } });
    if (d.rev30 && d.refunds30 / d.rev30 > 0.03) L.push({ id: 'ref', severity: 'warn', icon: <AlertTriangle size={16} />, title: tf('Refunds are {p} of sales', { p: pct((d.refunds30 / d.rev30) * 100) }), body: tt('Return reasons check kijiye — quality ya wrong-billing issue ho sakta hai.'), action: { label: tt('Returns desk'), to: '/returns' } });
    if (d.exp30 > d.profit30) L.push({ id: 'exp', severity: 'critical', icon: <TrendingDown size={16} />, title: tt('Expenses are higher than gross profit'), body: tt('Is mahine net loss ban raha hai. Fixed costs aur discount policy review kijiye.'), action: { label: tt('P&L'), to: '/reports' }, impact: money(d.exp30 - d.profit30, s.currency) });
    if (!s.appLockPin) L.push({ id: 'pin', severity: 'info', icon: <ShieldCheck size={16} />, title: tt('App lock PIN is not set'), body: tt('Counter chhodte waqt app lock karne ke liye PIN set kijiye.'), action: { label: tt('Set PIN'), to: '/settings?tab=security' } });
    if (d.avgTicket) L.push({ id: 'ticket', severity: 'info', icon: <Sparkles size={16} />, title: tf('Average bill is {amount}', { amount: money(d.avgTicket, s.currency) }), body: tt('Basket affinity report se combo banaiye — average bill 10-15% tak badh sakta hai.'), action: { label: tt('Basket affinity'), to: '/reports' } });

    const order = { critical: 0, warn: 1, good: 2, info: 3 };
    return L.sort((a, b) => order[a.severity] - order[b.severity]);
  }, [data, s]);

  const score = useMemo(() => healthScore(data), [data]);

  const tone = score >= 80 ? 'ok' : score >= 60 ? 'warn' : 'bad';

  if (loading) return <div className="grid h-64 place-items-center text-ink3">{tt('Analysing your business…')}</div>;

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative grid h-24 w-24 shrink-0 place-items-center">
            <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
              <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="9" className="text-surface2" />
              <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" strokeLinecap="round"
                stroke={score >= 80 ? ct.ok : score >= 60 ? ct.warn : ct.bad}
                strokeDasharray={`${(score / 100) * 264} 264`} />
            </svg>
            <div className="text-center">
              <p className={cx('text-2xl font-extrabold', tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : 'text-bad')}>{score}</p>
              <p className="text-[9px] uppercase tracking-wide text-ink3">{tt('health')}</p>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <SectionTitle title={tt('Business insights')} sub={tt('Aapke data se nikale gaye actionable suggestions — sab kuch device par, private')} />
            <div className="flex flex-wrap gap-2">
              <Badge tone="bad">{insights.filter((i) => i.severity === 'critical').length} {tt('critical')}</Badge>
              <Badge tone="warn">{insights.filter((i) => i.severity === 'warn').length} {tt('warnings')}</Badge>
              <Badge tone="ok">{insights.filter((i) => i.severity === 'good').length} {tt('wins')}</Badge>
              <Badge>{insights.filter((i) => i.severity === 'info').length} {tt('ideas')}</Badge>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Revenue (30d)')} value={moneyShort(data.rev30, s.currency)} tone="brand" sub={tf('{v}% vs prev', { v: `${data.growth >= 0 ? '+' : ''}${data.growth.toFixed(1)}` })} icon={<TrendingUp size={16} />} />
        <Stat label={tt('Gross margin')} value={pct(data.margin)} tone={data.margin > 25 ? 'ok' : 'warn'} icon={<Percent size={16} />} />
        <Stat label={tt('Stock value')} value={moneyShort(data.stockValue, s.currency)} tone="warn" icon={<Package size={16} />} />
        <Stat label={tt('Money on udhaar')} value={moneyShort(data.dues, s.currency)} tone="bad" icon={<PiggyBank size={16} />} />
      </div>

      {insights.length === 0 ? <Empty title={tt('Not enough data yet')} sub={tt('Kuch bills banaiye, phir yahan insights aayenge.')} icon={<Sparkles size={22} />} /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {insights.map((i) => (
            <Card key={i.id} className={cx('border-l-4',
              i.severity === 'critical' ? 'border-l-bad' : i.severity === 'warn' ? 'border-l-warn' : i.severity === 'good' ? 'border-l-ok' : 'border-l-brand')}>
              <div className="flex items-start gap-2">
                <span className={cx('mt-0.5 rounded-lg p-1.5',
                  i.severity === 'critical' ? 'bg-bad/10 text-bad' : i.severity === 'warn' ? 'bg-warn/10 text-warn' : i.severity === 'good' ? 'bg-ok/10 text-ok' : 'bg-brand/10 text-brand')}>
                  {i.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-ink">{i.title}</p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-ink2">{i.body}</p>
                  <div className="mt-2 flex items-center gap-2">
                    {i.action && <Link to={i.action.to} className="btn-soft px-2 py-1 text-xs">{i.action.label} <ArrowRight size={12} /></Link>}
                    {i.impact && <span className="text-[11px] text-ink3">{tt('impact:')} {i.impact}</span>}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <SectionTitle title={tt('Quick facts')} />
        <div className="grid gap-2 text-[12px] text-ink2 sm:grid-cols-2">
          <p>• {tt('Peak selling hour:')} <b className="text-ink">{data.peak}:00 – {data.peak + 1}:00</b></p>
          <p>• {tt('Strongest weekday:')} <b className="text-ink">{tt(data.bestDow)}</b></p>
          <p>• {tt('Average bill:')} <b className="text-ink">{money(data.avgTicket, s.currency)}</b></p>
          <p>• {tt('Repeat customer rate:')} <b className="text-ink">{pct(data.repeatRate)}</b></p>
          <p>• {tt('Bills in last 30 days:')} <b className="text-ink">{num(data.d30.length)}</b></p>
          <p>• {tt('Catalogue size:')} <b className="text-ink">{num(products.length)}</b> {tt('products')}</p>
          {customers[0]?.lastVisit && <p>• {tt('Last customer visit:')} <b className="text-ink">{ago(Math.max(...customers.map((c: Customer) => c.lastVisit || 0)))}</b></p>}
          <p>• {tt('Expenses (30d):')} <b className="text-ink">{money(data.exp30, s.currency)}</b></p>
        </div>
      </Card>
    </div>
  );
}
