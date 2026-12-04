import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChefHat, Bike, Clock, CheckCircle2, XCircle, Plus, Phone, MapPin, Printer, ShoppingCart, Timer,
} from 'lucide-react';
import { useOrders, useCustomers } from '@/hooks/useData';
import { db, uid, logActivity } from '@/db/db';
import { money, num, tOnly, cx } from '@/lib/format';
import { Card, Stat, Modal, Field, Input, Select, Textarea, Empty, Badge, Tabs, SectionTitle } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { useCart } from '@/store/cart';
import { toast, toastUndo } from '@/store/ui';
import { useUnlocked } from '@/lib/integrations';
import { shiprocketPushOrder, buildShiprocketOrder } from '@/lib/integrationsActions';
import { printHTML } from '@/lib/receipt';
import { useT, tf } from '@/lib/i18n';
import { useCloud } from '@/store/cloud';
import { liveGate } from '@/lib/live/engine';
import { useLive, openOrders } from '@/store/live';
import LiveOrderCard from '@/components/pos/LiveOrderCard';
import { fetchGuestOrderHealth, fetchGuestCalls, markGuestCallDone, type GuestOrderHealth } from '@/lib/qrorder';
import type { GuestCall } from '@/lib/guestbill';
import type { Order } from '@/db/types';

const FLOW: Order['status'][] = ['new', 'preparing', 'ready', 'dispatched', 'delivered'];
const TONE: Record<Order['status'], any> = { new: 'warn', preparing: 'brand', ready: 'ok', dispatched: 'brand', delivered: 'muted', cancelled: 'bad' };

/** Orders & kitchen display — live board for delivery, takeaway and online orders. */
export default function Orders() {
  const tt = useT();
  const orders = useOrders() || [];
  const customers = useCustomers() || [];
  const s = useSettings();
  const shiprocketOn = useUnlocked('shiprocket');
  const nav = useNavigate();
  /* Guest (QR) orders ki sehat-patti: wo is page ke local orders me
   * nahi gine jate (wo live board par dikhte hain) — isliye DB me
   * asal ginati yahi alag se dikhti hai, taaki "guest order gayab"
   * wali bandish chhupe nahi (Dec 2026 asal fail). */
  const cloudCfg = useCloud((c) => c.cfg);
  const [gHealth, setGHealth] = useState<GuestOrderHealth | null>(null);
  useEffect(() => {
    if (!liveGate()) return;
    let on = true;
    fetchGuestOrderHealth(cloudCfg).then((h) => { if (on) setGHealth(h); }).catch(() => {});
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* Guest waiter-calls (Phase 4): guest page se "paani / bill / waiter
   * bulao" yahi dikhta hai — har 15 sec taaza. "Ho gaya" dabate hi
   * call band; guest ko dobara bhejne ki thandak wahi se hat ti hai
   * nahi — wo uske device par hai, yahan sirf haalat badalti hai. */
  const [gCalls, setGCalls] = useState<GuestCall[]>([]);
  useEffect(() => {
    if (!liveGate()) return;
    let on = true;
    const load = () => fetchGuestCalls(cloudCfg).then((rows) => { if (on) setGCalls(rows.filter((c) => c.status !== 'done').slice(0, 20)); }).catch(() => {});
    load();
    const iv = setInterval(load, 15000);
    return () => { on = false; clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const doneCall = async (c: GuestCall) => {
    setGCalls((prev) => prev.filter((x) => x.id !== c.id));
    const ok = await markGuestCallDone(cloudCfg, c);
    if (!ok) toast(tt('Call band nahi hua — connection check karein'), 'err');
  };
  const [tab, setTab] = useState<'board' | 'kds' | 'done'>('board');
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  /* Live (QR + screens) orders — ye local Dexie orders se alag
   * shared-DB feed hai. Poora order pattern (payment pakka, chef
   * ko bhejo, serve, bill, mana) yahi section se chalta hai. */
  const liveAll = useLive((x) => x.orders);
  const gateOn = liveGate();
  const liveOpen = gateOn ? openOrders(liveAll) : [];
  const liveRejected = gateOn
    ? liveAll.filter((o) => o.status === 'cancelled' && o.channel === 'qr' && Date.now() - o.ts < 24 * 3600 * 1000)
    : [];

  useEffect(() => { const t = setInterval(() => setTick((v) => v + 1), 15000); return () => clearInterval(t); }, []);

  const live = orders.filter((o: Order) => !['delivered', 'cancelled'].includes(o.status));
  // Bakery / sweets: custom orders run on a delivery schedule — sort the
  // board by promised date, then delivery slot, so the day's work queues up.
  const slotRank = (slot?: string) => {
    const i = ['Morning 9–12', 'Afternoon 12–4', 'Evening 4–8', 'Night 8–10'].indexOf(slot || '');
    return i < 0 ? 9 : i;
  };
  const board = (s.systemId === 'bakery' || s.systemId === 'sweets')
    ? [...live].sort((a: Order, b: Order) =>
        String(a.meta?.orderFor || '9999').localeCompare(String(b.meta?.orderFor || '9999')) ||
        slotRank(a.meta?.slot) - slotRank(b.meta?.slot) || a.ts - b.ts)
    : live;
  const done = orders.filter((o: Order) => ['delivered', 'cancelled'].includes(o.status));
  const late = live.filter((o: Order) => o.promisedAt && Date.now() > o.promisedAt);
  const avgPrep = (() => {
    const arr = orders.filter((o: Order) => o.readyAt).map((o: Order) => (o.readyAt! - o.ts) / 60000);
    return arr.length ? arr.reduce((t, v) => t + v, 0) / arr.length : 0;
  })();

  const advance = async (o: Order) => {
    const i = FLOW.indexOf(o.status);
    const next = FLOW[Math.min(i + 1, FLOW.length - 1)];
    const patch: Partial<Order> = { status: next };
    if (next === 'ready') patch.readyAt = Date.now();
    if (next === 'delivered') patch.deliveredAt = Date.now();
    await db.orders.update(o.id, patch);
    toast(tf('{no} → {status}', { no: o.orderNo, status: tt(next) }));
  };

  const billIt = (o: Order) => {
    useCart.getState().load(o.lines, o.customerId, o.customerName);
    useCart.getState().setChannel(o.channel === 'dine-in' ? 'counter' : (o.channel === 'online' ? 'online' : o.channel) as any);
    db.orders.update(o.id, { status: 'delivered', deliveredAt: Date.now() });
    nav('/pos');
  };

  const kot = (o: Order) => printHTML(`<html><head><meta charset="utf-8"><style>
    body{font-family:monospace;width:76mm;padding:6px}h2{margin:2px 0;font-size:16px}
    .row{display:flex;justify-content:space-between;font-size:14px;padding:2px 0;border-bottom:1px dashed #999}
    </style></head><body>
    <h2>KOT · ${o.orderNo}</h2>
    <div>${o.channel.toUpperCase()} · ${tOnly(o.ts)}</div>
    <div>${o.customerName || ''} ${o.phone || ''}</div><hr/>
    ${o.lines.map((l) => `<div class=row><span>${l.name}${l.note ? ' (' + l.note + ')' : ''}</span><b>x${l.qty}</b></div>`).join('')}
    ${o.note ? `<p>Note: ${o.note}</p>` : ''}
    </body></html>`);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Live orders')} value={num(live.length)} tone="brand" icon={<ChefHat size={16} />} />
        <Stat label={tt('Running late')} value={num(late.length)} tone={late.length ? 'bad' : 'ok'} icon={<Timer size={16} />} />
        <Stat label={tt('Avg prep time')} value={avgPrep.toFixed(0) + ' min'} tone="warn" icon={<Clock size={16} />} />
        <Stat label={tt('Completed')} value={num(done.filter((o: Order) => o.status === 'delivered').length)} tone="ok" icon={<CheckCircle2 size={16} />} />
      </div>
      {gHealth && (
        <p className={cx('rounded-xl border px-3 py-2 text-[11px] font-semibold', gHealth.ok ? 'border-line bg-surface2 text-ink2' : 'border-bad/40 bg-bad/10 text-bad')}>
          {!gHealth.ok
            ? tt('DB se guest orders ki jaanch nahi ho payi')
            : gHealth.latestTs > 0
              ? tf('DB me guest orders: {n} · aakhri order: {when} · jaanch: {at}', { n: gHealth.count, when: new Date(gHealth.latestTs).toLocaleString(), at: new Date(gHealth.checkedAt).toLocaleTimeString() })
              : tf('DB me guest orders: {n} · jaanch: {at}', { n: gHealth.count, at: new Date(gHealth.checkedAt).toLocaleTimeString() })}
          {gHealth.ok && <button className="ml-2 font-bold text-brand underline" onClick={() => nav('/live/board')}>{tt('Live board dekho')}</button>}
        </p>
      )}

      {gCalls.length > 0 && (
        <div className="rounded-2xl border border-warn/40 bg-warn/10 px-3 py-2">
          <p className="text-[11px] font-extrabold text-warn">{tt('Guest ki pukaar — waiter bulao')}</p>
          <div className="mt-1.5 space-y-1.5">
            {gCalls.map((c) => (
              <div key={c.id} className="flex items-center gap-2 text-[12px] text-ink">
                <span className="font-bold">
                  {c.kind === 'water' ? tt('Paani lao') : c.kind === 'bill' ? tt('Bill lao') : tt('Waiter bulao')}
                </span>
                <span className="text-ink2">
                  {c.tableLabel ? tf('Table {table}', { table: c.tableLabel }) : ''}
                  {c.orderNo ? ` · ${c.orderNo}` : ''} · {new Date(c.ts).toLocaleTimeString()}
                </span>
                <button className="btn-primary ml-auto px-2.5 py-1 text-[11px]" onClick={() => doneCall(c)}>{tt('Ho gaya')}</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {liveOpen.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-extrabold text-ink">{tt('Live orders — QR aur screens se')}</p>
          <p className="-mt-1.5 text-[11px] text-ink3">{tt('Payment pakka karo, chef ko bhejo, serve aur bill — poora pattern yahi se chalta hai.')}</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {liveOpen.map((o) => <LiveOrderCard key={o.id} o={o} now={Date.now()} actions />)}
          </div>
        </div>
      )}
      {liveRejected.length > 0 && (
        <div className="rounded-2xl border border-bad/30 bg-bad/5 px-3 py-2">
          <p className="text-[11px] font-extrabold text-bad">{tt('Mana kiye gaye guest orders (24 ghante)')}</p>
          {liveRejected.map((o) => (
            <p key={o.id} className="mt-1 text-[11px] text-ink2">
              <span className="font-mono font-bold">{o.orderNo}</span>
              {o.tableLabel ? ` · Table ${o.tableLabel}` : ''} — {o.rejectReason || tt('Mana kiya gaya')}
            </p>
          ))}
        </div>
      )}

      <Card>
        <SectionTitle title={tt('Orders & kitchen display')} sub={tt('Delivery, takeaway aur online orders ka live board')}
          right={<button className="btn-primary" onClick={() => setOpen(true)}><Plus size={15} /> {tt('New order')}</button>} />
        <Tabs active={tab} onChange={(t) => setTab(t as any)} tabs={[
          { id: 'board', label: tt('Order board'), count: live.length },
          { id: 'kds', label: tt('Kitchen display'), count: live.filter((o: Order) => o.status !== 'dispatched').length },
          { id: 'done', label: tt('History'), count: done.length },
        ]} />
      </Card>

      {tab === 'board' && (live.length === 0 ? <Empty title={tt('No live orders')} sub={tt('New order banaiye ya POS se delivery bill kijiye.')} icon={<Bike size={22} />} /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {board.map((o: Order) => {
            const mins = Math.floor((Date.now() - o.ts) / 60000);
            const isLate = o.promisedAt && Date.now() > o.promisedAt;
            return (
              <Card key={o.id} className={cx(isLate && 'ring-1 ring-bad/50')}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{o.orderNo} · <span className="capitalize text-ink3">{tt(o.channel)}</span></p>
                    <p className="truncate text-[11px] text-ink3">{o.customerName || tt('Walk-in')} {o.phone ? '· ' + o.phone : ''}</p>
                  </div>
                  <Badge tone={TONE[o.status]}>{tt(o.status)}</Badge>
                </div>
                {o.address && <p className="mt-1 flex gap-1 text-[11px] text-ink3"><MapPin size={12} className="mt-0.5 shrink-0" />{o.address}</p>}
                {(o.meta?.orderFor || o.meta?.slot || o.meta?.advance) && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {o.meta?.orderFor && <Badge tone="brand"> {o.meta.orderFor}</Badge>}
                    {o.meta?.slot && <Badge tone="muted">{tt(o.meta.slot)}</Badge>}
                    {!!o.meta?.advance && +o.meta.advance > 0 && (
                      <Badge tone="ok">{tf('Advance {advance} · balance {balance}', { advance: money(+o.meta.advance, s.currency), balance: money(Math.max(0, o.total - +o.meta.advance), s.currency) })}</Badge>
                    )}
                  </div>
                )}
                <div className="mt-2 space-y-1 rounded-xl border border-line p-2">
                  {o.lines.slice(0, 6).map((l) => (
                    <div key={l.id} className="flex justify-between text-[11px]"><span className="truncate text-ink2">{l.name}</span><span className="font-mono text-ink3">x{l.qty}</span></div>
                  ))}
                  {o.lines.length > 6 && <p className="text-[10px] text-ink3">{tf('+{count} more', { count: o.lines.length - 6 })}</p>}
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px]">
                  <span className={cx(isLate ? 'font-bold text-bad' : 'text-ink3')}><Clock size={11} className="mr-1 inline" />{tf('{mins} min ago', { mins })}</span>
                  <span className="font-mono font-bold text-brand">{money(o.total, s.currency)}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {o.status !== 'delivered' && <button className="btn-primary flex-1 px-2 py-1.5 text-xs" onClick={() => advance(o)}>→ {tt(FLOW[Math.min(FLOW.indexOf(o.status) + 1, 4)])}</button>}
                  <button className="btn-soft px-2 py-1.5 text-xs" onClick={() => kot(o)}><Printer size={13} /></button>
                  {o.phone && <a className="btn-soft px-2 py-1.5 text-xs" href={`tel:${o.phone}`}><Phone size={13} /></a>}
                  {shiprocketOn && (o.channel === 'delivery' || o.channel === 'online') && (
                    <button className="btn-soft px-2 py-1.5 text-xs" onClick={async () => {
                      const cust = o.customerId ? await db.customers.get(o.customerId) : null;
                      const r = await shiprocketPushOrder(buildShiprocketOrder({ invoiceNo: o.orderNo, ts: o.ts, lines: o.lines, total: o.total, payMode: 'Prepaid', customerName: o.customerName }, cust || { name: o.customerName, phone: o.phone, address: o.address }, { name: s.shopName, phone: s.phone, address: s.address }));
                      toast(r.message, r.ok ? 'ok' : 'err');
                    }}> Shiprocket</button>
                  )}
                  <button className="btn-soft px-2 py-1.5 text-xs" onClick={() => billIt(o)}><ShoppingCart size={13} /> {tt('Bill')}</button>
                  <button className="btn-ghost px-2 py-1.5 text-xs" onClick={async () => { const prev = o.status; await db.orders.update(o.id, { status: 'cancelled' }); toastUndo(tf('{no} cancelled', { no: o.orderNo }), async () => { await db.orders.update(o.id, { status: prev }); toast(tt('Restored')); }); }}><XCircle size={13} /></button>
                </div>
              </Card>
            );
          })}
        </div>
      ))}

      {tab === 'kds' && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {live.filter((o: Order) => o.status !== 'dispatched').map((o: Order) => {
            const mins = Math.floor((Date.now() - o.ts) / 60000);
            return (
              <button key={o.id} onClick={() => advance(o)}
                className={cx('rounded-2xl border p-3 text-left transition',
                  mins > 20 ? 'border-bad bg-bad/10' : mins > 10 ? 'border-warn bg-warn/10' : 'border-line bg-surface')}>
                <div className="flex items-center justify-between">
                  <p className="text-base font-extrabold text-ink">{o.orderNo}</p>
                  <span className={cx('font-mono text-sm font-bold', mins > 20 ? 'text-bad' : mins > 10 ? 'text-warn' : 'text-ink3')}>{mins}m</span>
                </div>
                <p className="mb-2 text-[11px] uppercase tracking-wide text-ink3">{tt(o.channel)} · {tt(o.status)}</p>
                {o.lines.map((l) => (
                  <p key={l.id} className="text-sm text-ink"><b className="font-mono text-brand">{l.qty}×</b> {l.name}{l.note ? <span className="text-[11px] text-warn"> ({l.note})</span> : null}</p>
                ))}
                {o.note && <p className="mt-1 rounded-lg bg-warn/10 p-1.5 text-[11px] text-warn">{o.note}</p>}
                <p className="mt-2 text-center text-[11px] font-semibold text-brand">{tt('tap to bump →')}</p>
              </button>
            );
          })}
          {live.length === 0 && <Empty title={tt('Kitchen is clear ')} sub={tt('Koi pending order nahi hai.')} />}
        </div>
      )}

      {tab === 'done' && (done.length === 0 ? <Empty title={tt('No completed orders yet')} /> : (
        <Card pad={false}>
          {done.slice(0, 100).map((o: Order) => (
            <div key={o.id} className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs last:border-0">
              <span className="w-24 shrink-0 font-semibold text-ink">{o.orderNo}</span>
              <span className="min-w-0 flex-1 truncate text-ink3">{o.customerName || tt('Walk-in')} · {tt(o.channel)} · {tOnly(o.ts)}</span>
              <Badge tone={TONE[o.status]}>{tt(o.status)}</Badge>
              <span className="font-mono text-ink">{money(o.total, s.currency)}</span>
            </div>
          ))}
        </Card>
      ))}

      {open && <NewOrder customers={customers} onClose={() => setOpen(false)} />}
    </div>
  );
}

function NewOrder({ customers, onClose }: { customers: any[]; onClose: () => void }) {
  const tt = useT();
  const s = useSettings();
  const cart = useCart();
  const [f, setF] = useState({
    channel: 'delivery' as Order['channel'], customerId: '', name: '', phone: '', address: '',
    note: '', prep: '20', rider: '',
  });

  const lines = cart.lines;
  const total = useMemo(() => lines.reduce((t, l) => t + l.price * l.qty - l.discount, 0), [lines]);

  const save = async () => {
    if (!lines.length) return toast(tt('Pehle POS cart me items add kijiye'), 'err');
    const rec: Order = {
      id: uid('o_'), orderNo: 'ORD-' + Date.now().toString().slice(-6), ts: Date.now(),
      channel: f.channel, status: 'new', lines, total: +total.toFixed(2),
      customerId: f.customerId || undefined, customerName: f.name || undefined, phone: f.phone || undefined,
      address: f.address || undefined, note: f.note || undefined, rider: f.rider || undefined,
      prepMinutes: +f.prep || 20, promisedAt: Date.now() + (+f.prep || 20) * 60000,
    };
    await db.orders.add(rec);
    await logActivity('order', `Order ${rec.orderNo} (${rec.channel}) ${money(rec.total, s.currency)}`);
    cart.clear();
    toast(tf('Order {no} created', { no: rec.orderNo }));
    onClose();
  };

  return (
    <Modal open onClose={onClose} wide title={tt('New order')}
      footer={<button className="btn-primary w-full" onClick={save}>{tf('Create order · {total}', { total: money(total, s.currency) })}</button>}>
      <p className="mb-3 rounded-xl border border-line bg-surface2/40 p-3 text-[11px] text-ink2">
        {tf('Order items aapke POS cart se aate hain ({count} items · {total}). Cart khali ho to pehle POS me items add kijiye.', { count: lines.length, total: money(total, s.currency) })}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tt('Channel')}>
          <Select value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value as any })}>
            <option value="delivery">{tt('Delivery')}</option><option value="takeaway">{tt('Takeaway')}</option>
            <option value="dine-in">{tt('Dine-in')}</option><option value="online">{tt('Online / aggregator')}</option><option value="pickup">{tt('Pickup')}</option>
          </Select>
        </Field>
        <Field label={tt('Customer')}>
          <Select value={f.customerId} onChange={(e) => {
            const c = customers.find((x: any) => x.id === e.target.value);
            setF({ ...f, customerId: e.target.value, name: c?.name || '', phone: c?.phone || '', address: c?.address || '' });
          }}>
            <option value="">{tt('Walk-in / new')}</option>
            {customers.map((c: any) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}
          </Select>
        </Field>
        <Field label={tt('Name')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={tt('Phone')}><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" /></Field>
        <Field label={tt('Prep / promise (minutes)')}><Input inputMode="numeric" value={f.prep} onChange={(e) => setF({ ...f, prep: e.target.value })} /></Field>
        <Field label={tt('Rider / staff')}><Input value={f.rider} onChange={(e) => setF({ ...f, rider: e.target.value })} placeholder={tt('Optional')} /></Field>
      </div>
      <Field label={tt('Address')} className="mt-3"><Textarea rows={2} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <Field label={tt('Kitchen note')} className="mt-3"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={tt('Less spicy, no onion…')} /></Field>
    </Modal>
  );
}
