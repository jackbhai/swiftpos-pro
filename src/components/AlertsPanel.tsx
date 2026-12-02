import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell, Download, PackageX, PackageMinus, BookUser, CalendarClock,
  DatabaseBackup, HeartPulse, X, CheckCheck, BellOff,
} from 'lucide-react';
import { Modal, Empty } from '@/components/ui';
import { useProducts, useCustomers, useSales, useExpenses } from '@/hooks/useData';
import { useSettings } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { money, moneyShort } from '@/lib/format';
import { healthData, healthNudges } from '@/lib/health';
import {
  buildAlerts, visibleAlerts, getReadAlertIds, markAlertsRead, dismissAlerts,
  type AppAlert,
} from '@/lib/alerts';
import { applyUpdate } from '@/lib/pwa';
import { cx } from '@/lib/format';

/**
 * Upar wala bell = asal Alerts Centre.
 * Pehle ye bell sirf /inventory?filter=alerts par bhejta tha — aur
 * Inventory wo param padhta hi nahi tha, matlab bell dabane par
 * aam inventory khul jati thi, koi alert suchi kahin thi hi nahi.
 * Ab: badge = bina-padhe alerts ki ginati (asal data se), click par
 * panel — har alert asal ginati ke saath, click seedha usi
 * pareshani wali screen par. Panel khulte hi sab read mark ho jate
 * hain; "Sab saaf karo" se maujooda alerts dismiss (haalat badle
 * to naya alert phir ayega).
 */
export function useAlertsList(updateReadyFlag: boolean): AppAlert[] {
  const products = useProducts() || [];
  const customers = useCustomers() || [];
  const sales = useSales() || [];
  const expenses = useExpenses() || [];
  const s = useSettings();
  return useMemo(() => {
    const hd = healthData({
      sales: sales as any, products: products as any, customers: customers as any,
      expenses: expenses as any, expiryAlertDays: s.expiryAlertDays,
    });
    const nudges = healthNudges(hd, {
      loyaltyEnabled: s.loyaltyEnabled,
      fmt: (n) => money(n, s.currency), fmtShort: (n) => moneyShort(n, s.currency),
    }).map((n) => ({ id: n.id, severity: n.severity as any, title: n.title, to: n.to }));
    return visibleAlerts(buildAlerts({
      hasUpdate: updateReadyFlag,
      products: products as any, customers: customers as any,
      expiryAlertDays: s.expiryAlertDays,
      lastBackup: s.lastBackup, backupReminderDays: s.backupReminderDays,
      nudges,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, customers, sales, expenses, updateReadyFlag, s.expiryAlertDays, s.lastBackup, s.backupReminderDays, s.loyaltyEnabled, s.currency]);
}

const KIND_ICON: Record<AppAlert['kind'], any> = {
  update: Download, outstock: PackageX, lowstock: PackageMinus,
  dues: BookUser, expiry: CalendarClock, backup: DatabaseBackup, nudge: HeartPulse,
};

export default function AlertsBell({ updateReadyFlag }: { updateReadyFlag: boolean }) {
  const tt = useT();
  const s = useSettings();
  const nav = useNavigate();
  const alerts = useAlertsList(updateReadyFlag);
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  const read = getReadAlertIds();
  const unread = alerts.filter((a) => !read.has(a.id)).length;

  // Panel khulte hi sab read — badge shant ho jata hai.
  useEffect(() => {
    if (open && alerts.length) {
      markAlertsRead(alerts.map((a) => a.id));
      setTick((t) => t + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open ]);

  const text = (a: AppAlert): { title: string; sub?: string } => {
    switch (a.kind) {
      case 'update': return { title: tt('New update available'), sub: tt('Latest version is ready to install') };
      case 'outstock': return { title: tf('{count} items out of stock', { count: a.count ?? 0 }), sub: tt('These items cannot be billed right now') };
      case 'lowstock': return { title: tf('{count} items low on stock', { count: a.count ?? 0 }), sub: tt('Reorder before they run out') };
      case 'dues': return {
        title: tf('Khata due: {amount}', { amount: money(a.amount ?? 0, s.currency) }),
        sub: tf('{count} customers · biggest due: {name}', { count: a.count ?? 0, name: a.name ?? '' }),
      };
      case 'expiry': return a.severity === 'critical'
        ? { title: tf('{count} items expired', { count: a.count ?? 0 }), sub: tt('Remove them from the shelf') }
        : { title: tf('{count} items expiring soon', { count: a.count ?? 0 }), sub: tt('Sell or return them before expiry') };
      case 'backup': return a.count === undefined
        ? { title: tt('Backup never taken'), sub: tt('Your shop data lives only on this device') }
        : { title: tf('Last backup was {count} days ago', { count: a.count }), sub: tt('Take a fresh backup to stay safe') };
      case 'nudge': return { title: a.title ?? '', sub: tt('Health suggestion from your dashboard') };
    }
  };

  const go = (a: AppAlert) => {
    setOpen(false);
    if (a.kind === 'update') { nav('/settings?tab=about'); return; }
    nav(a.to);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="relative rounded-xl p-2 text-ink2 transition hover:bg-surface2"
        title={tt('Alerts')}
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-bad px-1 text-[9px] font-extrabold leading-none text-white shadow-sm">
            {unread}
          </span>
        )}
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title={tt('Alerts')}
        footer={alerts.length > 0 ? (
          <button className="btn-ghost w-full" onClick={() => { dismissAlerts(alerts.map((a) => a.id)); setTick((t) => t + 1); setOpen(false); }}>
            <CheckCheck size={15} /> {tt('Clear all alerts')}
          </button>
        ) : undefined}>
        {alerts.length === 0 ? (
          <Empty title={tt('No new alerts')} sub={tt('Everything looks fine right now')} icon={<BellOff size={22} />} />
        ) : (
          <div className="space-y-1.5">
            {alerts.map((a) => {
              const Icon = KIND_ICON[a.kind];
              const { title, sub } = text(a);
              return (
                <div key={a.id} className="flex w-full items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-left">
                  <span className={cx('rounded-lg p-2',
                    a.severity === 'critical' ? 'bg-bad/10 text-bad' : a.severity === 'warn' ? 'bg-warn/10 text-warn' : 'bg-brand/10 text-brand')}>
                    <Icon size={16} />
                  </span>
                  <button className="min-w-0 flex-1 text-left" onClick={() => go(a)}>
                    <span className="block truncate text-sm font-semibold text-ink">{title}</span>
                    {sub && <span className="block truncate text-[11px] text-ink3">{sub}</span>}
                  </button>
                  {a.kind === 'update' ? (
                    <button className="btn-primary shrink-0 px-3 py-1.5 text-xs" onClick={applyUpdate}>{tt('Update now')}</button>
                  ) : (
                    <button className="shrink-0 rounded-lg p-1.5 text-ink3 hover:text-bad" title={tt('Dismiss')}
                      onClick={() => { dismissAlerts([a.id]); setTick((t) => t + 1); }}>
                      <X size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </>
  );
}
