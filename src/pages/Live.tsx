import { useEffect, useMemo, useState } from 'react';

import { LiveIcon } from '@/components/icons';
import { Link, useSearchParams } from 'react-router-dom';
import OrderProgress from '@/components/pos/OrderProgress';
import LiveOrderCard from '@/components/pos/LiveOrderCard';
import { liveOrderStage, COURSES } from '@/lib/rms';
import { Lock, Maximize2, RefreshCw, CheckCheck, ChevronRight, Clock3, Send } from 'lucide-react';
import { useCloud } from '@/store/cloud';
import { useLive, openOrders } from '@/store/live';
import { useSettings, useShop } from '@/store/settings';
import { isCloudConnected, cloudLockReason } from '@/lib/cloud/status';
import { getLiveConfig } from '@/lib/live/configs';
import { advanceLine, advanceStationLines, advanceStationCheckpoint, setOrderStatus, stationPhase, visibleToKitchen } from '@/lib/live/stations';
import { pushLiveOrderUpdate } from '@/lib/live/engine';
import { useAppointments, useServiceJobs, useStaff } from '@/hooks/useData';
import { db } from '@/db/db';
import { jobStageLabel } from '@/lib/jobs';
import { cx, money } from '@/lib/format';
import { Badge, Empty, Select, Field } from '@/components/ui';
import type { LiveOrder } from '@/db/types';
import { useT, tf } from '@/lib/i18n';

/* ------------------------------------------------------------ gate + shell */
export function useLiveGate() {
  const provider = useCloud((c) => c.cfg.provider);
  const enabled = useCloud((c) => c.enabled);
  const connected = useCloud((c) => c.connected);
  const s = { provider, enabled, connected };
  return { connected: isCloudConnected(s), reason: cloudLockReason(s) };
}

export function LockedState({ title }: { title: string }) {
  const tt = useT();
  const { reason } = useLiveGate();
  return (
    <div className="grid min-h-[60vh] place-items-center p-4">
      <div className="max-w-md rounded-3xl border border-line bg-surface p-6 text-center">
        <Lock size={40} className="mx-auto text-warn" />
        <p className="mt-3 text-xl font-extrabold text-ink">{title}</p>
        <p className="mt-2 text-sm leading-relaxed text-ink2">
          {tt('Ye live screen')} <b className="text-ink">{tt('Database judne par')}</b> {tt('khulti hai — billing counter par kata order yahan apne aap, usi pal dikhta hai.')}
        </p>
        <p className="mt-2 text-xs text-ink3">{reason}</p>
        <Link to="/cloud" className="btn-primary mt-4 inline-flex">{tt('Database jodo — Setup Wizard')}</Link>
        <p className="mt-3 text-[11px] text-ink3">{tt('Bina database ke aapka aam POS, Orders aur Customer Screen pehle ki tarah chalte rahenge.')}</p>
      </div>
    </div>
  );
}

function useTick(sec = 15) {
  const [, setT] = useState(0);
  useEffect(() => { const iv = setInterval(() => setT((x) => x + 1), sec * 1000); return () => clearInterval(iv); }, [sec]);
}

function FeedBadge() {
  const tt = useT();
  const mode = useLive((s) => s.feedMode);
  const err = useLive((s) => s.feedError);
  if (err) return <Badge tone="bad"><RefreshCw size={10} /> {tt('Feed error — dobara koshish ho rahi hai')}</Badge>;
  return mode === 'realtime'
    ? <Badge tone="ok"><span className="live-dot" /> {tt('LIVE · realtime')}</Badge>
    : <Badge tone="brand"><span className="live-dot" /> {tt('LIVE · har 3 sec refresh')}</Badge>;
}

function FullBtn() {
  const tt = useT();
  return (
    <button className="btn-soft" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>
      <Maximize2 size={15} /> {tt('Fullscreen')}
    </button>
  );
}

const ageMin = (ts: number) => Math.max(0, Math.floor((Date.now() - ts) / 60000));
const ageTone = (m: number) => (m >= 20 ? 'text-bad' : m >= 10 ? 'text-warn' : 'text-ink3');
const STATUS_LABEL: Record<string, string> = {
  new: 'Naya order', preparing: 'Ban raha hai', ready: 'Taiyaar hai', packed: 'Pack ho gaya', served: 'Serve ho gaya',
};

/* ------------------------------------------------------- station (kitchen) */
function StationScreen({ mode, fixedStation }: { mode: 'kitchen' | 'counter'; fixedStation?: string }) {
  const tt = useT();
  const gate = useLiveGate();
  const { system } = useShop();
  const cfg = getLiveConfig(system.id);
  const orders = useLive((s) => s.orders);
  const myStation = useLive((s) => s.myStation);
  const setLive = useLive((s) => s.set);
  const [stationState, setStation] = useState(myStation || cfg.defaultStation);
  // Har station ki APNI screen: URL me ?station=Tandoor ho to screen usi
  // station par lock — sirf usi station ke items, koi badlav nahi.
  const station = fixedStation && cfg.stations.includes(fixedStation) ? fixedStation : stationState;
  const [kiosk, setKiosk] = useState(false);
  useTick(15);

  const toggleKiosk = () => {
    const next = !kiosk;
    setKiosk(next);
    if (next) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  };

  const queue = useMemo(
    () => openOrders(orders).filter((o) =>
      // Guest (QR) order kitchen me TABHI aye jab counter ne use
      // chef ko bheja ho (kotAt) — usse pehle wo sirf counter ke
      // board/Orders par rehta hai (order pattern, Dec 2026).
      (mode === 'counter' || visibleToKitchen(o)) &&
      o.lines.some((l) => l.station === station && l.status !== 'served' && (mode === 'counter' || l.status !== 'packed'))),
    [orders, station, mode],
  );

  if (!gate.connected) return <LockedState title={mode === 'kitchen' ? cfg.kitchenTitle : cfg.counterTitle} />;

  const bumpLine = (o: LiveOrder, idx: number) => pushLiveOrderUpdate(advanceLine(o, idx));
  const bumpAll = (o: LiveOrder) => pushLiveOrderUpdate(advanceStationLines(o, station));

  return (
    <div className={cx('space-y-3', kiosk && 'fixed inset-0 z-[80] overflow-y-auto p-4')} style={kiosk ? { background: 'rgb(var(--bg))' } : undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <p className={cx('font-extrabold text-ink', kiosk ? 'text-3xl' : 'text-lg')}>
          {fixedStation ? station : mode === 'kitchen' ? cfg.kitchenTitle : cfg.counterTitle}
        </p>
        <FeedBadge />
        <span className="flex-1" />
        {!fixedStation && (
          <div className="w-52">
            <Select value={station} onChange={(e) => { setStation(e.target.value); setLive({ myStation: e.target.value }); }}>
              {cfg.stations.map((st) => <option key={st} value={st}>{st}</option>)}
            </Select>
          </div>
        )}
        <button className={cx('btn-soft', kiosk && 'btn-primary')} onClick={toggleKiosk}>
          <Maximize2 size={15} /> {kiosk ? tt('Kiosk mode ON') : tt('Kiosk mode')}
        </button>
        {!kiosk && <FullBtn />}
      </div>

      {/* Har station ki alag full-screen screen ke link — tandoor, juice
          counter, dessert… har screen sirf apne station ke items dikhati hai. */}
      {mode === 'kitchen' && !fixedStation && cfg.stations.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-ink3">{tt('Station screens:')}</span>
          {cfg.stations.map((st) => (
            <Link key={st} to={`/live/kitchen?station=${encodeURIComponent(st)}`} className="chip text-[11px]">{st}</Link>
          ))}
        </div>
      )}
      {fixedStation && (
        <div className="flex items-center gap-2">
          <Link to="/live/kitchen" className="chip text-[11px]">{tt('← All stations')}</Link>
          <span className="text-[11px] text-ink3">{tt('This screen shows only this station. Keep it open on the station tablet/TV.')}</span>
        </div>
      )}

      {queue.length === 0 ? (
        <Empty title={tf('{station} par koi pending order nahi', { station })} sub={tt('Billing par naya order bante hi yahan apne aap aa jayega.')} icon={<CheckCheck size={22} />} />
      ) : (
        <div className={cx('grid gap-3', kiosk ? 'md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3')}>
          {queue.map((o) => {
            const mine = o.lines.map((l, i) => ({ l, i })).filter(({ l }) => l.station === station && l.status !== 'served' && (mode === 'counter' || l.status !== 'packed'));
            const m = ageMin(o.ts);
            const phase = mode === 'kitchen' ? stationPhase(o.lines, station) : 'done';
            return (
              <div key={o.id} className="rounded-2xl border border-line bg-surface p-3">
                <div className="flex items-center gap-2">
                  <p className={cx('font-mono font-extrabold text-brand', kiosk ? 'text-4xl' : 'text-xl')}>{o.orderNo}</p>
                  {o.tableLabel && <Badge tone="muted">{tf('Table {x}', { x: o.tableLabel })}</Badge>}
                  {m >= 15 && <Badge tone="bad">{tt('Der ho rahi hai')}</Badge>}
                  <span className={cx('ml-auto flex items-center gap-1 font-mono', ageTone(m), kiosk ? 'text-base' : 'text-xs')}><Clock3 size={12} /> {tf('{m} min', { m })}</span>
                </div>
                {o.customerName && <p className="truncate text-xs text-ink3">{o.customerName}</p>}
                <div className="mt-2"><OrderProgress stage={liveOrderStage(o)} compact={!kiosk} /></div>
                <div className="mt-2 space-y-1.5">
                  {mine.map(({ l, i }) => (
                    <div key={i} className="flex items-center gap-2 rounded-xl border border-line px-2.5 py-2">
                      <div className="min-w-0 flex-1">
                        <p className={cx('truncate font-bold text-ink', kiosk ? 'text-xl' : 'text-sm')}>{l.qty} × {l.name}</p>
                        {l.addons && l.addons.length > 0 && <p className="truncate text-[11px] text-brand">+ {l.addons.join(', ')}</p>}
                        {l.note && <p className="truncate text-[11px] text-warn">{l.note}</p>}
                        <p className="text-[10px] text-ink3">{tt(STATUS_LABEL[l.status])}{l.course ? ` · ${tt(COURSES.find((c) => c.id === l.course)?.label ?? l.course)}` : ''}</p>
                      </div>
                      <button className={cx('btn-primary', kiosk ? 'px-5 py-3 text-base' : 'px-3 py-1.5 text-xs')} onClick={() => bumpLine(o, i)}>
                        {l.status === 'new' ? tt('Shuru karo') : l.status === 'preparing' ? tt('Taiyaar ✓') : l.status === 'ready' ? tt('Pack ✓') : tt('Serve ✓')}
                      </button>
                    </div>
                  ))}
                </div>
                {mode === 'kitchen' && phase !== 'done' && (
                  <button className={cx('btn-primary mt-2.5 w-full', kiosk ? 'py-4 text-xl' : 'py-3 text-sm')} onClick={() => pushLiveOrderUpdate(advanceStationCheckpoint(o, station))}>
                    <Send size={kiosk ? 20 : 15} /> {phase === 'start' ? tt('Banana shuru karo') : tt('Taiyaar hai ✓')}
                  </button>
                )}
                {mine.length > 1 && (
                  <button className="btn-soft mt-2 w-full" onClick={() => bumpAll(o)}>
                    <CheckCheck size={14} /> {tt('Is station ka sab ek saath aage badhao')}
                  </button>
                )}
                {mode === 'counter' && o.status === 'packed' && (
                  <button className="btn-primary mt-2 w-full" onClick={() => pushLiveOrderUpdate(setOrderStatus(o, 'delivered'))}>
                    {tt('Customer ko de diya ✓')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function KitchenScreen() {
  const [params] = useSearchParams();
  return <StationScreen mode="kitchen" fixedStation={params.get('station') || undefined} />;
}
export const CounterScreen = () => <StationScreen mode="counter" />;

/* --------------------------------------------------------------- TV board */
export function BoardScreen() {
  const tt = useT();
  const gate = useLiveGate();
  const { system } = useShop();
  const cfg = getLiveConfig(system.id);
  const s = useSettings();
  const orders = useLive((st) => st.orders);
  useTick(20);

  const open = useMemo(() => {
    // Naya (abhi mila) order bhi board par dikhe — pehle wo tab tak
    // chhupa rehta tha jab tak kitchen use shuru na kar de, isliye
    // owner ko board par "0" dikhta tha jabki order DB me tha
    // (Dec 2026 asal fail). Ab 'Naya order' apna column rakhta hai.
    const list = openOrders(orders);
    if (cfg.sortBySlot) {
      return [...list].sort((a, b) =>
        String(a.meta?.orderFor || '').localeCompare(String(b.meta?.orderFor || '')) ||
        String(a.meta?.slot || '').localeCompare(String(b.meta?.slot || '')) || a.ts - b.ts);
    }
    return list;
  }, [orders, cfg]);

  if (!gate.connected) return <LockedState title={cfg.boardTitle} />;

  const idOf = (o: LiveOrder) =>
    cfg.kind === 'garage' ? (o.lines[0]?.name || o.orderNo) : o.orderNo;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <p className="text-lg font-extrabold text-ink">{s.shopName || 'SwiftPOS'} · {cfg.boardTitle}</p>
        <FeedBadge />
        <span className="flex-1" />
        <FullBtn />
      </div>
      <div className={cx('grid gap-3', cfg.boardColumns.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        {cfg.boardColumns.map((col) => {
          const rows = open.filter((o) => o.status === col.status);
          return (
            <div key={col.status} className="min-h-[46vh] rounded-3xl border border-line bg-surface p-4">
              <p className="text-center text-sm font-extrabold uppercase tracking-widest text-ink3"><span className="inline-flex items-center gap-1.5"><LiveIcon icon={col.icon} size={14} /> {col.label}</span></p>
              <div className="mt-3 space-y-2 overflow-hidden">
                {rows.length === 0 && <p className="py-8 text-center text-ink3">—</p>}
                {rows.slice(0, 12).map((o) => (
                  cfg.kind === 'garage' || cfg.kind === 'repair' ? (
                    <div key={o.id} className={cx('rounded-2xl border p-3 text-center',
                      col.status === 'ready' ? 'border-ok/50 bg-ok/10' : 'border-line bg-surface')}>
                      <p className="truncate font-mono text-4xl font-black tracking-tight text-ink">{idOf(o)}</p>
                      {o.tableLabel && <p className="text-xs text-ink3">{tf('Table {x}', { x: o.tableLabel })}</p>}
                      {cfg.sortBySlot && o.meta?.slot && <p className="text-xs text-brand">{o.meta.orderFor || ''} · {o.meta.slot}</p>}
                      {col.status === 'preparing' && <p className="font-mono text-[11px] text-ink3">{tf('{m} min', { m: ageMin(o.ts) })}</p>}
                    </div>
                  ) : (
                    /* Poora card — sirf number nahi: items, customer,
                     * payment badge, patti aur counter ke actions bhi
                     * yahi se (order pattern, Dec 2026). */
                    <LiveOrderCard key={o.id} o={o} now={Date.now()} actions />
                  )
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-center text-[11px] text-ink3">{tf('Apna number "{label}" me aate hi counter se order le lijiye ', { label: cfg.boardColumns.find((c) => c.status === 'ready')?.label ?? cfg.boardColumns[1]?.label })}</p>
    </div>
  );
}

/* ------------------------------------------------------------ token board */
export function QueueBoard() {
  const tt = useT();
  const gate = useLiveGate();
  const { system } = useShop();
  const cfg = getLiveConfig(system.id);
  const orders = useLive((st) => st.orders);
  useTick(20);
  if (!gate.connected) return <LockedState title={cfg.queueTitle || 'Token Board'} />;
  const ready = openOrders(orders).filter((o) => o.status === 'ready' || o.status === 'packed');
  const making = openOrders(orders).filter((o) => o.status === 'preparing' || o.status === 'new');
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <p className="text-lg font-extrabold text-ink">{cfg.queueTitle || cfg.boardTitle}</p>
        <FeedBadge /><span className="flex-1" /><FullBtn />
      </div>
      <div className="rounded-3xl border border-ok/40 bg-surface p-5">
        <p className="text-center text-sm font-extrabold uppercase tracking-widest text-ok">{tt(' Taiyaar hai — counter par aaiye')}</p>
        {ready.length === 0
          ? <p className="py-10 text-center text-2xl text-ink3">{tt('Abhi koi number taiyaar nahi')}</p>
          : (
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              {ready.map((o) => (
                <span key={o.id} className="rounded-2xl bg-ok/15 px-6 py-4 font-mono text-5xl font-black text-ok">{o.orderNo}</span>
              ))}
            </div>
          )}
      </div>
      {making.length > 0 && (
        <div className="rounded-3xl border border-line bg-surface p-4">
          <p className="text-center text-xs font-bold uppercase tracking-widest text-ink3">{tt('Ban raha hai')}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {making.map((o) => <span key={o.id} className="rounded-xl bg-surface2 px-4 py-2 font-mono text-2xl font-bold text-ink2">{o.orderNo}</span>)}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ worker screen */
const APPT_FLOW = ['booked', 'confirmed', 'arrived', 'done'] as const;
const JOB_NEXT: Record<string, string> = { received: 'repairing', diagnosing: 'repairing', 'awaiting-parts': 'repairing', repairing: 'ready', ready: 'delivered' };

export function WorkerScreen() {
  const tt = useT();
  const gate = useLiveGate();
  const { system } = useShop();
  const cfg = getLiveConfig(system.id);
  const s = useSettings();
  const staff = useStaff() || [];
  const appts = useAppointments() || [];
  const jobs = useServiceJobs() || [];
  const orders = useLive((st) => st.orders);
  const [who, setWho] = useState<string>('all');
  useTick(30);

  if (!gate.connected) return <LockedState title={cfg.workerTitle || 'Worker Screen'} />;

  const today = new Date().toISOString().slice(0, 10);
  const isServiceTrade = cfg.kind === 'garage' || cfg.kind === 'repair';

  const myAppts = appts.filter((a) =>
    new Date(a.ts).toISOString().slice(0, 10) === today &&
    a.status !== 'done' && a.status !== 'cancelled' && a.status !== 'no-show' &&
    (who === 'all' || a.staffId === who || a.staffName === who));
  const myJobs = jobs.filter((j) =>
    j.status !== 'delivered' && j.status !== 'returned' &&
    (who === 'all' || j.technician === who));
  const myLines = openOrders(orders).flatMap((o) =>
    o.lines.map((l, i) => ({ o, l, i })).filter(({ l }) => l.workerName && (who === 'all' || l.workerName === who)));

  const advanceAppt = async (a: any) => {
    const i = APPT_FLOW.indexOf(a.status);
    if (i >= 0 && i < APPT_FLOW.length - 1) await db.appointments.update(a.id, { status: APPT_FLOW[i + 1] });
  };
  const advanceJob = async (j: any) => {
    const nxt = JOB_NEXT[j.status];
    if (!nxt) return;
    await db.serviceJobs.update(j.id, { status: nxt, ...(nxt === 'delivered' ? { deliveredAt: Date.now() } : {}) } as any);
  };

  const workerNames = isServiceTrade
    ? [...new Set(jobs.map((j) => j.technician).filter(Boolean))] as string[]
    : staff.filter((w: any) => w.active).map((w: any) => w.name);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-lg font-extrabold text-ink">{cfg.workerTitle || 'Worker Screen'}</p>
        <FeedBadge />
        <span className="flex-1" />
        <div className="w-56">
          <Field label={tt('Worker')}>
            <Select value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="all">{tt('Sab workers')}</option>
              {workerNames.map((n) => <option key={n} value={n}>{n}</option>)}
              {!isServiceTrade && staff.filter((w: any) => w.active).map((w: any) => (
                <option key={w.id} value={w.id}>{w.name} {tt('(staff)')}</option>
              ))}
            </Select>
          </Field>
        </div>
        <FullBtn />
      </div>

      {isServiceTrade ? (
        myJobs.length === 0 ? <Empty title={tt('Koi open job nahi')} sub={tt('Naya job card bante hi yahan dikhega (sync se).')} /> : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {myJobs.map((j: any) => (
              <div key={j.id} className="rounded-2xl border border-line bg-surface p-3">
                <div className="flex items-center gap-2">
                  <p className="font-mono text-lg font-extrabold text-brand">{j.jobNo}</p>
                  <Badge tone="brand">{jobStageLabel(j.status)}</Badge>
                  <span className="ml-auto text-xs text-ink3">{j.technician || '—'}</span>
                </div>
                <p className="mt-1 truncate text-sm font-bold text-ink">{j.item}</p>
                <p className="truncate text-xs text-ink3">{j.customerName} · {j.issue}</p>
                {JOB_NEXT[j.status] && (
                  <button className="btn-primary mt-2 w-full" onClick={() => advanceJob(j)}>
                    {j.status === 'ready' ? tt('Customer ko de diya ✓') : tf('Aage: {x}', { x: jobStageLabel(JOB_NEXT[j.status] as any) })} <ChevronRight size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      ) : (
        <>
          {myAppts.length === 0 && myLines.length === 0 && (
            <Empty title={tt('Aaj koi kaam pending nahi')} sub={tt('Appointments aur live service orders yahan dikhenge.')} />
          )}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {myAppts.map((a: any) => (
              <div key={a.id} className="rounded-2xl border border-line bg-surface p-3">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-extrabold text-ink">{a.customerName}</p>
                  <Badge tone="brand">{a.status}</Badge>
                  <span className="ml-auto font-mono text-xs text-ink3">{new Date(a.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <p className="mt-1 text-xs text-ink2">{a.service} · {tf('{m} min', { m: a.durationMin })} · {money(a.price, s.currency)}</p>
                <p className="text-[11px] text-ink3">{tf('Worker: {x}', { x: a.staffName || '—' })}</p>
                <button className="btn-primary mt-2 w-full" onClick={() => advanceAppt(a)}>
                  {a.status === 'arrived' ? tt('Service ho gayi ✓ Done') : tf('Aage: {x}', { x: APPT_FLOW[APPT_FLOW.indexOf(a.status) + 1] || '' })} <ChevronRight size={14} />
                </button>
              </div>
            ))}
            {myLines.map(({ o, l, i }) => (
              <div key={o.id + i} className="rounded-2xl border border-brand/30 bg-surface p-3">
                <div className="flex items-center gap-2">
                  <p className="font-mono text-sm font-extrabold text-brand">{o.orderNo}</p>
                  <Badge tone="muted">{tt(STATUS_LABEL[l.status])}</Badge>
                  <span className="ml-auto text-xs text-ink3">{l.workerName}</span>
                </div>
                <p className="mt-1 text-sm font-bold text-ink">{l.name}</p>
                {!['packed', 'served'].includes(l.status) && (
                  <button className="btn-soft mt-2 w-full" onClick={() => pushLiveOrderUpdate(advanceLine(o, i))}>
                    {tt('Aage badhao')} <ChevronRight size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
