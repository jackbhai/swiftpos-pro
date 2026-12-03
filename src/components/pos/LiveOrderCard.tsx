/** Live order ka POORA card — board, Orders section, har jagah ek
 * hi card: items (chinh ke saath), customer, table, rakam, samay,
 * payment badge aur 6-step patti. `actions` ho to counter ke saare
 * kaam yahi se hote hain: payment pakka, chef ko bhejo, serve,
 * bill, mana karo. Pattern ke saare badlav lib/live/stations ke
 * shudh functions se hote hain aur pushLiveOrderUpdate se DB tak
 * jate hain — card khud koi status nahi gadhta. */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCheck, ChefHat, Clock3, Phone, ReceiptText, Send, XCircle } from 'lucide-react';
import { Badge, Modal, Field, Input } from '@/components/ui';
import { FoodMark } from '@/components/pos/FoodMarks';
import OrderProgress from '@/components/pos/OrderProgress';
import { db, uid } from '@/db/db';
import { money, cx } from '@/lib/format';
import { liveOrderStage, ORDER_STAGE_KEYS, ORDER_TYPE_LABEL } from '@/lib/rms';
import {
  confirmLivePayment, derivePayState, payMethodLabel, rejectLiveOrder,
  sendToKitchen, serveLiveOrder,
} from '@/lib/live/stations';
import { pushLiveOrderUpdate } from '@/lib/live/engine';
import { useCart } from '@/store/cart';
import { useBillMeta } from '@/store/billMeta';
import { useLive } from '@/store/live';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { toast } from '@/store/ui';
import { useT, tf } from '@/lib/i18n';
import type { CartLine, LiveOrder } from '@/db/types';

const REJECT_PRESETS = ['Item khatam hai', 'Kitchen band hai', 'Bahut der lagegi'];

export function PayBadge({ o }: { o: LiveOrder }) {
  const tt = useT();
  const state = derivePayState(o);
  const method = payMethodLabel(o);
  if (state === 'confirmed') {
    return (
      <span className="inline-flex flex-col items-start gap-0.5">
        <Badge tone="ok">{tt('Payment pakka')}</Badge>
        {o.payConfirmedBy && <span className="text-[10px] text-ink3">{tf('{by} ne pakka kiya', { by: o.payConfirmedBy })}</span>}
      </span>
    );
  }
  if (state === 'claimed') return <Badge tone="warn">{tf('{method} — pushti baki', { method: method || 'UPI' })}</Badge>;
  return <Badge tone="bad">{tt('Payment baki hai')}</Badge>;
}

export default function LiveOrderCard({ o, now, actions = false }: { o: LiveOrder; now: number; actions?: boolean }) {
  const tt = useT();
  const s = useSettings();
  const nav = useNavigate();
  const staffName = useSession((x) => x.staff?.name);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');

  const stage = liveOrderStage(o);
  const age = Math.max(0, Math.floor((now - o.ts) / 60000));
  const payState = derivePayState(o);
  const isQr = o.channel === 'qr';
  const waitingKitchen = isQr && o.kotAt == null && o.status === 'new';
  const canServe = !o.servedAt && (o.status === 'ready' || o.status === 'packed');
  const late = age >= 15 && stage < 3 && o.status !== 'cancelled';

  const billIt = async () => {
    // Line ki keemat live order par darj hai; purani rows (bina
    // price) par product ki asal keemat fallback hai. Addons ki
    // keemat price me pehle se judi hai — isliye cart line par
    // addons dobara nahi lagaye (dohra hisaab nahi hoga).
    const lines: CartLine[] = [];
    for (const l of o.lines) {
      let price = l.price;
      let gst = 0;
      let cost = 0;
      if (price == null) {
        const p = await db.products.get(l.productId).catch(() => undefined);
        price = p?.price ?? 0; gst = p?.gst ?? 0; cost = p?.cost ?? 0;
      }
      lines.push({
        id: uid('cl_'), productId: l.productId, name: l.name, qty: l.qty,
        price, basePrice: price, cost, gst, unit: l.unit || 'pc', discount: 0, note: l.note,
      });
    }
    if (!lines.length) return;
    useCart.getState().load(lines, undefined, o.customerName);
    useCart.getState().setChannel('counter');
    // Bill par table bhi chhape — billMeta ka tableNo wahi hai jo
    // POS haath se bharta hai.
    if (o.tableLabel) useBillMeta.getState().setField('tableNo', o.tableLabel);
    useLive.getState().set({ billForOrderId: o.id, billForOrderTs: Date.now() });
    nav('/pos');
    toast(tf('{no} ka bill POS par khul gaya hai', { no: o.orderNo }));
  };

  return (
    <div className={cx('rounded-2xl border border-line bg-surface p-3', late && 'border-bad/50')}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-xl font-black tracking-tight text-ink">{o.orderNo}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink3">
            {o.tableLabel && <span className="font-bold text-ink2">{tf('Table {x}', { x: o.tableLabel })}</span>}
            <span>{tt(ORDER_TYPE_LABEL[o.channel] ?? o.channel)}</span>
            {o.customerName && <span className="truncate font-semibold text-ink2">{o.customerName}</span>}
            {o.phone && (actions
              ? <a href={`tel:${o.phone}`} className="inline-flex items-center gap-0.5 font-semibold text-brand"><Phone size={10} /> {o.phone}</a>
              : <span>{o.phone}</span>)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge tone={o.status === 'cancelled' ? 'bad' : stage >= 3 ? 'ok' : stage >= 1 ? 'brand' : 'warn'}>{tt(ORDER_STAGE_KEYS[stage])}</Badge>
          <span className={cx('inline-flex items-center gap-1 font-mono text-[11px]', late ? 'font-bold text-bad' : 'text-ink3')}>
            <Clock3 size={11} /> {tf('{m} min', { m: age })}
          </span>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <PayBadge o={o} />
        {late && <Badge tone="bad">{tt('Der ho rahi hai')}</Badge>}
        {waitingKitchen && <Badge tone="warn">{tt('Counter par hai — chef ko bhejna baki')}</Badge>}
        {!!o.saleId && <Badge tone="ok">{tt('Bill ban gaya')}</Badge>}
      </div>

      <div className="mt-2.5 space-y-1 rounded-xl border border-line p-2">
        {o.lines.map((l, i) => (
          <div key={i} className="flex items-start gap-1.5 text-xs">
            <FoodMark type={l.foodType} size={13} />
            <span className="min-w-0 flex-1">
              <span className="font-semibold text-ink">{l.qty} × {l.name}</span>
              {l.addons && l.addons.length > 0 && <span className="block truncate text-[10px] text-brand">+ {l.addons.join(', ')}</span>}
              {l.note && <span className="block truncate text-[10px] text-warn">{l.note}</span>}
            </span>
            {l.price != null && <span className="shrink-0 font-mono text-ink2">{money(l.price * l.qty, s.currency)}</span>}
          </div>
        ))}
      </div>

      <div className="mt-2.5"><OrderProgress stage={stage} compact /></div>

      <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
        <span className="text-[11px] font-bold text-ink3">{tt('Total')}</span>
        <span className="font-mono text-base font-extrabold text-brand">{money(o.total, s.currency)}</span>
      </div>

      {actions && o.status !== 'cancelled' && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {payState !== 'confirmed' && !o.saleId && (
            <button className="btn-soft flex-1 px-2 py-2.5 text-xs font-bold" onClick={() => pushLiveOrderUpdate(confirmLivePayment(o, staffName))}>
              <CheckCheck size={14} /> {tt('Payment pakka karo')}
            </button>
          )}
          {waitingKitchen && (
            <button className="btn-primary flex-1 px-2 py-2.5 text-xs font-bold" onClick={() => pushLiveOrderUpdate(sendToKitchen(o))}>
              <Send size={14} /> {tt('Chef ko bhejo')}
            </button>
          )}
          {isQr && o.kotAt != null && o.status === 'new' && (
            <span className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-surface2 px-2 py-2.5 text-[11px] font-bold text-ink2">
              <ChefHat size={13} /> {tt('Chef ko bhej diya')}
            </span>
          )}
          {canServe && (
            <button className="btn-primary flex-1 px-2 py-2.5 text-xs font-bold" onClick={() => pushLiveOrderUpdate(serveLiveOrder(o))}>
              <CheckCheck size={14} /> {tt('Serve ho gaya')}
            </button>
          )}
          {o.servedAt && !o.saleId && (
            <button className="btn-primary flex-1 px-2 py-2.5 text-xs font-bold" onClick={billIt}>
              <ReceiptText size={14} /> {tt('Bill banao')}
            </button>
          )}
          {o.status !== 'delivered' && !o.saleId && (
            <button className="btn-ghost px-2 py-2.5 text-xs font-bold text-bad" onClick={() => { setReason(''); setRejectOpen(true); }}>
              <XCircle size={14} /> {tt('Mana karo')}
            </button>
          )}
        </div>
      )}

      {rejectOpen && (
        <Modal open onClose={() => setRejectOpen(false)} title={tt('Order mana karo')}
          footer={(
            <div className="flex gap-2">
              <button className="btn-soft flex-1 py-2.5" onClick={() => setRejectOpen(false)}>{tt('Band karo')}</button>
              <button className="btn-primary flex-1 py-2.5" onClick={() => { pushLiveOrderUpdate(rejectLiveOrder(o, reason)); setRejectOpen(false); toast(tf('{no} mana kar diya', { no: o.orderNo })); }}>
                {tt('Mana kar do')}
              </button>
            </div>
          )}>
          <p className="text-xs text-ink2">{tt('Wajah guest ko uske page par saaf dikhegi — sahi wajah chunein ya likhein.')}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {REJECT_PRESETS.map((r) => (
              <button key={r} className={cx('chip text-[11px]', reason === r && 'chip-on')} onClick={() => setReason(r)}>{tt(r)}</button>
            ))}
          </div>
          <Field label={tt('Mana karne ki wajah')} className="mt-3">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tt('Item khatam hai')} />
          </Field>
        </Modal>
      )}
    </div>
  );
}
