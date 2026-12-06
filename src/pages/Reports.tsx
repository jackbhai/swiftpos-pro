import { useMemo, useState, type ReactNode } from 'react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { Download, FileText, TrendingUp, Percent, Package } from 'lucide-react';
import { useSales, useCustomers, useExpenses, useStaff, useVendors, useRecipes, useStockLogList, useWriteOffList, useOrders, useHolds } from '@/hooks/useData';
import { tableTurnover, dishMix, categoryMix, waiterPerformance, avgKotPrepMinutes, voidReasonReport } from '@/lib/rms';
import { useShop } from '@/store/settings';
import { varianceReport } from '@/lib/variance';
import { h1Register, isScheduledDrug } from '@/lib/pharmacy';
import { money, moneyShort, num, rangeFor, dt, pct } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { Card, Stat, Tabs, SectionTitle, Empty } from '@/components/ui';
import { useCatalog } from '@/hooks/useCatalog';
import { useSettings } from '@/store/settings';
import { expiryBuckets, stockState } from '@/lib/calc';
import { salesInRange, dailySeries, topProducts as topProductsOf, customerStats } from '@/lib/analytics';
import { doctorSales, expiryReturnList } from '@/lib/pharmacy';
import { channelProfit } from '@/lib/foodcost';
import { printHTML } from '@/lib/receipt';
import { useChartTheme, tooltipStyle } from '@/lib/chartColors';
import { ABCReport, MixReport, BasketReport, ForecastReport } from '@/components/reports/Advanced';
import { deadStock } from '@/lib/abc';
import { db } from '@/db/db';
import { toast } from '@/store/ui';
import { useT, tf, t } from '@/lib/i18n';

const TABS = [
  { id: 'sales', label: 'Sales' }, { id: 'products', label: 'Products' }, { id: 'gst', label: 'GST' },
  { id: 'profit', label: 'Profit & loss' }, { id: 'customers', label: 'Customers' },
  { id: 'stock', label: 'Stock health' }, { id: 'dead', label: 'Dead stock' }, { id: 'staff', label: 'Staff' },
  { id: 'doctors', label: 'Doctors' }, { id: 'channels', label: 'Channels' },
  { id: 'variance', label: 'Variance' }, { id: 'h1', label: 'H1 register' },
  { id: 'abc', label: 'ABC analysis' }, { id: 'mix', label: 'Demand mix' },
  { id: 'basket', label: 'Basket affinity' }, { id: 'forecast', label: 'Forecast' },
  { id: 'restaurant', label: 'Restaurant' },
];

export default function Reports() {
  const sales = useSales() || [];
  const { products } = useCatalog();
  const customers = useCustomers() || [];
  const vendors = useVendors() || [];
  const expenses = useExpenses() || [];
  const staff = useStaff() || [];
  const recipes = useRecipes() || [];
  const stockLogs = useStockLogList() || [];
  const writeOffs = useWriteOffList() || [];
  const ordersAll = useOrders() || [];
  const holdsAll = useHolds() || [];
  const { modules } = useShop();
  const s = useSettings();
  const tt = useT();
  const [tab, setTab] = useState('sales');
  const [deadDays, setDeadDays] = useState<30 | 60 | 90>(30);
  const [period, setPeriod] = useState<'7d' | '30d' | '90d' | 'month' | 'year' | 'all'>('30d');
  const [from, to] = rangeFor(period as any);
  const list = useMemo(() => salesInRange(sales as any, from, to), [sales, from, to]);

  const revenue = list.reduce((t: number, x: any) => t + x.total, 0);
  const profit = list.reduce((t: number, x: any) => t + x.profit, 0);
  const expenseTotal = expenses.filter((e: any) => e.ts >= from && e.ts <= to).reduce((t: number, e: any) => t + e.amount, 0);
  const gst = list.reduce((t: number, x: any) => t + x.gstAmount, 0);

  // Same shared helpers as the Dashboard charts (lib/analytics).
  const daily = useMemo(() => {
    const first = list.length ? Math.min(...list.map((x: any) => x.ts)) : to;
    const days = Math.min(366, Math.max(1, Math.ceil((to - Math.max(from, first)) / 864e5) + 1));
    return dailySeries(list as any, days, to);
  }, [list, from, to]);

  const productStats = useMemo(() => topProductsOf(list as any, 100000), [list]);

  const gstSlabs = useMemo(() => {
    const m = new Map<number, any>();
    list.forEach((x: any) => x.lines.forEach((l: any) => {
      const r = m.get(l.gst) || { slab: l.gst + '%', taxable: 0, cgst: 0, sgst: 0, total: 0 };
      const gross = l.price * l.qty - (l.discount || 0);
      const tax = s.taxInclusive ? (gross * l.gst) / (100 + l.gst) : (gross * l.gst) / 100;
      r.taxable += gross - (s.taxInclusive ? tax : 0); r.cgst += tax / 2; r.sgst += tax / 2; r.total += gross;
      m.set(l.gst, r);
    }));
    return [...m.values()].sort((a, b) => parseFloat(a.slab) - parseFloat(b.slab));
  }, [list, s.taxInclusive]);

  const staffStats = useMemo(() => {
    const m = new Map<string, any>();
    list.forEach((x: any) => {
      const k = x.staffName ?? tt('Unassigned');
      const r = m.get(k) || { name: k, orders: 0, revenue: 0, profit: 0 };
      r.orders++; r.revenue += x.total; r.profit += x.profit; m.set(k, r);
    });
    return [...m.values()].sort((a, b) => b.revenue - a.revenue);
  }, [list]);

  // Visits/spend computed from the period's actual sale records — the
  // stored counters on the customer row are never trusted for reporting.
  const custStats = useMemo(() => {
    const stats = customerStats(list as any);
    return customers
      .map((c: any) => ({ ...c, dynVisits: stats.get(c.id)?.orders ?? 0, dynSpend: stats.get(c.id)?.spend ?? 0 }))
      .sort((a: any, b: any) => b.dynSpend - a.dynSpend).slice(0, 25);
  }, [customers, list]);
  const expB = useMemo(() => expiryBuckets(products as any, s.expiryAlertDays), [products, s.expiryAlertDays]);
  // Phase E — pharmacy doctor-wise sales + distributor expiry returns,
  // and per-channel profitability with platform commissions.
  const doctorStats = useMemo(() => doctorSales(list as any), [list]);
  const expiryGroups = useMemo(() => expiryReturnList(products as any, vendors as any, s.expiryAlertDays), [products, vendors, s.expiryAlertDays]);
  const channelRows = useMemo(() => channelProfit(list as any, { delivery: s.deliveryCommissionPct, online: s.onlineCommissionPct }), [list, s.deliveryCommissionPct, s.onlineCommissionPct]);
  // Phase I — theoretical vs actual variance + Schedule H1 register.
  const varianceRows = useMemo(() => varianceReport(
    recipes as any, list as any,
    (stockLogs as any[]).filter((l) => l.ts >= from && l.ts <= to),
    (writeOffs as any[]).filter((w) => w.ts >= from && w.ts <= to),
    products as any, from, to, s.varianceThresholdPct || 20,
  ), [recipes, list, stockLogs, writeOffs, products, from, to, s.varianceThresholdPct]);
  const h1Rows = useMemo(() => h1Register(list as any, products as any), [list, products]);
  const showH1 = s.systemId === 'pharmacy' || products.some((p: any) => isScheduledDrug(p)) || h1Rows.length > 0;
  const visibleTabs = TABS.filter((t) =>
    (t.id !== 'doctors' || doctorStats.length > 0) &&
    (t.id !== 'variance' || recipes.length > 0) &&
    (t.id !== 'h1' || showH1) &&
    (t.id !== 'restaurant' || !!modules.tables));

  // RMS reports — sab hisaab lib/rms.ts ke pure functions se (ek hi jagah).
  const rmsTables = useMemo(() => tableTurnover(list as any), [list]);
  const rmsDishes = useMemo(() => dishMix(list as any).slice(0, 15), [list]);
  const rmsCats = useMemo(() => categoryMix(list as any, products as any), [list, products]);
  const rmsWaiters = useMemo(() => waiterPerformance(list as any), [list]);
  const rmsAvgKot = useMemo(() => avgKotPrepMinutes((ordersAll as any[]).filter((o) => o.ts >= from && o.ts <= to)), [ordersAll, from, to]);
  const rmsVoids = useMemo(() => {
    const rows = voidReasonReport(list as any, (ordersAll as any[]).filter((o) => o.ts >= from && o.ts <= to));
    const extra = new Map<string, number>();
    (holdsAll as any[]).forEach((h) => Object.values(h.voidReasons ?? {}).forEach((r: any) => extra.set(String(r), (extra.get(String(r)) ?? 0) + 1)));
    extra.forEach((count, reason) => {
      const row = rows.find((r) => r.reason === reason);
      if (row) row.count += count; else rows.push({ reason, count, amount: 0 });
    });
    return rows.sort((a, b) => b.count - a.count);
  }, [list, ordersAll, holdsAll, from, to]);

  const printReturnMemo = (g: (typeof expiryGroups)[number]) => printHTML(`<html><head><meta charset="utf-8"><title>Expiry return memo</title><style>
    body{font-family:system-ui,Arial;padding:24px;color:#111}table{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px}
    td,th{border:1px solid #ccc;padding:6px}.r{text-align:right}.muted{color:#666;font-size:11px}</style></head><body>
    <h2 style="margin:0">${s.shopName} — Expiry Return Memo</h2>
    <p class=muted>Distributor: <b>${g.vendorName}</b> · ${new Date().toLocaleDateString('en-IN')} · near-expiry (≤ ${s.expiryAlertDays} din) + expired stock</p>
    <table><thead><tr><th>Item</th><th>Batch</th><th>Expiry</th><th class=r>Qty</th><th class=r>Rate</th><th class=r>Value</th></tr></thead><tbody>
    ${g.items.map(({ product: p, qty, value }) => `<tr><td>${p.name}</td><td>${p.batch ?? ''}</td><td>${p.expiry ?? ''}</td><td class=r>${qty}</td><td class=r>${p.cost.toFixed(2)}</td><td class=r>${value.toFixed(2)}</td></tr>`).join('')}
    </tbody></table>
    <p style="text-align:right;font-weight:700">Total credit expected: ${(s.currency || '₹')}${g.totalValue.toFixed(2)}</p>
    <p class=muted>Received by distributor: ______________ · Sign: ______________</p></body></html>`);
  const dead = useMemo(() => {
    const sold = new Set<string>();
    list.forEach((x: any) => x.lines.forEach((l: any) => sold.add(l.productId)));
    return products.filter((p: any) => !sold.has(p.id) && p.stock > 0).sort((a: any, b: any) => b.stock * b.cost - a.stock * a.cost);
  }, [products, list]);
  // Dead Stock tab — apni khud ki khidki (aaj se pichhle 30/60/90 din),
  // period selector se alag. Hisab lib/abc.ts se (ek hi jagah).
  const deadR = useMemo(() => deadStock(products as any, sales as any, deadDays), [products, sales, deadDays]);

  const ct = useChartTheme();
  const chartTip = { contentStyle: tooltipStyle(ct) };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Revenue')} value={moneyShort(revenue, s.currency)} icon={<TrendingUp size={16} />} sub={tf('{n} bills', { n: list.length })} />
        <Stat label={tt('Gross profit')} value={moneyShort(profit, s.currency)} tone="ok" sub={tf('{p} margin', { p: pct(revenue ? (profit / revenue) * 100 : 0) })} />
        <Stat label={tt('GST collected')} value={moneyShort(gst, s.currency)} tone="warn" icon={<Percent size={16} />} />
        <Stat label={tt('Net profit')} value={moneyShort(profit - expenseTotal, s.currency)} tone={profit - expenseTotal >= 0 ? 'ok' : 'bad'} sub={tf('Expenses {amount}', { amount: moneyShort(expenseTotal, s.currency) })} />
      </div>

      <Card className="flex flex-wrap items-center gap-2">
        <Tabs active={period} onChange={(v) => setPeriod(v as any)} tabs={[
          { id: '7d', label: '7d' }, { id: '30d', label: '30d' }, { id: '90d', label: '90d' },
          { id: 'month', label: tt('Month') }, { id: 'year', label: tt('Year') }, { id: 'all', label: tt('All') }]} />
      </Card>

      <Card pad={false} className="p-3"><Tabs active={tab} onChange={setTab} tabs={visibleTabs.map((x) => ({ ...x, label: tt(x.label) }))} /></Card>

      {tab === 'sales' && (
        <>
          <Card>
            <SectionTitle title={tt('Daily revenue vs profit')} right={<button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('daily-sales.csv', daily)}><Download size={13} /> CSV</button>} />
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily} margin={{ left: -20, right: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: ct.tick }} axisLine={false} tickLine={false} minTickGap={16} />
                  <YAxis tick={{ fontSize: 10, fill: ct.tick }} axisLine={false} tickLine={false} tickFormatter={(v) => moneyShort(v, '')} />
                  <Tooltip {...chartTip} formatter={(v: any) => money(v as number, s.currency)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} formatter={(v: string) => tt(v)} />
                  <Bar dataKey="revenue" fill={ct.brand} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="profit" fill={ct.ok} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card>
            <SectionTitle title={tt('Order count trend')} />
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={daily} margin={{ left: -26, right: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: ct.tick }} axisLine={false} tickLine={false} minTickGap={16} />
                  <YAxis tick={{ fontSize: 10, fill: ct.tick }} axisLine={false} tickLine={false} />
                  <Tooltip {...chartTip} />
                  <Line type="monotone" dataKey="orders" stroke={ct.brand2} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}

      {tab === 'products' && (
        <Card pad={false}>
          <div className="flex items-center justify-between p-3">
            <SectionTitle title={tt('Product performance')} sub={tf('{n} products sold', { n: productStats.length })} />
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('product-performance.csv', productStats)}><Download size={13} /> CSV</button>
          </div>
          <Table head={[tt('Product'), tt('Qty'), tt('Revenue'), tt('Profit'), tt('Margin')]} rows={productStats.slice(0, 60).map((p) => [
            p.name, num(p.qty), money(p.revenue, s.currency), money(p.profit, s.currency), pct(p.revenue ? (p.profit / p.revenue) * 100 : 0),
          ])} />
        </Card>
      )}

      {tab === 'gst' && (
        <Card pad={false}>
          <div className="flex items-center justify-between p-3">
            <SectionTitle title={tt('GST summary (GSTR-1 style)')} sub={`${dt(from)} → ${dt(to)}`} />
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('gst-summary.csv', gstSlabs)}><FileText size={13} /> CSV</button>
          </div>
          <Table head={[tt('Slab'), tt('Taxable'), 'CGST', 'SGST', tt('Gross')]} rows={gstSlabs.map((g) => [
            g.slab, money(g.taxable, s.currency), money(g.cgst, s.currency), money(g.sgst, s.currency), money(g.total, s.currency),
          ])} />
          <div className="border-t border-line p-3 text-xs text-ink3">GSTIN {s.gstin || '—'} · {s.taxInclusive ? tt('Prices are tax inclusive') : tt('Tax added on top')}</div>
        </Card>
      )}

      {tab === 'profit' && (
        <Card>
          <SectionTitle title={tt('Profit & loss statement')} />
          <div className="space-y-1.5 text-sm">
            <PL label={tt('Gross revenue')} v={revenue} />
            <PL label={tt('Cost of goods sold')} v={-(revenue - profit)} />
            <PL label={tt('Gross profit')} v={profit} bold />
            <PL label={tt('Operating expenses')} v={-expenseTotal} />
            <PL label={tt('Net profit')} v={profit - expenseTotal} bold big />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={tt('Gross margin')} value={pct(revenue ? (profit / revenue) * 100 : 0)} />
            <Stat label={tt('Net margin')} value={pct(revenue ? ((profit - expenseTotal) / revenue) * 100 : 0)} />
            <Stat label={tt('Avg ticket')} value={money(list.length ? revenue / list.length : 0, s.currency)} />
            <Stat label={tt('Expense ratio')} value={pct(revenue ? (expenseTotal / revenue) * 100 : 0)} />
          </div>
        </Card>
      )}

      {tab === 'customers' && (
        <Card pad={false}>
          <div className="flex items-center justify-between p-3"><SectionTitle title={tt('Top customers')} /><button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('top-customers.csv', custStats.map((c: any) => ({ name: c.name, phone: c.phone, spend: c.dynSpend, visits: c.dynVisits, points: c.points, credit: c.credit })))}><Download size={13} /></button></div>
          <Table head={[tt('Customer'), tt('Visits'), tt('Spend'), tt('Points'), tt('Credit')]} rows={custStats.map((c: any) => [
            c.name, num(c.dynVisits), money(c.dynSpend, s.currency), num(c.points), money(c.credit, s.currency)])} />
        </Card>
      )}

      {tab === 'stock' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={tt('Dead stock items')} value={num(dead.length)} tone="warn" icon={<Package size={16} />} />
            <Stat label={tt('Dead stock value')} value={moneyShort(dead.reduce((t: number, p: any) => t + p.cost * p.stock, 0), s.currency)} tone="bad" />
            <Stat label={tt('Low stock')} value={num(products.filter((p: any) => stockState(p) === 'low').length)} tone="warn" />
            <Stat label={tt('Expiring soon')} value={num(expB.soon.length)} tone="warn" />
            <Stat label={tt('Already expired')} value={num(expB.expired.length)} tone="bad" />
          </div>
          <Card pad={false}>
            <div className="flex items-center justify-between p-3"><SectionTitle title={tt('Dead stock (no sales in period)')} /><button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('dead-stock.csv', dead.map((p: any) => ({ name: p.name, stock: p.stock, cost: p.cost, value: p.stock * p.cost })))}><Download size={13} /></button></div>
            <Table head={[tt('Product'), tt('Stock'), tt('Cost'), tt('Locked value')]} rows={dead.slice(0, 50).map((p: any) => [
              p.name, `${p.stock} ${p.unit}`, money(p.cost, s.currency), money(p.stock * p.cost, s.currency)])} />
          </Card>
          {expiryGroups.length > 0 && (
            <Card>
              <SectionTitle title={tt('Distributor expiry returns')} sub={tt('Near-expiry + expired stock, distributor-wise — return memo print karke credit note lijiye')} />
              <div className="space-y-2">
                {expiryGroups.map((g) => (
                  <div key={g.vendorId || 'none'} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{g.vendorName}</p>
                      <p className="text-[11px] text-ink3">{tf('{n} items · {q} units · {names}', { n: g.items.length, q: num(g.totalQty), names: g.items.slice(0, 3).map((i) => i.product.name).join(', ') + (g.items.length > 3 ? '…' : '') })}</p>
                    </div>
                    <span className="font-mono text-sm font-bold text-bad">{money(g.totalValue, s.currency)}</span>
                    <button className="btn-soft px-2 py-1 text-xs" onClick={() => downloadCSV(`expiry-return-${g.vendorName.replace(/\W+/g, '-')}.csv`, g.items.map(({ product: p, qty, value }) => ({ item: p.name, batch: p.batch ?? '', expiry: p.expiry ?? '', qty, cost: p.cost, value })))}>CSV</button>
                    <button className="btn-primary px-2 py-1 text-xs" onClick={() => printReturnMemo(g)}>{tt('Print memo')}</button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      {tab === 'dead' && (
        <>
          <p className="rounded-xl border border-line bg-surface2/50 px-3 py-2 text-xs leading-relaxed text-ink2">
            <b className="text-ink">{tt('Kya matlab:')}</b> {tt('Ye wo items hain jinpar paisa kharcha hua pada hai par bikri band hai — jitne din se nahi bike, utna purana fasa hua paisa. Inhe clearance me nikalein, combo me jodein ya supplier ko wapas karein — shelf ki jagah aur paisa dono free hoga.')}
          </p>
          <Card className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ink2">{tt('Pichhle kitne din se nahi bika?')}</span>
            <Tabs active={String(deadDays)} onChange={(v) => setDeadDays(+v as 30 | 60 | 90)} tabs={[
              { id: '30', label: tt('30 din') }, { id: '60', label: tt('60 din') }, { id: '90', label: tt('90 din') }]} />
          </Card>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat label={tt('Dead items')} value={num(deadR.items.length)} tone="warn" icon={<Package size={16} />} />
            <Stat label={tt('Fasa hua paisa (cost par)')} value={moneyShort(deadR.totalValue, s.currency)} tone="bad" />
            <Stat label={tt('Kul stock value ka hissa')} value={pct(products.reduce((t: number, p: any) => t + p.cost * p.stock, 0) ? (deadR.totalValue / Math.max(1, products.reduce((t: number, p: any) => t + p.cost * p.stock, 0))) * 100 : 0)} tone="warn" />
          </div>
          <Card pad={false}>
            <div className="flex items-center justify-between p-3">
              <SectionTitle title={tf('Dead stock — {days} din se koi bikri nahi', { days: deadDays })} sub={tt('Sabse zyada fase paise wala item sabse upar')} />
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('dead-stock.csv', deadR.items.map((i) => ({ name: i.product.name, stock: i.product.stock, cost: i.product.cost, locked_value: i.stuckValue, last_sold: i.lastSoldTs ? dt(i.lastSoldTs) : 'kabhi nahi' })))}><Download size={13} /> CSV</button>
            </div>
            {deadR.items.length === 0
              ? <Empty title={tt('Koi dead stock nahi')} sub={tf('Pichhle {days} din me har stocked item kam se kam ek baar bika hai. Badhai!', { days: deadDays })} />
              : <Table head={[tt('Product'), tt('Stock'), tt('Cost'), tt('Fasa paisa'), tt('Aakhri bikri'), tt('Action')]} rows={deadR.items.slice(0, 100).map((i) => [
                  i.product.name, `${i.product.stock} ${i.product.unit}`, money(i.product.cost, s.currency), money(i.stuckValue, s.currency),
                  i.lastSoldTs ? dt(i.lastSoldTs) : tt('Kabhi nahi'),
                  <button
                    key={i.product.id}
                    type="button"
                    className="chip py-1 text-[11px] text-brand hover:border-brand"
                    onClick={async () => {
                      const nextPrice = Math.max(1, +(i.product.price * 0.8).toFixed(2));
                      await db.products.update(i.product.id, { price: nextPrice, updatedAt: Date.now() });
                      toast(`${i.product.name} → ${money(nextPrice, s.currency)} (-20%)`);
                    }}
                  >
                    {tt('Clearance -20%')}
                  </button>,
                ])} />}
          </Card>
        </>
      )}

      {tab === 'doctors' && (
        <Card pad={false}>
          <div className="flex items-center justify-between p-3">
            <SectionTitle title={tt('Doctor-wise sales')} sub={tt('Kis doctor ke prescription se kitni sale — pharmacy')} />
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('doctor-sales.csv', doctorStats.map((d) => ({ doctor: d.doctor, bills: d.bills, revenue: +d.revenue.toFixed(2) })))}><Download size={13} /> CSV</button>
          </div>
          <Table head={[tt('Doctor'), tt('Bills'), tt('Revenue'), tt('Avg bill')]} rows={doctorStats.map((d) => [
            d.doctor, num(d.bills), money(d.revenue, s.currency), money(d.bills ? d.revenue / d.bills : 0, s.currency)])} />
        </Card>
      )}

      {tab === 'variance' && (
        <Card pad={false}>
          <div className="flex flex-wrap items-center justify-between gap-2 p-3">
            <SectionTitle title={tt('Variance report — recipe vs asal khapat')} sub={tf('Theoretical (recipe × biki hui dishes) vs actual (production + wastage) · flag > {p}% (Settings se badal sakte hain)', { p: s.varianceThresholdPct })} />
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('variance.csv', varianceRows.map((r) => ({ ingredient: r.name, unit: r.unit, theoretical: r.theoretical, actual: r.actual, variance_pct: r.variancePct, cost_impact: r.costImpact })))}><Download size={13} /> CSV</button>
          </div>
          {varianceRows.length === 0
            ? <Empty title={tt('Is period me production data nahi')} sub={tt('Recipes se production karein — phir theoretical vs actual yahan dikhega.')} />
            : <Table head={[tt('Ingredient'), tt('Theoretical'), tt('Actual'), tt('Variance'), tt('Cost impact'), tt('Flag')]} rows={varianceRows.map((r) => [
                `${r.name} (${r.unit})`, num(r.theoretical), num(r.actual),
                `${r.variancePct > 0 ? '+' : ''}${num(r.variancePct)}%`, money(r.costImpact, s.currency),
                r.over ? tt(' Zyada khapat') : tt('✓ Normal'),
              ])} />}
        </Card>
      )}

      {tab === 'h1' && (
        <Card pad={false}>
          <div className="flex flex-wrap items-center justify-between gap-2 p-3">
            <SectionTitle title={tt('Schedule H / H1 register')} sub={tt('Kanuni register — har scheduled dawa ki sale, doctor, patient aur Rx ke saath. Print karke file karein.')} />
            <div className="flex gap-2">
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('h1-register.csv', h1Rows.map((r) => ({ date: dt(r.ts), invoice: r.invoiceNo, drug: r.productName, schedule: r.schedule, batch: r.batch, qty: r.qty, doctor: r.doctor, patient: r.patient, rx: r.rxNo })))}><Download size={13} /> CSV</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => printHTML(`<html><head><meta charset="utf-8"><title>H1 Register</title><style>body{font-family:system-ui,Arial;padding:24px;color:#111}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:10px}td,th{border:1px solid #999;padding:5px}.r{text-align:right}</style></head><body><h2>${s.shopName} — Schedule H/H1 Register</h2><p>${dt(from)} → ${dt(to)}</p><table><tr><th>Date</th><th>Invoice</th><th>Drug</th><th>Sch</th><th>Batch</th><th class="r">Qty</th><th>Doctor</th><th>Patient</th><th>Rx no.</th></tr>${h1Rows.map((r) => `<tr><td>${dt(r.ts)}</td><td>${r.invoiceNo}</td><td>${r.productName}</td><td>${r.schedule}</td><td>${r.batch}</td><td class="r">${r.qty}</td><td>${r.doctor}</td><td>${r.patient}</td><td>${r.rxNo}</td></tr>`).join('')}</table></body></html>`)}><FileText size={13} /> {tt('Print register')}</button>
            </div>
          </div>
          {h1Rows.length === 0
            ? <Empty title={tt('Is period me koi H/H1 sale nahi')} sub={tt('Schedule H/H1 tag wali dawa bikegi to register apne aap banega.')} />
            : <Table head={[tt('Date'), tt('Invoice'), tt('Drug'), tt('Sch'), tt('Batch'), tt('Qty'), tt('Doctor'), tt('Patient'), 'Rx']} rows={h1Rows.map((r) => [
                dt(r.ts), r.invoiceNo, r.productName, r.schedule, r.batch || '—', num(r.qty), r.doctor || '—', r.patient || '—', r.rxNo || '—',
              ])} />}
        </Card>
      )}

      {tab === 'channels' && (
        <Card pad={false}>
          <div className="p-3">
            <SectionTitle title={tt('Channel profitability')} sub={tf('Delivery par ~{a}% aur online par ~{b}% platform commission katne ke baad ka asal net (Settings → POS me badal sakte hain)', { a: s.deliveryCommissionPct, b: s.onlineCommissionPct })} />
          </div>
          <Table head={[tt('Channel'), tt('Bills'), tt('Revenue'), tt('Gross profit'), tt('Commission'), tt('Net')]}
            rows={channelRows.map((r) => [
              r.channel === 'counter' ? tt('Counter') : r.channel === 'takeaway' ? tt('Takeaway') : r.channel === 'delivery' ? tf('Delivery ({p}%)', { p: r.commissionPct }) : tf('Online ({p}%)', { p: r.commissionPct }),
              num(r.bills), money(r.revenue, s.currency), money(r.grossProfit, s.currency),
              r.commission ? '−' + money(r.commission, s.currency) : '—', money(r.net, s.currency)])} />
        </Card>
      )}

      {tab === 'abc' && <ABCReport sales={list} products={products} />}
      {tab === 'mix' && <MixReport sales={list} />}
      {tab === 'basket' && <BasketReport sales={list} />}
      {tab === 'forecast' && <ForecastReport sales={list} products={products} />}

      {tab === 'restaurant' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={tt('Avg KOT time')} value={rmsAvgKot ? tf('{m} min', { m: rmsAvgKot }) : '—'} tone="brand" sub={tt('Order se taiyaar tak')} />
            <Stat label={tt('Tables served')} value={num(rmsTables.length)} sub={tt('Is period me bill wali tables')} />
            <Stat label={tt('Waiters')} value={num(rmsWaiters.length)} sub={tt('Waiter-wise bikri neeche')} />
            <Stat label={tt('Void / cancel')} value={num(rmsVoids.reduce((t, r) => t + r.count, 0))} tone="warn" sub={tt('Reasons neeche')} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card pad={false}>
              <div className="p-3"><SectionTitle title={tt('Table turnover')} sub={tt('Kaunsi table kitna kama rahi hai')} /></div>
              {rmsTables.length === 0 ? <Empty title={tt('No table bills in this period')} /> :
                <Table head={[tt('Table'), tt('Bills'), tt('Revenue'), tt('Avg bill')]} rows={rmsTables.map((r) => [r.table, num(r.bills), money(r.revenue, s.currency), money(r.avgBill, s.currency)])} />}
            </Card>
            <Card pad={false}>
              <div className="p-3"><SectionTitle title={tt('Waiter performance')} sub={tt('Waiter ke naam wale bills se')} /></div>
              {rmsWaiters.length === 0 ? <Empty title={tt('No waiter-tagged bills yet')} sub={tt('Billing par waiter chunein — report yahan banti hai')} /> :
                <Table head={[tt('Waiter'), tt('Bills'), tt('Revenue')]} rows={rmsWaiters.map((r) => [r.waiter, num(r.bills), money(r.revenue, s.currency)])} />}
            </Card>
            <Card pad={false}>
              <div className="p-3"><SectionTitle title={tt('Dish mix (top 15)')} sub={tt('Sabse zyada bikne wale items')} /></div>
              {rmsDishes.length === 0 ? <Empty title={tt('No sales in this period')} /> :
                <Table head={[tt('Dish'), tt('Qty'), tt('Revenue'), tt('Share')]} rows={rmsDishes.map((r) => [r.name, num(r.qty), money(r.revenue, s.currency), `${r.sharePct}%`])} />}
            </Card>
            <Card pad={false}>
              <div className="p-3"><SectionTitle title={tt('Category mix')} /></div>
              {rmsCats.length === 0 ? <Empty title={tt('No sales in this period')} /> :
                <Table head={[tt('Category'), tt('Qty'), tt('Revenue'), tt('Share')]} rows={rmsCats.map((r) => [r.name, num(r.qty), money(r.revenue, s.currency), `${r.sharePct}%`])} />}
            </Card>
          </div>
          <Card pad={false}>
            <div className="p-3"><SectionTitle title={tt('Void / cancel reasons')} sub={tt('Bill voids, cancelled orders aur KOT item voids — sab ek jagah')} /></div>
            {rmsVoids.length === 0 ? <Empty title={tt('No voids in this period')} /> :
              <Table head={[tt('Reason'), tt('Count'), tt('Amount')]} rows={rmsVoids.map((r) => [tt(r.reason), num(r.count), r.amount ? money(r.amount, s.currency) : '—'])} />}
          </Card>
        </div>
      )}

      {tab === 'staff' && (
        <Card pad={false}>
          <div className="p-3"><SectionTitle title={tt('Staff performance')} sub={tf('{n} users registered', { n: staff.length })} /></div>
          {staffStats.length === 0 ? <Empty title={tt('No attributed sales')} /> :
            <Table head={[tt('Staff'), tt('Orders'), tt('Revenue'), tt('Profit'), tt('Avg ticket')]} rows={staffStats.map((x) => [
              x.name, num(x.orders), money(x.revenue, s.currency), money(x.profit, s.currency), money(x.revenue / x.orders, s.currency)])} />}
        </Card>
      )}
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  if (!rows.length) return <Empty title={t('No data for this period')} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px]">
        <thead className="border-y border-line bg-surface2/40"><tr>{head.map((h, i) => <th key={h} className={`th ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={i} className="hover:bg-surface2/40">
              {r.map((c, j) => <td key={j} className={`td ${j ? 'text-right font-mono' : 'text-ink'}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PL({ label, v, bold, big }: any) {
  const s = useSettings();
  return (
    <div className={`flex justify-between border-b border-line py-1.5 ${bold ? 'font-extrabold text-ink' : 'text-ink2'} ${big ? 'text-lg' : ''}`}>
      <span>{label}</span><span className={`font-mono ${v < 0 ? 'text-bad' : bold ? 'text-ok' : ''}`}>{money(v, s.currency)}</span>
    </div>
  );
}
