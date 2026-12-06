import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell,
  BarChart, Bar, CartesianGrid,
} from 'recharts';
import {
  IndianRupee, TrendingUp, ShoppingBag, Users, AlertTriangle, PackageX, CalendarClock,
  Percent, ArrowUpRight, ArrowDownRight, Zap,
} from 'lucide-react';
import { useSales, useCustomers, useExpenses, useOrders, useSubscriptions, useTargets, useTasks } from '@/hooks/useData';
import { money, moneyShort, num, rangeFor, ago, cx } from '@/lib/format';
import { stockState, expiryBuckets } from '@/lib/calc';
import { salesInRange, dailySeries, paymentMix as paymentMixOf, hourlyTotals, topProducts as topProductsOf } from '@/lib/analytics';
import { Card, Stat, SectionTitle, Tabs, Badge, Empty, CountUp } from '@/components/ui';
import { healthData, healthScore, healthNudges } from '@/lib/health';
import { useT, tf } from '@/lib/i18n';
import { HeartPulse, ArrowRight } from 'lucide-react';
import { useCatalog } from '@/hooks/useCatalog';
import { useSettings, useShop } from '@/store/settings';
import { screenAllowed } from '@/lib/systems';
import { buildOwnerReport, sendOwnerReport } from '@/lib/ownerReport';
import { useUnlocked } from '@/lib/integrations';
import { useChartTheme, tooltipStyle } from '@/lib/chartColors';
import { toast } from '@/store/ui';
import { Send, ShieldAlert } from 'lucide-react';
import SaleDetailModal from '@/components/pos/SaleDetailModal';
import type { Sale } from '@/db/types';

export default function Dashboard() {
  const tt = useT();
  const ct = useChartTheme();
  // Pie ke pehle rang theme tokens se (brand/brand2/ok/warn/bad) — accent
  // ya theme badle to chart bhi saath badalta hai; aakhri lime data-rang hai.
  const PIE = [ct.brand, ct.brand2, ct.ok, ct.warn, ct.bad, '#a3e635'];
  const sales = useSales() || [];
  const { products } = useCatalog();
  const [inspectSale, setInspectSale] = useState<Sale | null>(null);
  const customers = useCustomers() || [];
  const expenses = useExpenses() || [];
  const s = useSettings();
  const { system } = useShop();
  const liveOrderList = useOrders() || [];
  const subs = useSubscriptions() || [];
  const [period, setPeriod] = useState<'today' | '7d' | '30d' | '90d'>('7d');
  const targetList = useTargets() || [];
  const taskList = useTasks() || [];

  // --- Today's focus: month target progress + tasks due ---
  const monthKey = new Date().toISOString().slice(0, 7);
  const monthTarget = targetList.find((t: any) => t.period === monthKey && t.scope === 'shop' && t.metric === 'revenue');
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const monthRevenue = sales.filter((x: any) => x.ts >= monthStart && x.status !== 'void').reduce((a: number, x: any) => a + x.total, 0);
  const targetPct = monthTarget ? Math.min(100, (monthRevenue / Math.max(1, monthTarget.value)) * 100) : 0;
  const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const dayOfMonth = new Date().getDate();
  const expectedPct = (dayOfMonth / daysInMonth) * 100;
  const todayStr = new Date().toISOString().slice(0, 10);
  const openTasks = taskList.filter((t: any) => !t.done);
  const tasksDue = openTasks.filter((t: any) => t.due && t.due <= todayStr);

  const liveOrders = liveOrderList.filter((o: any) => !['delivered', 'cancelled'].includes(o.status));
  const dueSubs = subs.filter((x: any) => x.active && x.nextDue <= new Date().toISOString().slice(0, 10));
  const totalDues = customers.reduce((t: number, c: any) => t + Math.max(0, c.credit), 0);
  const outCount = products.filter((p: any) => p.active && stockState(p) === 'out').length;

  const [from, to] = rangeFor(period);
  const inRange = useMemo(() => salesInRange(sales as any, from, to), [sales, from, to]);
  const prev = useMemo(() => {
    const span = to - from;
    return sales.filter((x: any) => x.ts >= from - span && x.ts < from);
  }, [sales, from, to]);

  const sum = (a: any[], k: string) => a.reduce((t, x) => t + (x[k] || 0), 0);
  const revenue = sum(inRange, 'total');
  const prevRevenue = sum(prev, 'total');
  const profit = sum(inRange, 'profit');
  const orders = inRange.length;
  const aov = orders ? revenue / orders : 0;
  const growth = prevRevenue ? ((revenue - prevRevenue) / prevRevenue) * 100 : 0;
  const expenseTotal = expenses.filter((e: any) => e.ts >= from && e.ts <= to).reduce((t: number, e: any) => t + e.amount, 0);

  // Aaj ka Munafa — strictly today: bill profit (already net of COGS)
  // minus today's recorded expenses. Independent of the period selector.
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const todaySales = sales.filter((x: any) => x.ts >= dayStart.getTime() && x.status !== 'void');
  const todayRevenue = sum(todaySales, 'total');
  const todayGross = sum(todaySales, 'profit');
  const todayExp = expenses.filter((e: any) => e.ts >= dayStart.getTime()).reduce((t: number, e: any) => t + e.amount, 0);
  const munafa = todayGross - todayExp;

  // Charts come from the SAME shared aggregation as Reports (lib/analytics),
  // so Dashboard and Reports can never show different numbers.
  const series = useMemo(() => {
    const days = period === 'today' ? 1 : period === '7d' ? 7 : period === '30d' ? 30 : 90;
    return dailySeries(inRange as any, days);
  }, [inRange, period]);

  const payMix = useMemo(() => paymentMixOf(inRange as any), [inRange]);

  const topProducts = useMemo(() => topProductsOf(inRange as any, 6), [inRange]);

  const hourly = useMemo(() => hourlyTotals(inRange as any), [inRange]);

  // Business Health — lib/health.ts ka ek hi hisaab (Insights page se
  // bilkul wahi score; do jagah do number kabhi nahi).
  const health = useMemo(() => healthData({
    sales: sales as any, products: products as any, customers: customers as any,
    expenses: expenses as any, expiryAlertDays: s.expiryAlertDays,
  }), [sales, products, customers, expenses, s.expiryAlertDays]);
  const hScore = healthScore(health);
  const hNudges = healthNudges(health, {
    loyaltyEnabled: s.loyaltyEnabled,
    fmt: (n) => money(n, s.currency), fmtShort: (n) => moneyShort(n, s.currency),
  });

  const lowStock = products.filter((p: any) => stockState(p) === 'low');
  const outStock = products.filter((p: any) => stockState(p) === 'out');
  const expB = useMemo(() => expiryBuckets(products as any, s.expiryAlertDays), [products, s.expiryAlertDays]);
  const dues = customers.filter((c: any) => c.credit > 0);
  const stockValue = products.reduce((t: number, p: any) => t + p.cost * p.stock, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs tabs={[{ id: 'today', label: tt('Today') }, { id: '7d', label: tt('7 days') }, { id: '30d', label: tt('30 days') }, { id: '90d', label: tt('90 days') }]} active={period} onChange={(v) => setPeriod(v as any)} />
        <div className="flex gap-2">
          <Link to="/insights" className="btn-soft"><Zap size={15} /> {tt('Insights')}</Link>
          <Link to="/pos" className="btn-primary"><Zap size={15} /> {tt('New Sale')}</Link>
        </div>
      </div>

      <OwnerStrip />

      {(monthTarget || tasksDue.length > 0) && (
        <Card>
          <SectionTitle title={tt('Aaj ka focus')} sub={tt('Mahine ka target aur aaj ke kaam')} />
          <div className="grid gap-3 lg:grid-cols-2">
            {monthTarget && screenAllowed(system, '/targets') && (
              <Link to="/targets" className="rounded-xl border border-line p-3 hover:border-brand/40">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink3">{tt('Monthly revenue target')}</span>
                  <Badge tone={targetPct >= expectedPct ? 'ok' : 'bad'}>{targetPct.toFixed(0)}%</Badge>
                </div>
                <p className="mt-1 font-mono text-lg font-extrabold text-ink">{moneyShort(monthRevenue, s.currency)} <span className="text-xs font-normal text-ink3">{tt('of')} {moneyShort(monthTarget.value, s.currency)}</span></p>
                <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-surface2">
                  <div className={cx('h-full rounded-full', targetPct >= expectedPct ? 'bg-ok' : 'bg-warn')} style={{ width: `${targetPct}%` }} />
                  <div className="absolute top-0 h-full w-[2px] bg-ink3/60" style={{ left: `${expectedPct}%` }} />
                </div>
                <p className="mt-1 text-[10px] text-ink3">{targetPct >= expectedPct ? tt('Pace se aage ') : tf('Pace se {p}% peeche', { p: (expectedPct - targetPct).toFixed(0) })}</p>
              </Link>
            )}
            <Link to="/tasks" className="rounded-xl border border-line p-3 hover:border-brand/40">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink3">{tt('Tasks due today')}</span>
                <Badge tone={tasksDue.length ? 'warn' : 'ok'}>{num(tasksDue.length)}</Badge>
              </div>
              {tasksDue.length === 0 ? <p className="mt-2 text-xs text-ink3">{tt('Aaj koi pending kaam nahi ')}</p> : (
                <ul className="mt-1.5 space-y-1">
                  {tasksDue.slice(0, 4).map((t: any) => (
                    <li key={t.id} className="truncate text-xs text-ink">• {t.title} {t.priority === 'high' && <span className="text-bad">({tt('high')})</span>}</li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-[10px] text-ink3">{tf('{n} open tasks total', { n: num(openTasks.length) })}</p>
            </Link>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {screenAllowed(system, '/orders') && (
        <Link to="/orders" className={cx('card card-hover flex items-center gap-2 p-3', liveOrders.length && 'ring-1 ring-brand/40')}>
          <span className="rounded-lg bg-brand/10 p-2 text-brand"><Zap size={15} /></span>
          <span className="min-w-0"><span className="block text-sm font-bold text-ink">{tf('{n} live orders', { n: num(liveOrders.length) })}</span>
          <span className="block text-[11px] text-ink3">{tt('kitchen & delivery board')}</span></span>
        </Link>
        )}
        <Link to="/ledger" className={cx('card card-hover flex items-center gap-2 p-3', totalDues > 0 && 'ring-1 ring-bad/40')}>
          <span className="rounded-lg bg-bad/10 p-2 text-bad"><IndianRupee size={15} /></span>
          <span className="min-w-0"><span className="block text-sm font-bold text-ink">{tf('{amount} udhaar', { amount: moneyShort(totalDues, s.currency) })}</span>
          <span className="block text-[11px] text-ink3">{tt('collect from khata')}</span></span>
        </Link>
        {screenAllowed(system, '/subscriptions') && (
        <Link to="/subscriptions" className={cx('card card-hover flex items-center gap-2 p-3', dueSubs.length && 'ring-1 ring-warn/40')}>
          <span className="rounded-lg bg-warn/10 p-2 text-warn"><CalendarClock size={15} /></span>
          <span className="min-w-0"><span className="block text-sm font-bold text-ink">{tf('{n} repeat orders due', { n: num(dueSubs.length) })}</span>
          <span className="block text-[11px] text-ink3">{tt('bill in one tap')}</span></span>
        </Link>
        )}
        <Link to="/inventory" className={cx('card card-hover flex items-center gap-2 p-3', outCount > 0 && 'ring-1 ring-warn/40')}>
          <span className="rounded-lg bg-warn/10 p-2 text-warn"><PackageX size={15} /></span>
          <span className="min-w-0"><span className="block text-sm font-bold text-ink">{tf('{n} out of stock', { n: num(outCount) })}</span>
          <span className="block text-[11px] text-ink3">{tt('reorder now')}</span></span>
        </Link>
      </div>

      <div className={cx('card flex flex-wrap items-center gap-x-6 gap-y-2 p-4', munafa >= 0 ? 'ring-1 ring-ok/40' : 'ring-1 ring-bad/40')}>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink3">{tt('Aaj ka Munafa')}</p>
          <p className={cx('text-3xl font-extrabold', munafa >= 0 ? 'text-ok' : 'text-bad')}><CountUp value={Math.round(munafa)} format={(n) => money(n, s.currency)} /></p>
        </div>
        <div className="flex gap-5 text-xs">
          <span><span className="block text-ink3">{tt('Aaj ki bikri')}</span><b className="text-sm text-ink">{money(todayRevenue, s.currency)}</b> · {tf('{n} bills', { n: todaySales.length })}</span>
          <span><span className="block text-ink3">{tt('Gross profit (COGS ke baad)')}</span><b className="text-sm text-ink">{money(todayGross, s.currency)}</b></span>
          <span><span className="block text-ink3">{tt('Aaj ke kharche')}</span><b className="text-sm text-ink">− {money(todayExp, s.currency)}</b></span>
        </div>
        <span className="ml-auto hidden text-[11px] text-ink3 sm:block">{tt('Munafa = bill profit − aaj ke expenses')}</span>
      </div>

      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <div className="relative grid h-20 w-20 shrink-0 place-items-center">
            <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
              <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="9" className="text-surface2" />
              <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" strokeLinecap="round"
                stroke={hScore >= 80 ? ct.ok : hScore >= 60 ? ct.warn : ct.bad}
                strokeDasharray={`${(hScore / 100) * 264} 264`} />
            </svg>
            <div className="text-center">
              <p className={cx('text-xl font-extrabold', hScore >= 80 ? 'text-ok' : hScore >= 60 ? 'text-warn' : 'text-bad')}>{hScore}</p>
              <p className="text-[8px] uppercase tracking-wide text-ink3">{tt('health')}</p>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <SectionTitle title={tt('Business Health')} sub={tt('Score aur salah — aapke asal data se, har salah ke saath seedha link')}
              right={<Link to="/insights" className="text-[11px] font-bold text-brand">{tt('Poora Insights →')}</Link>} />
            {hNudges.length === 0 ? (
              <p className="flex items-center gap-1.5 text-xs text-ok"><HeartPulse size={14} /> {tt('Sab badhiya chal raha hai — koi salah nahi.')}</p>
            ) : (
              <div className="grid gap-1.5 lg:grid-cols-2">
                {hNudges.slice(0, 4).map((n) => (
                  <Link key={n.id} to={n.to}
                    className={cx('flex items-center gap-2 rounded-xl border px-3 py-2 transition hover:border-brand/40',
                      n.severity === 'critical' ? 'border-bad/30 bg-bad/5' : n.severity === 'warn' ? 'border-warn/30 bg-warn/5' : 'border-line')}>
                    <span className={cx('h-2 w-2 shrink-0 rounded-full', n.severity === 'critical' ? 'bg-bad' : n.severity === 'warn' ? 'bg-warn' : 'bg-brand')} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-ink">{n.title}</span>
                      <span className="block truncate text-[11px] text-ink3">{n.body}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-0.5 text-[11px] font-bold text-brand">{n.actionLabel} <ArrowRight size={11} /></span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Revenue')} value={moneyShort(revenue, s.currency)} icon={<IndianRupee size={16} />}
          sub={<span className={cx('inline-flex items-center gap-0.5 font-bold', growth >= 0 ? 'text-ok' : 'text-bad')}>
            {growth >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}{tf('{v}% vs prev', { v: Math.abs(growth).toFixed(1) })}</span>} />
        <Stat label={tt('Gross Profit')} value={moneyShort(profit, s.currency)} tone="ok" icon={<TrendingUp size={16} />} sub={tf('{v}% margin', { v: revenue ? ((profit / revenue) * 100).toFixed(1) : 0 })} />
        <Stat label={tt('Orders')} value={num(orders)} icon={<ShoppingBag size={16} />} sub={tf('AOV {amount}', { amount: money(aov, s.currency) })} />
        <Stat label={tt('Expenses')} value={moneyShort(expenseTotal, s.currency)} tone="warn" icon={<Percent size={16} />} sub={tf('Net {amount}', { amount: moneyShort(profit - expenseTotal, s.currency) })} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <SectionTitle title={tt('Revenue & profit')} sub={tt('Daily trend')} />
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ left: 0, right: 6, top: 6 }}>
                <defs>
                  <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={ct.brand} stopOpacity={0.5} />
                    <stop offset="100%" stopColor={ct.brand} stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={ct.ok} stopOpacity={0.4} />
                    <stop offset="100%" stopColor={ct.ok} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 10, fill: ct.tick }} axisLine={false} tickLine={false} minTickGap={18} />
                <YAxis tick={{ fontSize: 10, fill: ct.tick }} axisLine={false} tickLine={false} tickFormatter={(v) => moneyShort(v, '')} />
                <Tooltip contentStyle={tooltipStyle(ct)} formatter={(v: any) => money(v as number, s.currency)} />
                <Area type="monotone" dataKey="revenue" stroke={ct.brand} strokeWidth={2} fill="url(#g1)" />
                <Area type="monotone" dataKey="profit" stroke={ct.ok} strokeWidth={2} fill="url(#g2)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <SectionTitle title={tt('Payment mix')} sub={tt('Share of revenue')} />
          {sales.length === 0 ? <Empty title={tt('No sales yet')} /> : payMix.length === 0 ? (
            <div className="grid h-56 place-items-center text-xs text-ink3">{tt('No sales in this period — pick a wider range.')}</div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={payMix} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={3} stroke="none">
                    {payMix.map((_, i) => <Cell key={i} fill={PIE[i % PIE.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle(ct)} formatter={(v: any) => money(v as number, s.currency)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {payMix.map((p, i) => (
              <span key={p.name} className="flex items-center gap-1.5 text-[11px] text-ink2">
                <span className="h-2 w-2 rounded-full" style={{ background: PIE[i % PIE.length] }} />{p.name}
              </span>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card>
          <SectionTitle title={tt('Hourly heatmap')} sub={tt('Peak billing hours')} />
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourly} margin={{ left: 0, right: 4 }}>
                <XAxis dataKey="h" tick={{ fontSize: 9, fill: ct.tick }} axisLine={false} tickLine={false} interval={2} />
                <YAxis tick={{ fontSize: 9, fill: ct.tick }} axisLine={false} tickLine={false} tickFormatter={(v) => moneyShort(v, '')} />
                <Tooltip cursor={{ fill: ct.grid }} contentStyle={tooltipStyle(ct)} formatter={(v: any) => money(v as number, s.currency)} />
                <Bar dataKey="v" fill={ct.brand2} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <SectionTitle title={tt('Top products')} sub={tt('By revenue')} right={<Link to="/reports" className="text-[11px] font-bold text-brand">{tt('All →')}</Link>} />
          <div className="space-y-2">
            {topProducts.length === 0 && (sales.length === 0 ? <Empty title={tt('No data')} /> : <p className="text-xs text-ink3">{tt('No sales in this period.')}</p>)}
            {topProducts.map((p, i) => (
              <div key={p.name} className="flex items-center gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-surface2 text-[11px] font-bold text-ink3">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-ink">{p.name}</p>
                  <div className="mt-1 h-1.5 rounded-full bg-surface2">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${(p.revenue / topProducts[0].revenue) * 100}%` }} />
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-ink2">{moneyShort(p.revenue, s.currency)}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <SectionTitle title={tt('Attention needed')} sub={tt('Live alerts')} />
          <div className="space-y-2">
            <AlertRow to="/inventory" icon={<PackageX size={15} />} tone="bad" label={tt('Out of stock')} value={outStock.length} />
            <AlertRow to="/inventory" icon={<AlertTriangle size={15} />} tone="warn" label={tt('Low stock')} value={lowStock.length} />
            <AlertRow to="/inventory?tab=expiry" icon={<CalendarClock size={15} />} tone="warn" label={tt('Expiring soon')} value={expB.soon.length} />
            <AlertRow to="/inventory?tab=expiry" icon={<CalendarClock size={15} />} tone="bad" label={tt('Already expired')} value={expB.expired.length} />
            <AlertRow to="/customers" icon={<Users size={15} />} tone="brand" label={tt('Credit dues')} value={dues.length} />
            <div className="mt-3 rounded-xl border border-line bg-surface2/60 p-3">
              <p className="text-[11px] uppercase tracking-wider text-ink3">{tt('Stock valuation (cost)')}</p>
              <p className="text-lg font-extrabold text-ink">{money(stockValue, s.currency)}</p>
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <SectionTitle title={tt('Recent invoices')} right={<Link to="/sales" className="text-[11px] font-bold text-brand">{tt('View all →')}</Link>} />
        <div className="divide-y divide-line">
          {sales.slice(0, 8).map((x: Sale) => (
            <button key={x.id} type="button" onClick={() => setInspectSale(x)} className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left transition hover:bg-surface2/60">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{x.invoiceNo} <span className="text-ink3">· {x.customerName ?? tt('Walk-in')}</span></p>
                <p className="text-[11px] text-ink3">{ago(x.ts)} · {tf('{n} items', { n: x.lines.length })} · {x.payMode}</p>
              </div>
              {x.status !== 'completed' && <Badge tone="bad">{x.status}</Badge>}
              <span className="font-mono text-sm font-bold text-ink">{money(x.total, s.currency)}</span>
            </button>
          ))}
          {sales.length === 0 && <Empty title={tt('No sales recorded')} sub={tt('Head to Billing to create your first invoice.')} />}
        </div>
      </Card>
      <SaleDetailModal sale={inspectSale} onClose={() => setInspectSale(null)} />
    </div>
  );
}

/** Phase G6 — Owner report strip + backup ki chetaavni (jo lagu hai wahi). */
function OwnerStrip() {
  const tt = useT();
  const lastBackup = useSettings((x) => x.lastBackup);
  const reminderDays = useSettings((x) => x.backupReminderDays);
  const anyChannel = useUnlocked('telegram') || useUnlocked('ntfy') || useUnlocked('discord') || useUnlocked('slack') || useUnlocked('email') || useUnlocked('webhook') || useUnlocked('whatsapp');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const backupDue = !lastBackup || Date.now() - lastBackup > (reminderDays || 7) * 86400000;
  if (!backupDue && !anyChannel) return null;
  return (
    <div className="space-y-2">
      {backupDue && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm">
          <ShieldAlert className="text-warn" size={18} />
          <span className="flex-1">{lastBackup ? tf('Backup liye hue {n} din ho gaye.', { n: Math.floor((Date.now() - lastBackup) / 86400000) }) : tt('Abhi tak koi backup nahi liya gaya.')} {tt('Phone kho gaya to dukaan ka data bhi jayega.')}</span>
          <Link to="/settings?tab=backup" className="btn-primary px-4 py-2">{tt('Abhi backup lo')}</Link>
        </div>
      )}
      {anyChannel && (
        <Card>
          <SectionTitle title={tt('Owner Report')} sub={tt('Aaj ki report jude hue channels par bhejo')}
            right={<div className="flex gap-2">
              <button className="btn-soft" onClick={async () => setText((await buildOwnerReport()).text)}>{tt('Preview')}</button>
              <button className="btn-primary" disabled={busy} onClick={async () => { setBusy(true); const sent = await sendOwnerReport(); toast(sent.length ? tf('Report gaya: {channels}', { channels: sent.join(', ') }) : tt('Koi channel toggle on nahi'), sent.length ? 'ok' : 'warn'); setBusy(false); }}><Send size={15} /> {busy ? tt('Bhej raha…') : tt('Bhejo')}</button>
            </div>} />
          {text && <pre className="whitespace-pre-wrap rounded-xl bg-surface2 p-3 text-xs leading-relaxed text-ink2">{text}</pre>}
        </Card>
      )}
    </div>
  );
}

function AlertRow({ to, icon, label, value, tone }: any) {
  const tones: any = { bad: 'text-bad bg-bad/10', warn: 'text-warn bg-warn/10', brand: 'text-brand bg-brand/10' };
  return (
    <Link to={to} className="flex items-center gap-2.5 rounded-xl border border-line px-3 py-2 transition hover:border-brand/40">
      <span className={cx('grid h-7 w-7 place-items-center rounded-lg', tones[tone])}>{icon}</span>
      <span className="flex-1 text-xs font-semibold text-ink2">{label}</span>
      <span className="text-sm font-extrabold text-ink">{value}</span>
    </Link>
  );
}
