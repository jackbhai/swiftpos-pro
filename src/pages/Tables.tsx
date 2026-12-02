import { useEffect, useMemo, useState } from 'react';
import { Plus, Utensils, Users, QrCode, CloudUpload } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTables, useHolds, useReservations, useWaitlist, useStaff } from '@/hooks/useData';
import { db, uid } from '@/db/db';
import { Card, Stat, Modal, Field, Input, Empty, Select } from '@/components/ui';
import { useCart } from '@/store/cart';
import { useSettings, useShop } from '@/store/settings';
import { useCloud } from '@/store/cloud';
import { useCatalog } from '@/hooks/useCatalog';
import { liveGate } from '@/lib/live/engine';
import { encodeQrCfg, menuSnapshot, publishMenuSnapshot, qrOrderUrl } from '@/lib/qrorder';
import { printHTML } from '@/lib/receipt';
import { toast } from '@/store/ui';
import { cx } from '@/lib/format';
import { useT, tf } from '@/lib/i18n';
import { tableTone, sessionMinutes, mergeTablePair, splitMergedNames, transferHold, stageFromKot, ORDER_STAGE_KEYS } from '@/lib/rms';
import { INTEGRATIONS, isUnlockedFrom } from '@/lib/integrations';
import QRCode from 'qrcode';
import type { Table, HeldBill, Reservation, WaitlistEntry } from '@/db/types';

const TONE_CLASS: Record<string, string> = {
  ok: 'border-ok/50 bg-ok/10 text-ok',
  warn: 'border-warn/60 bg-warn/10 text-warn',
  brand: 'border-brand/60 bg-brand/10 text-brand',
  violet: 'border-warn/60 bg-warn/10 text-warn',
};

export default function Tables() {
  const tt = useT();
  const tables = (useTables() || []) as Table[];
  const holds = (useHolds() || []) as HeldBill[];
  const reservations = (useReservations() || []) as Reservation[];
  const waitlist = (useWaitlist() || []) as WaitlistEntry[];
  const staffList = (useStaff() || []) as any[];
  const cart = useCart();
  const nav = useNavigate();
  const { modules } = useShop();
  const s = useSettings();
  const cloud = useCloud();
  const { products } = useCatalog();
  const [open, setOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrImgs, setQrImgs] = useState<Record<string, string>>({});
  const [publishing, setPublishing] = useState(false);
  const [f, setF] = useState({ name: '', area: 'Indoor', seats: '4' });
  const [selId, setSelId] = useState<string | null>(null);
  const [mergeWith, setMergeWith] = useState('');
  const [transferTo, setTransferTo] = useState('');
  const [resF, setResF] = useState({ name: '', phone: '', people: '2', when: '', tableId: '' });
  const [waitF, setWaitF] = useState({ name: '', people: '2', est: '15' });
  const [hoursDraft, setHoursDraft] = useState<Record<string, { from: string; to: string }>>({});
  const dbOn = liveGate();

  const sel = tables.find((t) => t.id === selId) ?? null;
  const categories = useMemo(() => [...new Set((products as any[]).map((p) => p.category || 'Menu'))], [products]);

  const publishMenu = async () => {
    setPublishing(true);
    const upi = s.upiAccounts.find((u) => u.isDefault) ?? s.upiAccounts[0];
    const providers = INTEGRATIONS.filter((i) => i.category === 'Payments' && isUnlockedFrom(s.integrations, i.id)).map((i) => i.name);
    const snap = menuSnapshot(products as any, s.shopName, Date.now(), {
      pay: { upiVpa: upi?.vpa, upiPayee: upi?.payeeName, providers, counterCash: true },
      hours: s.menuCategoryHours,
    });
    const ok = await publishMenuSnapshot(cloud.cfg, snap);
    setPublishing(false);
    toast(ok ? tt('Menu publish ho gaya — ab table QR kaam karega') : tt('Menu publish nahi hua — database connection check karein'), ok ? undefined : 'err');
  };

  useEffect(() => {
    if (!qrOpen || !dbOn) return;
    const cfgParam = encodeQrCfg(cloud.cfg, s.shopName);
    (async () => {
      const out: Record<string, string> = {};
      for (const t of tables) {
        out[t.id] = await QRCode.toDataURL(qrOrderUrl(window.location.href, t.name, cfgParam), { width: 220, margin: 1 });
      }
      setQrImgs(out);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrOpen]);

  const printQrs = () => {
    const cards = tables.map((t) => `<div style="display:inline-block;text-align:center;border:1px solid #ccc;border-radius:12px;padding:14px;margin:6px;width:200px"><img src="${qrImgs[t.id]}" style="width:170px;height:170px"/><div style="font-weight:800;font-size:15px">${s.shopName}</div><div style="font-size:12px;color:#555">${t.name} · ${tt('Scan karke order karein')}</div></div>`).join('');
    printHTML(`<html><head><meta charset="utf-8"><title>Table QR</title></head><body style="font-family:system-ui,Arial">${cards}</body></html>`);
  };

  const add = async () => {
    if (!f.name.trim()) return toast(tt('Name required'), 'err');
    await db.restaurantTables.add({ id: uid('t_'), name: f.name, area: f.area, seats: +f.seats || 2, status: 'free' });
    toast(tt('Table added')); setOpen(false); setF({ name: '', area: 'Indoor', seats: '4' });
  };

  const startOrder = async (t: Table) => {
    cart.setTable(t.id, t.name);
    cart.setChannel('counter');
    if (t.waiterName) cart.setWaiter(t.waiterName);
    if (t.status === 'free' || t.status === 'reserved') {
      await db.restaurantTables.update(t.id, { status: 'occupied', since: Date.now(), reservationId: undefined } as any);
    }
    toast(tf('{name} selected', { name: t.name }));
    nav('/pos');
  };

  const freeTable = async (t: Table) => {
    await db.restaurantTables.update(t.id, { status: 'free', since: undefined, waiterName: undefined, mergedNames: undefined, reservationId: undefined } as any);
    toast(tf('{name} cleared', { name: t.name }));
  };

  const doMerge = async () => {
    if (!sel || !mergeWith) return;
    const other = tables.find((t) => t.id === mergeWith);
    if (!other) return;
    const { main, other: oth } = mergeTablePair(sel, other);
    await db.restaurantTables.update(main.id, main as any);
    await db.restaurantTables.update(oth.id, oth as any);
    for (const h of holds.filter((h) => h.tableId === other.id)) {
      await db.holds.update(h.id, { tableId: main.id, tableName: main.name } as any);
    }
    setMergeWith('');
    toast(tt('Tables merged'));
  };

  const doSplit = async () => {
    if (!sel) return;
    const names = splitMergedNames(sel);
    for (const name of names) {
      await db.restaurantTables.add({ id: uid('t_'), name, area: sel.area, seats: sel.seats, status: 'free' });
    }
    await db.restaurantTables.update(sel.id, { mergedNames: undefined } as any);
    toast(tt('Tables split'));
  };

  const doTransfer = async () => {
    if (!sel || !transferTo) return;
    const to = tables.find((t) => t.id === transferTo);
    if (!to) return;
    let fromPatch: Partial<Table> = { status: 'free', since: undefined };
    let toPatch: Partial<Table> = { status: 'occupied', since: sel.since ?? Date.now() };
    for (const h of holds.filter((h) => h.tableId === sel.id)) {
      const r = transferHold(h, sel, to);
      await db.holds.update(h.id, { tableId: r.hold.tableId, tableName: r.hold.tableName } as any);
      fromPatch = r.from; toPatch = r.to;
    }
    await db.restaurantTables.update(sel.id, fromPatch as any);
    await db.restaurantTables.update(to.id, toPatch as any);
    setTransferTo(''); setSelId(to.id);
    toast(tf('Order transferred to {name}', { name: to.name }));
  };

  const addReservation = async () => {
    if (!resF.name.trim() || !resF.when) return toast(tt('Name and time required'), 'err');
    const ts = new Date(resF.when).getTime();
    if (!ts) return toast(tt('Name and time required'), 'err');
    const tbl = tables.find((t) => t.id === resF.tableId);
    const id = uid('r_');
    await db.reservations.add({ id, name: resF.name.trim(), phone: resF.phone.trim(), ts, people: +resF.people || 2, status: 'booked', tableId: tbl?.id, tableName: tbl?.name });
    if (tbl && tbl.status === 'free') await db.restaurantTables.update(tbl.id, { status: 'reserved', reservationId: id } as any);
    setResF({ name: '', phone: '', people: '2', when: '', tableId: '' });
    toast(tt('Reservation saved'));
  };

  const seatReservation = async (r: Reservation) => {
    await db.reservations.update(r.id, { status: 'seated' });
    if (r.tableId) {
      await db.restaurantTables.update(r.tableId, { status: 'occupied', since: Date.now(), reservationId: undefined } as any);
      const t = tables.find((x) => x.id === r.tableId);
      if (t) { cart.setTable(t.id, t.name); cart.setChannel('counter'); }
    }
    toast(tt('Guest seated'));
    nav('/pos');
  };

  const cancelReservation = async (r: Reservation) => {
    await db.reservations.update(r.id, { status: 'cancelled' });
    if (r.tableId) {
      const t = tables.find((x) => x.id === r.tableId);
      if (t?.reservationId === r.id && t.status === 'reserved') await db.restaurantTables.update(t.id, { status: 'free', reservationId: undefined } as any);
    }
    toast(tt('Reservation cancelled'));
  };

  const addWait = async () => {
    if (!waitF.name.trim()) return toast(tt('Name required'), 'err');
    await db.waitlist.add({ id: uid('w_'), createdAt: Date.now(), customerName: waitF.name.trim(), service: 'Table', status: 'waiting', people: +waitF.people || 2, estWaitMin: +waitF.est || 15 } as any);
    setWaitF({ name: '', people: '2', est: '15' });
    toast(tt('Added to waitlist'));
  };

  const allotWait = async (w: WaitlistEntry, tableId: string) => {
    const t = tables.find((x) => x.id === tableId);
    if (!t) return;
    await db.waitlist.update(w.id, { status: 'booked', tableId: t.id, tableName: t.name } as any);
    await db.restaurantTables.update(t.id, { status: 'occupied', since: Date.now() } as any);
    cart.setTable(t.id, t.name); cart.setChannel('counter');
    toast(tf('Table allotted to {name}', { name: w.customerName }));
    nav('/pos');
  };

  const saveHours = async (category: string) => {
    const d = hoursDraft[category];
    const cur = s.menuCategoryHours.filter((h) => h.category !== category);
    const next = d?.from && d?.to ? [...cur, { category, from: d.from, to: d.to }] : cur;
    s.set({ menuCategoryHours: next } as any);
    toast(tt('Menu hours saved'));
  };

  const areas = [...new Set(tables.map((t) => t.area))];
  const booked = reservations.filter((r) => r.status === 'booked').sort((a, b) => a.ts - b.ts);
  const waiting = waitlist.filter((w) => w.status === 'waiting');

  return (
    <div className="space-y-3">
      {!modules.tables && (
        <Card className="border-warn/40 bg-warn/5 text-xs text-warn">
          {tt('Table service is not part of your current shop type. Enable it in Settings → Shop Type → modules, or switch to Restaurant/Cafe.')}
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Tables')} value={tables.length} icon={<Utensils size={16} />} />
        <Stat label={tt('Occupied')} value={tables.filter((t) => t.status === 'occupied').length} tone="warn" />
        <Stat label={tt('Free')} value={tables.filter((t) => t.status === 'free').length} tone="ok" />
        <Stat label={tt('Open KOTs')} value={holds.length} icon={<Users size={16} />} />
      </div>

      <Card className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-bold text-ink">{tt('Floor plan')}</p>
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold text-ink3">
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-ok" />{tt('Free')}</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-brand" />{tt('Running')}</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-warn" />{tt('Bill ready')}</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: '#8b5cf6' }} />{tt('Reserved')}</span>
        </div>
        {dbOn ? (
          <>
            <button className="btn-soft ml-auto" onClick={publishMenu} disabled={publishing}><CloudUpload size={15} /> {publishing ? tt('Publish ho raha…') : tt('QR menu publish karo')}</button>
            <button className="btn-soft" onClick={() => setQrOpen(true)}><QrCode size={15} /> {tt('Table QR')}</button>
          </>
        ) : (
          <p className="ml-auto text-[11px] text-ink3">{tt('Table QR ordering ke liye pehle Apna Database jodein (Cloud page) — bina database ke QR order nahi chalta.')}</p>
        )}
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> {tt('Add table')}</button>
      </Card>

      {tables.length === 0 ? <Empty title={tt('No tables configured')} /> : areas.map((area) => (
        <Card key={area}>
          <p className="label">{area}</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
            {tables.filter((t) => t.area === area).map((t) => {
              const tone = tableTone(t.status);
              const mins = sessionMinutes(t);
              const hold = holds.find((h) => h.tableId === t.id);
              const reservedStyle = t.status === 'reserved' ? { borderColor: 'rgba(139,92,246,.55)', background: 'rgba(139,92,246,.10)', color: '#8b5cf6' } : undefined;
              return (
                <button key={t.id} onClick={() => setSelId(t.id)}
                  onContextMenu={async (e) => { e.preventDefault(); await freeTable(t); }}
                  style={reservedStyle}
                  className={cx('flex aspect-square flex-col items-center justify-center rounded-xl border px-1 text-xs font-bold transition',
                    t.status !== 'reserved' && TONE_CLASS[tone], selId === t.id && 'ring-2 ring-brand ring-offset-1')}>
                  <Utensils size={16} className="mb-1" />{t.name}
                  {(t.mergedNames?.length ?? 0) > 0 && <span className="text-[9px] font-bold">+ {t.mergedNames!.join(', ')}</span>}
                  <span className="text-[10px] font-normal opacity-80">{tf('{seats} seats', { seats: t.seats })}</span>
                  {mins !== null && t.status !== 'free' && <span className="text-[10px] font-extrabold">{mins} min</span>}
                  {t.waiterName && <span className="max-w-full truncate text-[9px] font-medium opacity-80">{t.waiterName}</span>}
                  {hold && <span className="mt-0.5 rounded bg-black/15 px-1 py-px text-[9px] font-extrabold">{tt(ORDER_STAGE_KEYS[stageFromKot(hold)])}</span>}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-ink3">{tt('Tap a table for actions · right-click frees the table.')}</p>
        </Card>
      ))}

      {sel && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-extrabold text-ink">{sel.name}</p>
            <span className="chip py-0.5 text-[10px]">{tt(sel.status === 'free' ? 'Free' : sel.status === 'occupied' ? 'Running' : sel.status === 'billed' ? 'Bill ready' : 'Reserved')}</span>
            {sessionMinutes(sel) !== null && <span className="text-[11px] font-bold text-ink3">{tf('{mins} min on this table', { mins: sessionMinutes(sel) ?? 0 })}</span>}
            <button className="btn-primary ml-auto px-3 py-1.5 text-xs" onClick={() => startOrder(sel)}>{tt('Order / Bill kholo')}</button>
            {sel.status !== 'free' && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => freeTable(sel)}>{tt('Free table')}</button>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={tt('Waiter')}>
              <Select value={sel.waiterName ?? ''} onChange={async (e) => {
                const name = e.target.value || undefined;
                await db.restaurantTables.update(sel.id, { waiterName: name } as any);
                for (const h of holds.filter((h) => h.tableId === sel.id)) await db.holds.update(h.id, { waiterName: name } as any);
              }}>
                <option value="">{tt('Waiter select karein')}</option>
                {sel.waiterName && !staffList.some((w: any) => w.name === sel.waiterName) && <option value={sel.waiterName}>{sel.waiterName}</option>}
                {staffList.map((w: any) => <option key={w.id} value={w.name}>{w.name}</option>)}
              </Select>
            </Field>
            <Field label={tt('Merge with table')}>
              <div className="flex gap-1.5">
                <Select value={mergeWith} onChange={(e) => setMergeWith(e.target.value)}>
                  <option value="">{tt('Select…')}</option>
                  {tables.filter((t) => t.id !== sel.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
                <button className="btn-soft px-3" disabled={!mergeWith} onClick={doMerge}>{tt('Merge')}</button>
              </div>
            </Field>
            <Field label={tt('Transfer order to')}>
              <div className="flex gap-1.5">
                <Select value={transferTo} onChange={(e) => setTransferTo(e.target.value)}>
                  <option value="">{tt('Select…')}</option>
                  {tables.filter((t) => t.id !== sel.id && t.status === 'free').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
                <button className="btn-soft px-3" disabled={!transferTo} onClick={doTransfer}>{tt('Transfer')}</button>
              </div>
            </Field>
            <Field label={tt('Split merged tables')}>
              <button className="btn-soft w-full" disabled={!(sel.mergedNames?.length)} onClick={doSplit}>{tt('Split')}</button>
            </Field>
          </div>
          {(() => { const hold = holds.find((h) => h.tableId === sel.id); return hold ? <OrderProgressRow stage={stageFromKot(hold)} /> : null; })()}
        </Card>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="space-y-3">
          <p className="text-sm font-bold text-ink">{tt('Reservations')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label={tt('Guest name')}><Input value={resF.name} onChange={(e) => setResF({ ...resF, name: e.target.value })} /></Field>
            <Field label={tt('Phone')}><Input value={resF.phone} onChange={(e) => setResF({ ...resF, phone: e.target.value })} inputMode="tel" /></Field>
            <Field label={tt('People')}><Input value={resF.people} onChange={(e) => setResF({ ...resF, people: e.target.value })} inputMode="numeric" /></Field>
            <Field label={tt('Date & time')}><Input type="datetime-local" value={resF.when} onChange={(e) => setResF({ ...resF, when: e.target.value })} /></Field>
            <Field label={tt('Table (optional)')}>
              <Select value={resF.tableId} onChange={(e) => setResF({ ...resF, tableId: e.target.value })}>
                <option value="">{tt('Any table')}</option>
                {tables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            <div className="flex items-end"><button className="btn-primary w-full" onClick={addReservation}>{tt('Book table')}</button></div>
          </div>
          {booked.length === 0 ? <p className="text-[11px] text-ink3">{tt('No upcoming reservations')}</p> : booked.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
              <span className="font-bold text-ink">{r.name}</span>
              <span className="text-ink3">{new Date(r.ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {tf('{n} people', { n: r.people })}{r.tableName ? ` · ${r.tableName}` : ''}</span>
              <button className="btn-primary ml-auto px-2.5 py-1 text-[11px]" onClick={() => seatReservation(r)}>{tt('Seat guest')}</button>
              <button className="btn-ghost px-2.5 py-1 text-[11px]" onClick={() => cancelReservation(r)}>{tt('Cancel')}</button>
            </div>
          ))}
        </Card>

        <Card className="space-y-3">
          <p className="text-sm font-bold text-ink">{tt('Waitlist')}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label={tt('Guest name')}><Input value={waitF.name} onChange={(e) => setWaitF({ ...waitF, name: e.target.value })} /></Field>
            <Field label={tt('People')}><Input value={waitF.people} onChange={(e) => setWaitF({ ...waitF, people: e.target.value })} inputMode="numeric" /></Field>
            <Field label={tt('Est. wait (min)')}><Input value={waitF.est} onChange={(e) => setWaitF({ ...waitF, est: e.target.value })} inputMode="numeric" /></Field>
          </div>
          <button className="btn-soft w-full" onClick={addWait}>{tt('Add to waitlist')}</button>
          {waiting.length === 0 ? <p className="text-[11px] text-ink3">{tt('Waitlist is empty')}</p> : waiting.map((w) => (
            <WaitRow key={w.id} w={w} tables={tables} onAllot={allotWait} onDrop={async () => { await db.waitlist.update(w.id, { status: 'dropped' }); }} tt={tt} />
          ))}
        </Card>
      </div>

      <Card className="space-y-2">
        <p className="text-sm font-bold text-ink">{tt('Menu hours (category timings)')}</p>
        <p className="text-[11px] text-ink3">{tt('Set hours for a category (e.g. Breakfast 07:00–11:00). Outside these hours the guest QR menu shows that category closed. Leave empty for all-day.')}</p>
        {categories.map((c) => {
          const saved = s.menuCategoryHours.find((h) => h.category === c);
          const d = hoursDraft[c] ?? { from: saved?.from ?? '', to: saved?.to ?? '' };
          return (
            <div key={c} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="w-36 font-bold text-ink">{c}</span>
              <Input type="time" value={d.from} onChange={(e) => setHoursDraft({ ...hoursDraft, [c]: { ...d, from: e.target.value } })} className="w-32" />
              <span className="text-ink3">–</span>
              <Input type="time" value={d.to} onChange={(e) => setHoursDraft({ ...hoursDraft, [c]: { ...d, to: e.target.value } })} className="w-32" />
              <button className="btn-soft px-3 py-1.5" onClick={() => saveHours(c)}>{tt('Save')}</button>
              {saved && <span className="text-[10px] font-bold text-ok">{tf('{from} – {to}', { from: saved.from, to: saved.to })}</span>}
            </div>
          );
        })}
      </Card>

      <Modal open={qrOpen} onClose={() => setQrOpen(false)} title={tt('Table QR codes — print karke table par lagayein')} wide
        footer={<button className="btn-primary w-full" onClick={printQrs}>{tt('Sab QR print karo')}</button>}>
        <p className="mb-3 text-[11px] text-ink3">{tt('Customer QR scan karke menu se order karega — order seedha kitchen/counter live screen par aayega. Menu badle to "QR menu publish karo" dobara dabayein.')}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {tables.map((t) => (
            <div key={t.id} className="rounded-2xl border border-line p-3 text-center">
              {qrImgs[t.id] ? <img src={qrImgs[t.id]} alt={`QR ${t.name}`} className="mx-auto h-36 w-36" /> : <div className="mx-auto grid h-36 w-36 place-items-center text-ink3">…</div>}
              <p className="mt-1 text-xs font-bold text-ink">{t.name}</p>
              <p className="text-[10px] text-ink3">{tt('Scan karke order karein')}</p>
            </div>
          ))}
        </div>
      </Modal>

      <Modal open={open} onClose={() => setOpen(false)} title={tt('Add table')} footer={<button className="btn-primary w-full" onClick={add}>{tt('Add')}</button>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tt('Name')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="T9" autoFocus /></Field>
          <Field label={tt('Area')}><Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} /></Field>
          <Field label={tt('Seats')}><Input inputMode="numeric" value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}

function OrderProgressRow({ stage }: { stage: any }) {
  const tt = useT();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-bold text-ink3">{tt('Order progress')}:</span>
      {ORDER_STAGE_KEYS.map((k, i) => (
        <span key={k} className={cx('rounded-full px-2 py-0.5 text-[10px] font-extrabold', i < stage ? 'bg-ok/15 text-ok' : i === stage ? 'bg-brand/15 text-brand' : 'bg-surface2 text-ink3')}>
          {tt(k)}
        </span>
      ))}
    </div>
  );
}

function WaitRow({ w, tables, onAllot, onDrop, tt }: { w: WaitlistEntry; tables: Table[]; onAllot: (w: WaitlistEntry, id: string) => void; onDrop: () => void; tt: any }) {
  const [tableId, setTableId] = useState('');
  const waited = Math.max(0, Math.floor((Date.now() - w.createdAt) / 60000));
  const free = tables.filter((t) => t.status === 'free');
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
      <span className="font-bold text-ink">{w.customerName}</span>
      <span className="text-ink3">{tf('{n} people', { n: w.people ?? 2 })} · {tf('waiting {mins} min', { mins: waited })} · {tf('est. {mins} min', { mins: w.estWaitMin ?? 15 })}</span>
      <span className="ml-auto flex items-center gap-1.5">
        <Select value={tableId} onChange={(e) => setTableId(e.target.value)} className="w-auto py-1 text-[11px]">
          <option value="">{tt('Free table…')}</option>
          {free.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <button className="btn-primary px-2.5 py-1 text-[11px]" disabled={!tableId} onClick={() => onAllot(w, tableId)}>{tt('Allot')}</button>
        <button className="btn-ghost px-2 py-1 text-[11px]" onClick={onDrop}>{tt('Remove')}</button>
      </span>
    </div>
  );
}
