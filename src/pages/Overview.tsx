import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Store, IndianRupee, ShoppingBag, PackageX, HeartPulse, ArrowRight } from 'lucide-react';
import { useSales, useBranches, useCustomers, useExpenses } from '@/hooks/useData';
import { useCatalog } from '@/hooks/useCatalog';
import { money, moneyShort, num, cx } from '@/lib/format';
import { stockState } from '@/lib/calc';
import { healthData, healthScore } from '@/lib/health';
import { branchBuckets, overviewTotals } from '@/lib/overview';
import { Card, Stat, SectionTitle, Badge, Empty } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';

/** L3 — Consolidated dashboard (Multi Branch POS ki seekh): sab
 * branches + mukhya ankde ek hi screen par. Saare ankde maujooda
 * data se — sales (branch stamp ke saath), khata, stock aur wahi
 * Health Score jo Dashboard/Insights dikhate hain. Nayi ginti koi
 * nahi, isliye kisi aur screen se number kabhi alag nahi hoga. */
export default function Overview() {
  const tt = useT();
  const s = useSettings();
  const sales = useSales() || [];
  const branches = useBranches() || [];
  const customers = useCustomers() || [];
  const expenses = useExpenses() || [];
  const { products } = useCatalog();

  const totals = useMemo(() => overviewTotals(sales as any), [sales]);
  const buckets = useMemo(() => branchBuckets(sales as any, branches as any), [sales, branches]);
  const dues = customers.reduce((t: number, c: any) => t + Math.max(0, c.credit), 0);
  const duesCount = customers.filter((c: any) => c.credit > 0).length;
  const lowOut = products.filter((p: any) => p.active && stockState(p) !== 'ok').length;

  const health = useMemo(() => healthData({
    sales: sales as any, products: products as any, customers: customers as any,
    expenses: expenses as any, expiryAlertDays: s.expiryAlertDays,
  }), [sales, products, customers, expenses, s.expiryAlertDays]);
  const hScore = healthScore(health);

  return (
    <div className="space-y-4">
      <SectionTitle title={tt('All Branches')} sub={tt('Every branch on one screen — today, dues, stock and health together.')} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Total sales today (all branches)')} value={money(totals.todayTotal, s.currency)} icon={<IndianRupee size={16} />}
          sub={tf('All time {amount}', { amount: moneyShort(totals.allTotal, s.currency) })} />
        <Stat label={tt('Bills today')} value={num(totals.todayBills)} icon={<ShoppingBag size={16} />}
          sub={tf('{n} bills all time', { n: num(totals.allBills) })} />
        <Stat label={tt('Credit dues')} value={money(dues, s.currency)} tone="bad" icon={<IndianRupee size={16} />}
          sub={tf('{count} customers', { count: duesCount })} />
        <Stat label={tt('Low / out of stock')} value={num(lowOut)} tone="warn" icon={<PackageX size={16} />}
          sub={tt('reorder now')} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink3">{tt('Business Health')}</p>
            <p className={cx('text-3xl font-extrabold', hScore >= 80 ? 'text-ok' : hScore >= 60 ? 'text-warn' : 'text-bad')}>{hScore}<span className="text-sm text-ink3">/100</span></p>
          </div>
          <p className="min-w-0 flex-1 text-xs text-ink3">{tt('Same score as Dashboard and Insights — one shop, one number.')}</p>
          <Link to="/insights" className="btn-soft"><HeartPulse size={15} /> {tt('Insights')} <ArrowRight size={13} /></Link>
        </div>
      </Card>

      {branches.length === 0 ? (
        <Card>
          <Empty title={tt('No branches yet')} sub={tt('Add branches from the Branches page — till then the whole shop counts as one.')} icon={<Store size={22} />} />
          <div className="mt-2 text-center">
            <Link to="/branches" className="btn-primary px-4 py-2">{tt('Branches')}</Link>
          </div>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {buckets.map((b) => (
            <Card key={b.branch?.id ?? 'unstamped'}>
              <div className="flex items-start gap-2">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Store size={16} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">
                    {b.branch ? b.branch.name : tt('Unstamped sales')}
                  </p>
                  <p className="truncate text-[11px] text-ink3">
                    {b.branch
                      ? (b.branch.code || '') + (b.branch.active ? '' : ' · ' + tt('Inactive'))
                      : tt('Sales without a branch stamp (older bills)')}
                  </p>
                </div>
                {b.branch && b.branch.id === s.currentBranchId && <Badge tone="brand">{tt('This device')}</Badge>}
                {b.branch?.isDefault && <Badge tone="ok">{tt('Main')}</Badge>}
              </div>
              <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-ink3">{tt('Sales today')}</p>
              <p className="font-mono text-2xl font-extrabold text-ink">{money(b.todayTotal, s.currency)}</p>
              <p className="mt-1 text-[11px] text-ink3">
                {tf('{n} bills today', { n: num(b.todayBills) })} · {tf('All time {amount}', { amount: moneyShort(b.allTotal, s.currency) })} ({tf('{n} bills', { n: num(b.allBills) })})
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
