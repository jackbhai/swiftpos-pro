import { useMemo, useRef, useState } from 'react';
import { Download, Printer, RotateCcw, Eye, MessageCircle, Trash2 } from 'lucide-react';
import { useSales } from '@/hooks/useData';
import { VirtualList } from '@/components/ui/Virtual';
import ShareBillModal from '@/components/pos/ShareBillModal';
import ReceiptModal from '@/components/pos/ReceiptModal';
import { db } from '@/db/db';
import { money, moneyShort, dt, rangeFor, num } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { Card, Stat, Modal, Empty, SearchBar, Badge, Tabs, Field, Input } from '@/components/ui';
import { useSettings, useShop } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { receiptHTML, printHTML } from '@/lib/receipt';
import { refundSale, voidSale } from '@/lib/sale';
import { toast } from '@/store/ui';
import { razorpayCheckLink, cashfreeCheckLink, bridgeCheckLink } from '@/lib/integrationsActions';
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
  const [receiptView, setReceiptView] = useState<{ sale: Sale; tpl: string } | null>(null);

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
      {/* Thermal / A4 from the invoice view opens the in-app receipt preview
          first (Print / Download image / WhatsApp live there). */}
      <ReceiptModal sale={receiptView?.sale ?? null} initialTemplate={receiptView?.tpl}
        autoPreview doneLabel={tt('Close')} onClose={() => setReceiptView(null)} />

      <Modal open={!!view} onClose={() => setView(null)} title={view?.invoiceNo} wide
        footer={view && <div className="flex gap-2">
          <button className="btn-soft flex-1" onClick={() => { setReceiptView({ sale: view, tpl: s.a4Template }); setView(null); }}><Printer size={15} /> A4</button>
          <button className="btn-soft flex-1" onClick={() => { setReceiptView({ sale: view, tpl: s.defaultTemplate }); setView(null); }}><Printer size={15} /> {tt('Thermal')}</button>
        </div>}>
        {view && (
          <div className="space-y-3">
            {view.status === 'void' && (
              <p className="rounded-lg border border-bad/50 bg-bad/10 px-3 py-2 text-center text-sm font-black tracking-widest text-bad">
                ✕ VOID ✕{view.voidedAt ? <span className="block text-[11px] font-semibold normal-case tracking-normal">Ye sale void hai — {dt(view.voidedAt)}{view.voidReason ? ' · ' + view.voidReason : ''}. Iska stock wapas aa gaya hai aur ye reports me nahi gini jati.</span> : null}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <Info label={tt('Date')} value={dt(view.ts)} /><Info label={tt('Customer')} value={view.customerName ?? tt('Walk-in')} />
              <Info label={tt('Payment')} value={view.payMode.toUpperCase()} /><Info label={tt('Billed by')} value={view.staffName ?? '—'} />
              <Info label={tt('Channel')} value={view.channel ?? 'counter'} /><Info label={tt('Status')} value={view.status} />
            </div>
            <div className="overflow-hidden rounded-xl border border-line">
              <table className="w-full text-xs">
                <thead className="bg-surface2"><tr><th className="th">{tt('Item')}</th><th className="th text-right">{tt('Qty')}</th><th className="th text-right">{tt('Rate')}</th><th className="th text-right">{tt('Total')}</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {view.lines.map((l) => (
                    <tr key={l.id}><td className="td text-ink">{l.name}</td><td className="td text-right">{l.qty}</td>
                      <td className="td text-right font-mono">{money(l.price, s.currency)}</td>
                      <td className="td text-right font-mono text-ink">{money(l.price * l.qty - l.discount, s.currency)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-1 rounded-xl border border-line bg-surface2/50 p-3 text-xs">
              <Line label={tt('Subtotal')} v={view.subTotal} /><Line label={tt('Discounts')} v={-(view.billDiscount + view.itemDiscount + view.couponValue)} />
              <Line label={tt('Taxable')} v={view.taxable} /><Line label="CGST" v={view.gstAmount / 2} /><Line label="SGST" v={view.gstAmount / 2} />
              <Line label={tt('Round off')} v={view.roundOff} />
              <div className="flex justify-between border-t border-line pt-1 text-sm font-extrabold text-ink"><span>{tt('Total')}</span><span className="font-mono">{money(view.total, s.currency)}</span></div>
              <div className="flex justify-between text-ok"><span>{tt('Profit')}</span><span className="font-mono">{money(view.profit, s.currency)}</span></div>
            </div>
            {view.payLink && <PayLinkBox sale={view} />}
            {view.irn && <p className="rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-xs">E-Invoice IRN: <b className="font-mono">{view.irn}</b></p>}
          </div>
        )}
      </Modal>

      <RefundModal sale={refund} onClose={() => setRefund(null)} />
      {voiding && <VoidModal key={voiding.id} sale={voiding} onClose={() => setVoiding(null)} />}
    </div>
  );
}

/** Phase G — payment link ki haalat + "Payment check karo". */
function PayLinkBox({ sale }: { sale: Sale }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(sale.payLink!.status);
  const check = async () => {
    setBusy(true);
    const p = sale.payLink!.provider;
    const r = p === 'razorpay' ? await razorpayCheckLink(sale.payLink!.id)
      : p === 'cashfree' ? await cashfreeCheckLink(sale.payLink!.id)
      : (p === 'payu' || p === 'phonepe' || p === 'paytm') ? await bridgeCheckLink(p as any, sale.payLink!.id)
      : { ok: false, status: undefined as string | undefined, message: 'Is provider ke liye status yahan nahi milta — link kholkar dekho' };
    if (r.status === 'paid') {
      await db.sales.update(sale.id, { payLink: { ...sale.payLink!, status: 'paid' } });
      setStatus('paid');
    } else if (r.status === 'expired') setStatus('expired');
    toast(r.message, r.status === 'paid' ? 'ok' : 'info');
    setBusy(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand/30 bg-brand/5 px-3 py-2.5 text-xs">
      <span>Payment link ({sale.payLink!.provider}): <Badge tone={status === 'paid' ? 'ok' : status === 'expired' ? 'bad' : 'warn'}>{status === 'paid' ? 'PAID ✅' : status}</Badge></span>
      <a className="text-brand underline" href={sale.payLink!.url} target="_blank" rel="noreferrer">Link kholo</a>
      {status !== 'paid' && <button className="btn-soft ml-auto px-3 py-1.5" disabled={busy} onClick={check}>{busy ? 'Check ho raha…' : 'Payment check karo'}</button>}
    </div>
  );
}

const Info = ({ label, value }: any) => (
  <div className="rounded-lg border border-line px-2.5 py-1.5"><p className="text-[10px] uppercase tracking-wider text-ink3">{label}</p><p className="truncate font-semibold text-ink">{value}</p></div>
);
const Line = ({ label, v }: any) => {
  const s = useSettings();
  return <div className="flex justify-between text-ink2"><span>{label}</span><span className="font-mono">{money(v, s.currency)}</span></div>;
};

/** Sale VOID (delete) — confirm ke bina kuch ulta nahi hota. Confirm par
 *  voidSale() stock wapas, khata ulta, points ulta kar deta hai; sale
 *  record VOID badge ke saath rehta hai, mit-ta nahi. */
function VoidModal({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const tt = useT();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const s = useSettings();
  const confirm = async () => {
    if (busyRef.current) return; // double-tap guard — void ek hi baar
    busyRef.current = true; setBusy(true);
    try {
      await voidSale(sale.id, reason.trim() || undefined);
      toast(`Sale ${sale.invoiceNo} void ho gayi — stock wapas, khata ulta kar diya gaya`);
      onClose();
    } catch (e: any) {
      toast(e?.message || 'Sale void nahi ho payi', 'err');
      busyRef.current = false; setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Sale void karo — ${sale.invoiceNo}`}
      footer={<div className="flex gap-2">
        <button className="btn-ghost flex-1" onClick={onClose} disabled={busy}>{tt('Cancel')}</button>
        <button className="btn-danger flex-1" onClick={confirm} disabled={busy}>{busy ? 'Void ho rahi…' : 'Haan, void karo'}</button>
      </div>}>
      <div className="space-y-2 text-sm text-ink2">
        <p>Sale <b className="text-ink">{sale.invoiceNo}</b> · <b className="text-ink">{money(sale.total, s.currency)}</b>{sale.customerName ? <> · {sale.customerName}</> : null}</p>
        <ul className="list-disc space-y-1 rounded-xl border border-warn/30 bg-warn/10 p-3 pl-7 text-[13px]">
          <li>Is sale ka <b>stock wapas</b> aa jayega.</li>
          <li><b>Khata ka asar ulta</b> ho jayega (udhaar aur points dono).</li>
          <li>Ye sale <b>reports me nahi gini jayegi</b>.</li>
          <li>Sale ka record delete nahi hoga — <b>VOID</b> mark ke saath rahega, taaki hisaab hamesha mile.</li>
        </ul>
        <Field label="Wajah (chaaho to)"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. galat bill ban gaya tha" /></Field>
      </div>
    </Modal>
  );
}

function RefundModal({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const tt = useT();
  const [amt, setAmt] = useState('');
  const s = useSettings();
  if (!sale) return null;
  return (
    <Modal open={!!sale} onClose={onClose} title={tf('Refund {invoice}', { invoice: sale.invoiceNo })}
      footer={<div className="flex gap-2">
        <button className="btn-ghost flex-1" onClick={onClose}>{tt('Cancel')}</button>
        <button className="btn-danger flex-1" onClick={async () => { await refundSale(sale.id, parseFloat(amt) || undefined); toast(tt('Refund processed')); onClose(); }}>{tt('Confirm refund')}</button>
      </div>}>
      <p className="text-sm text-ink2">{tf('Full amount {amount}.', { amount: money(sale.total, s.currency) })} {tt('Leave blank for a full refund (stock is restored automatically).')}</p>
      <Field label={tt('Partial refund amount')} className="mt-3"><Input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder={String(sale.total)} /></Field>
    </Modal>
  );
}
