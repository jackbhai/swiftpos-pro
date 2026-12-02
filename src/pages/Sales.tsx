import { useMemo, useState } from 'react';
import { Download, Printer, RotateCcw, Eye, MessageCircle, Trash2, ScanBarcode } from 'lucide-react';
import { useSales } from '@/hooks/useData';
import { VirtualList } from '@/components/ui/Virtual';
import ShareBillModal from '@/components/pos/ShareBillModal';
import SaleDetailModal, { RefundModal, VoidModal } from '@/components/pos/SaleDetailModal';
import Scanner from '@/components/pos/Scanner';
import { money, moneyShort, dt, rangeFor, num } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { Card, Stat, Empty, SearchBar, Badge, Tabs } from '@/components/ui';
import { useSettings, useShop } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { receiptHTML, printHTML } from '@/lib/receipt';
import { findSaleByInvoiceNo } from '@/lib/customerInsights';
import { toast } from '@/store/ui';
import { useSession } from '@/store/session';
import { permsFor } from '@/lib/roles';
import type { Sale } from '@/db/types';

export default function SalesPage() {
  const sales = useSales() || [];
  const s = useSettings();
  const role = useSession((st) => st.staff?.role);
  const enforceRoles = useSettings((st) => st.enforceRoles);
  // Freedom First: pabandi sirf tab, jab malik ne Role Restrictions ON kiye hon.
  const canRefund = !enforceRoles || !role || permsFor(role).refund;
  const { terms } = useShop();
  const tt = useT();
  const [q, setQ] = useState('');
  const [period, setPeriod] = useState<'today' | '7d' | '30d' | 'month' | 'all'>('today');
  const [mode, setMode] = useState('all');
  const [view, setView] = useState<Sale | null>(null);
  const [refund, setRefund] = useState<Sale | null>(null);
  const [voiding, setVoiding] = useState<Sale | null>(null);
  const [share, setShare] = useState<Sale | null>(null);
  const [billScan, setBillScan] = useState(false);

  const [from, to] = rangeFor(period as any);
  const list = useMemo(() => sales.filter((x: Sale) => {
    if (x.ts < from || x.ts > to) return false;
    if (mode !== 'all' && x.payMode !== mode) return false;
    if (q.trim()) {
      const t = q.toLowerCase();
      return x.invoiceNo.toLowerCase().includes(t) || (x.customerName ?? '').toLowerCase().includes(t)
        || x.lines.some((l) => l.name.toLowerCase().includes(t)) || String(x.total).includes(t);
    }
    return true;
  }), [sales, from, to, mode, q]);

  // Void sale revenue/profit me NAHI gini jati (refunded bhi revenue me nahi).
  const revenue = list.reduce((t: number, x: Sale) => t + (x.status === 'refunded' || x.status === 'void' ? 0 : x.total), 0);
  const profit = list.reduce((t: number, x: Sale) => t + (x.status === 'void' ? 0 : x.profit), 0);

  // Bill ke neeche chhape barcode ko scan karke wahi bill — return /
  // exchange ke samay kaam aata hai. Match EXACT invoice number par;
  // na mile to saaf sandesh, galat bill kabhi nahi khulta.
  const onBillScan = (code: string) => {
    const hit = findSaleByInvoiceNo(sales as Sale[], code);
    if (hit) setView(hit);
    else toast(tf('No bill found for invoice {code}', { code: code.trim() }), 'err');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={terms.sales} value={num(list.length)} />
        <Stat label={tt('Revenue')} value={moneyShort(revenue, s.currency)} tone="ok" />
        <Stat label={tt('Profit')} value={moneyShort(profit, s.currency)} tone="ok" />
        <Stat label={tt('Avg ticket')} value={moneyShort(list.length ? revenue / list.length : 0, s.currency)} />
      </div>

      <Card className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <SearchBar value={q} onChange={setQ} placeholder={tt('Invoice, customer, item…')} />
          <button className="btn-ghost" onClick={() => setBillScan(true)}><ScanBarcode size={15} /> {tt('Scan bill')}</button>
          <button className="btn-ghost" onClick={() => downloadCSV(`sales-${period}.csv`, list.map((x: Sale) => ({
            invoice: x.invoiceNo, date: dt(x.ts), customer: x.customerName ?? 'Walk-in', items: x.lines.length,
            subtotal: x.subTotal, discount: x.billDiscount + x.itemDiscount + x.couponValue, gst: x.gstAmount,
            total: x.total, profit: x.profit, mode: x.payMode, status: x.status, staff: x.staffName ?? '',
          })))}><Download size={15} /> {tt('Export')}</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tabs active={period} onChange={(v) => setPeriod(v as any)} tabs={[
            { id: 'today', label: tt('Today') }, { id: '7d', label: '7d' }, { id: '30d', label: '30d' },
            { id: 'month', label: tt('This month') }, { id: 'all', label: tt('All') },
          ]} />
          <Tabs active={mode} onChange={setMode} tabs={[
            { id: 'all', label: tt('All modes') }, { id: 'cash', label: tt('Cash') }, { id: 'upi', label: 'UPI' },
            { id: 'card', label: tt('Card') }, { id: 'credit', label: tt('Credit') },
          ]} />
        </div>
      </Card>

      {list.length === 0 ? <Empty title={tf('No {term} in this range', { term: terms.sales.toLowerCase() })} /> : (
        <Card pad={false}>
          <VirtualList
            items={list}
            rowHeight={64}
            columns={1}
            height="calc(100dvh - 330px)"
            render={(x: Sale) => (
              <div className="flex h-full flex-wrap items-center gap-3 border-b border-line px-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-bold text-ink">
                    {x.invoiceNo}
                    <Badge tone={x.status === 'completed' ? 'ok' : 'bad'}>{x.status}</Badge>
                    <Badge tone="muted">{x.payMode}</Badge>
                  </p>
                  <p className="truncate text-[11px] text-ink3">{dt(x.ts)} · {x.customerName ?? tt('Walk-in')} · {tf('{count} items', { count: x.lines.length })}{x.staffName ? ' · ' + x.staffName : ''}</p>
                </div>
                <span className="font-mono text-base font-extrabold text-ink">{money(x.total, s.currency)}</span>
                <div className="flex gap-1">
                  <button className="btn-ghost px-2 py-1.5" onClick={() => setView(x)}><Eye size={14} /></button>
                  <button className="btn-ghost px-2 py-1.5" onClick={() => printHTML(receiptHTML(x, s, '80mm'))}><Printer size={14} /></button>
                  <button className="btn-ghost px-2 py-1.5" onClick={() => setShare(x)} title={tt('Share / WhatsApp')}><MessageCircle size={14} /></button>
                  <button className="btn-ghost px-2 py-1.5" onClick={() => { if (!canRefund) { toast('Refund ki ijazat is role ko nahi hai', 'warn'); return; } setRefund(x); }} disabled={x.status !== 'completed'}><RotateCcw size={14} /></button>
                  <button className="btn-ghost px-2 py-1.5 text-bad" title="Sale void / delete karo" onClick={() => { if (!canRefund) { toast('Sale void ki ijazat is role ko nahi hai', 'warn'); return; } setVoiding(x); }} disabled={x.status !== 'completed'}><Trash2 size={14} /></button>
                </div>
              </div>
            )}
          />
        </Card>
      )}

      <ShareBillModal sale={share} onClose={() => setShare(null)} />
      <SaleDetailModal sale={view} onClose={() => setView(null)} />
      <Scanner open={billScan} onClose={() => setBillScan(false)} onScan={onBillScan}
        title="Scan bill" subtitle="Scan the barcode printed at the bottom of the bill — or type the invoice number" />
      <RefundModal sale={refund} onClose={() => setRefund(null)} />
      {voiding && <VoidModal key={voiding.id} sale={voiding} onClose={() => setVoiding(null)} />}
    </div>
  );
}
