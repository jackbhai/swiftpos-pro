import { useEffect, useRef, useState } from 'react';
import { WhatsAppGlyph } from '@/components/icons';
import { Printer, RotateCcw, MessageCircle, Trash2, ChevronDown } from 'lucide-react';
import { Modal, Badge, Field, Input } from '@/components/ui';
import { db } from '@/db/db';
import { money, dt } from '@/lib/format';
import { useSettings } from '@/store/settings';
import { useSession } from '@/store/session';
import { permsFor } from '@/lib/roles';
import { useT, tf } from '@/lib/i18n';
import { refundSale, voidSale } from '@/lib/sale';
import { verifyPin } from '@/lib/pin';
import { khataLinesForSale } from '@/lib/khata';
import { sectionLang } from '@/lib/billLang';
import { toast } from '@/store/ui';
import { razorpayCheckLink, cashfreeCheckLink, bridgeCheckLink } from '@/lib/integrationsActions';
import ShareBillModal from './ShareBillModal';
import ReceiptModal from './ReceiptModal';
import type { Sale } from '@/db/types';

/**
 * Ek bill ki poori detail — Sales, Customer Panel aur bill-scan
 * teeno jagah YAHI khulta hai (doosra detail system nahi hai).
 * Items, GST breakup, tendered/change, khata lines (jama/adjust/
 * baki), points — jo bill par chhapta hai wahi yahan dikhta hai;
 * yahin se Reprint, WhatsApp, Refund aur Void hota hai.
 */
export default function SaleDetailModal({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const s = useSettings();
  const tt = useT();
  const role = useSession((st) => st.staff?.role);
  const enforceRoles = useSettings((st) => st.enforceRoles);
  // Freedom First: pabandi sirf tab, jab malik ne Role Restrictions ON kiye hon.
  const canRefund = !enforceRoles || !role || permsFor(role).refund;
  const [share, setShare] = useState<Sale | null>(null);
  const [receiptView, setReceiptView] = useState<{ sale: Sale; tpl: string } | null>(null);
  const [refund, setRefund] = useState<Sale | null>(null);
  const [voiding, setVoiding] = useState<Sale | null>(null);
  const [pinAsk, setPinAsk] = useState<{ kind: 'refund' | 'void'; sale: Sale } | null>(null);
  const [pinVal, setPinVal] = useState('');
  // L7 — kam-istemal wale actions (A4/Refund/Void) "View more" ke peeche;
  // har bill khulne par band se shuru (saaf UI, owner ki shart).
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); }, [sale?.id]);

  const khataLines = sale ? khataLinesForSale(sale, (n) => money(n, s.currency), sectionLang(s, 'khata')) : [];

  return (
    <>
      <Modal open={!!sale} onClose={onClose} title={sale?.invoiceNo} wide
        footer={sale && <div className="space-y-2">
          {/* Roz ke kaam upar — WhatsApp + Thermal. Baaki actions neeche View more me. */}
          <div className="flex flex-wrap gap-2">
            <button className="btn-soft flex-1" onClick={() => setShare(sale)}><WhatsAppGlyph size={16} /> WhatsApp</button>
            <button className="btn-soft flex-1" onClick={() => setReceiptView({ sale, tpl: s.defaultTemplate })}><Printer size={15} /> {tt('Thermal')}</button>
          </div>
          <button className="btn-ghost w-full py-1.5 text-xs" onClick={() => setMore((v) => !v)} aria-expanded={more}>
            {more ? tt('View less') : tt('View more')} <ChevronDown size={13} className={more ? 'rotate-180 transition-transform' : 'transition-transform'} />
          </button>
          {more && (
            <div className="flex flex-wrap gap-2">
              <button className="btn-soft flex-1" onClick={() => setReceiptView({ sale, tpl: s.a4Template })}><Printer size={15} /> A4</button>
              {sale.status === 'completed' && (
                <button className="btn-ghost flex-1 text-warn" onClick={() => {
                  if (!canRefund) { toast('Refund ki ijazat is role ko nahi hai', 'warn'); return; }
                  if (s.requirePin && s.appLockPin) { setPinVal(''); setPinAsk({ kind: 'refund', sale }); return; }
                  setRefund(sale);
                }}>
                  <RotateCcw size={15} /> {tt('Refund')}
                </button>
              )}
              {sale.status === 'completed' && (
                <button className="btn-ghost flex-1 text-bad" onClick={() => {
                  if (!canRefund) { toast('Sale void ki ijazat is role ko nahi hai', 'warn'); return; }
                  if (s.requirePin && s.appLockPin) { setPinVal(''); setPinAsk({ kind: 'void', sale }); return; }
                  setVoiding(sale);
                }}>
                  <Trash2 size={15} /> Void
                </button>
              )}
            </div>
          )}
        </div>}>
        {sale && (
          <div className="space-y-3">
            {sale.status === 'void' && (
              <p className="rounded-lg border border-bad/50 bg-bad/10 px-3 py-2 text-center text-sm font-black tracking-widest text-bad">
                ✕ VOID ✕{sale.voidedAt ? <span className="block text-[11px] font-semibold normal-case tracking-normal">Ye sale void hai — {dt(sale.voidedAt)}{sale.voidReason ? ' · ' + sale.voidReason : ''}. Iska stock wapas aa gaya hai aur ye reports me nahi gini jati.</span> : null}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <Info label={tt('Date')} value={dt(sale.ts)} /><Info label={tt('Customer')} value={sale.customerName ?? tt('Walk-in')} />
              <Info label={tt('Payment')} value={sale.payMode.toUpperCase()} /><Info label={tt('Billed by')} value={sale.staffName ?? '—'} />
              <Info label={tt('Channel')} value={sale.channel ?? 'counter'} /><Info label={tt('Status')} value={sale.status} />
            </div>
            <div className="overflow-hidden rounded-xl border border-line">
              <table className="w-full text-xs">
                <thead className="bg-surface2"><tr><th className="th">{tt('Item')}</th><th className="th text-right">{tt('Qty')}</th><th className="th text-right">{tt('Rate')}</th><th className="th text-right">{tt('Total')}</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {sale.lines.map((l) => (
                    <tr key={l.id}><td className="td text-ink">{l.name}</td><td className="td text-right">{l.qty}</td>
                      <td className="td text-right font-mono">{money(l.price, s.currency)}</td>
                      <td className="td text-right font-mono text-ink">{money(l.price * l.qty - l.discount, s.currency)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-1 rounded-xl border border-line bg-surface2/50 p-3 text-xs">
              <Line label={tt('Subtotal')} v={sale.subTotal} /><Line label={tt('Discounts')} v={-(sale.billDiscount + sale.itemDiscount + sale.couponValue)} />
              <Line label={tt('Taxable')} v={sale.taxable} /><Line label="CGST" v={sale.gstAmount / 2} /><Line label="SGST" v={sale.gstAmount / 2} />
              {(sale.serviceCharge ?? 0) > 0 && <Line label={tt('Service charge')} v={sale.serviceCharge!} />}
              {(sale.deliveryCharge ?? 0) > 0 && <Line label={tt('Delivery')} v={sale.deliveryCharge!} />}
              {(sale.packagingCharge ?? 0) > 0 && <Line label={tt('Packaging')} v={sale.packagingCharge!} />}
              {(sale.tip ?? 0) > 0 && <Line label={tt('Tip')} v={sale.tip!} />}
              <Line label={tt('Round off')} v={sale.roundOff} />
              <div className="flex justify-between border-t border-line pt-1 text-sm font-extrabold text-ink"><span>{tt('Total')}</span><span className="font-mono">{money(sale.total, s.currency)}</span></div>
              {sale.tendered !== undefined && sale.tendered > 0 && <Line label={tt('Tendered')} v={sale.tendered} />}
              {sale.change !== undefined && sale.change > 0 && <Line label={tt('Change')} v={sale.change} />}
              {(sale.pointsEarned ?? 0) > 0 && <div className="flex justify-between text-ink2"><span>{tt('Points earned')}</span><span className="font-mono">+{sale.pointsEarned}</span></div>}
              {(sale.pointsRedeemed ?? 0) > 0 && <div className="flex justify-between text-ink2"><span>{tt('Points redeemed')}</span><span className="font-mono">−{sale.pointsRedeemed}</span></div>}
              <div className="flex justify-between text-ok"><span>{tt('Profit')}</span><span className="font-mono">{money(sale.profit, s.currency)}</span></div>
            </div>
            {khataLines.length > 0 && (
              <div className="space-y-1 rounded-xl border border-brand/30 bg-brand/5 p-3 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand">{tt('Khata')}</p>
                {khataLines.map((l, i) => <p key={i} className="font-semibold text-ink">{l}</p>)}
              </div>
            )}
            {sale.payLink && <PayLinkBox sale={sale} />}
            {sale.irn && <p className="rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-xs">E-Invoice IRN: <b className="font-mono">{sale.irn}</b></p>}
          </div>
        )}
      </Modal>

      <ShareBillModal sale={share} onClose={() => setShare(null)} />
      <ReceiptModal sale={receiptView?.sale ?? null} initialTemplate={receiptView?.tpl}
        autoPreview doneLabel={tt('Close')} onClose={() => setReceiptView(null)} />
      <RefundModal sale={refund} onClose={() => setRefund(null)} />
      {voiding && <VoidModal key={voiding.id} sale={voiding} onClose={() => { setVoiding(null); onClose(); }} />}
      {pinAsk && (
        <Modal open onClose={() => setPinAsk(null)} title={tt('Enter your PIN to unlock')}
          footer={
            <button className="btn-primary w-full py-2.5" onClick={() => {
              if (!verifyPin(pinVal, s.appLockPin).ok) return toast(tt('Wrong PIN'), 'err');
              const target = pinAsk;
              setPinAsk(null);
              if (target.kind === 'refund') setRefund(target.sale);
              else setVoiding(target.sale);
            }}>{tt('Continue')}</button>
          }>
          <Field label={tt('Enter your PIN to unlock')}>
            <Input type="password" inputMode="numeric" maxLength={6} autoFocus value={pinVal}
              onChange={(e) => setPinVal(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (!verifyPin(pinVal, s.appLockPin).ok) return toast(tt('Wrong PIN'), 'err');
                  const target = pinAsk;
                  setPinAsk(null);
                  if (target.kind === 'refund') setRefund(target.sale);
                  else setVoiding(target.sale);
                }
              }}
              placeholder="••••" />
          </Field>
        </Modal>
      )}
    </>
  );
}

/** Phase G — payment link ki haalat + "Payment check karo". */
export function PayLinkBox({ sale }: { sale: Sale }) {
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
      <span>Payment link ({sale.payLink!.provider}): <Badge tone={status === 'paid' ? 'ok' : status === 'expired' ? 'bad' : 'warn'}>{status === 'paid' ? 'PAID ✓' : status}</Badge></span>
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
 * voidSale() stock wapas, khata ulta, points ulta kar deta hai; sale
 * record VOID badge ke saath rehta hai, mit-ta nahi. */
export function VoidModal({ sale, onClose }: { sale: Sale; onClose: () => void }) {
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

export function RefundModal({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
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
