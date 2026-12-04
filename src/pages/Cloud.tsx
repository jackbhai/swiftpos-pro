import { useEffect, useMemo, useState } from 'react';

import { BrandLogo } from '@/components/icons';
import {
  Cloud as CloudIcon, RefreshCw, Upload, Download, Wifi, WifiOff, Smartphone,
  Stethoscope, CheckCircle2, AlertTriangle, Copy, Trash2, Plug, Activity as ActIcon,
} from 'lucide-react';
import { useCloud } from '@/store/cloud';
import { PROVIDER_INFO, FIREBASE_RULES, getAdapter, validateConfig, supabaseSqlWithToken, generateShopToken, type ProviderId } from '@/lib/cloud/providers';
import { guideFor, guideText } from '@/lib/cloud/guide';
import GuideLangToggle from '@/components/GuideLangToggle';
import { useGuideLang } from '@/lib/guideLang';
import { isCloudConnected } from '@/lib/cloud/status';
import { useLive, ROLE_LABELS, type DeviceRole } from '@/store/live';
import { getLiveConfig } from '@/lib/live/configs';
import { useShop, useSettings } from '@/store/settings';
import { pairLink, fetchScreens, removeScreen, updateScreenRole, SCREEN_ROLES, type ScreenRegistryRow, type ScreenRole } from '@/lib/pairing';
import { qrDataUrl } from '@/lib/upi';
import { waLink } from '@/lib/receipt';
import { useProducts } from '@/hooks/useData';
import { Link } from 'react-router-dom';
import { syncNow, startAutoSync, stopAutoSync, tableStats, fullPush, fullPull, resetSyncState, heartbeat, SYNC_TABLES } from '@/lib/cloud/engine';
import { repairLocalDb, logSync, diagnose } from '@/lib/cloud/doctor';
import { useSyncLog, useDevices, useSyncState } from '@/hooks/useData';
import { db } from '@/db/db';
import { num, ago, dt, pct, cx } from '@/lib/format';
import { copyWithToast } from '@/lib/clipboard';
import { Card, Stat, Empty, Badge, Input, Select, Field, Tabs, Toggle, SectionTitle, Spinner } from '@/components/ui';
import { toast } from '@/store/ui';
import { useT, tf } from '@/lib/i18n';

/** Supabase sync atka ho to ilaaj wala card: server ke asal jawab ka
 * saade shabdon me anuvaad + poora Repair SQL Copy button ke saath.
 * Sabse aam wajah RLS hai — padhna chalta hai (Test "Connected") par
 * policy na hone se likhna mana hota hai aur sync 0% par rukta hai. */
function SbRepairCard({ reason }: { reason?: string }) {
  const tt = useT();
  const shopToken = useCloud((x) => x.cfg.shopToken);
  const screenToken = useCloud((x) => x.cfg.screenToken);
  const sql = supabaseSqlWithToken(shopToken, screenToken);
  const isRls = /row-level security|42501/i.test(reason || '');
  const d = diagnose('', reason || '');
  return (
    <Card className="border-warn/50">
      <SectionTitle title={tt('Sync kyun ruk raha hai?')} sub={tt('Server ka asal jawab, saade shabdon me')} />
      <p className="text-sm font-bold text-ink">{isRls ? tt('Cloud par likhne ki ijazat band hai (RLS policy)') : d.title}</p>
      <p className="mt-1 text-xs leading-relaxed text-ink2">
        {isRls
          ? tt('Padhna chal raha hai, isiliye Test Connected dikhata hai — par table par RLS policy na hone se har likhai (INSERT) mana ho rahi hai aur sync 0% par atka hai. Ilaaj ek baar ka hai: neeche diya Repair SQL Supabase ke SQL Editor me chalaiye — table bani hui hai, ye sirf ijazat wala hissa jodega, data nahi mitega. SQL chalte hi Sync now dabaiye, saara pending data chala jayega.')
          : d.hindi}
      </p>
      {reason && <p className="mt-2 break-words rounded-lg bg-scrim/30 p-2 font-mono text-[10px] leading-relaxed text-ink3">{tt('Server ka asal jawab:')} {reason.slice(0, 300)}</p>}
      <p className="mb-1 mt-3 text-[11px] uppercase tracking-widest text-ink3">{tt('Ek baar ye SQL Supabase → SQL editor me chalaiye')}</p>
      <pre className="max-h-48 overflow-auto rounded-xl border border-line bg-black p-3 text-[10px] leading-relaxed text-ink2">{sql}</pre>
      <button className="btn-soft mt-2" onClick={() => { void copyWithToast(sql, tt('SQL copied')); }}><Copy size={14} /> {tt('Copy SQL')}</button>
    </Card>
  );
}

/** Cloud database: connect Firebase / Supabase / your own API, sync live, run many devices. */
export default function CloudPage() {
  const tt = useT();
  const c = useCloud();
  const [lang] = useGuideLang();
  const logs = useSyncLog() || [];
  const devices = useDevices() || [];
  const states = useSyncState() || [];
  const [tab, setTab] = useState<'connect' | 'live' | 'screens' | 'devices' | 'doctor'>('connect');
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState('');
  const [stats, setStats] = useState<any[]>([]);

  useEffect(() => { tableStats().then(setStats); }, [c.lastSync, c.running]);
  useEffect(() => { heartbeat(); }, []);
  useEffect(() => { if (c.enabled && c.autoSync) startAutoSync(); else stopAutoSync(); return () => stopAutoSync(); }, [c.enabled, c.autoSync, c.intervalSec]);

  const totals = useMemo(() => stats.reduce((a, x) => ({
    total: a.total + x.total, synced: a.synced + x.synced, pending: a.pending + x.pending, failed: a.failed + x.failed,
  }), { total: 0, synced: 0, pending: 0, failed: 0 }), [stats]);
  const donePct = totals.total ? (totals.synced / totals.total) * 100 : 0;

  const info = PROVIDER_INFO.find((p) => p.id === c.cfg.provider);
  const fixes = logs.filter((l: any) => l.level === 'fix').length;
  const errors = logs.filter((l: any) => l.level === 'error').length;
  // Sync atka ho to sabse taza asal server-jawab — repair card usi ko
  // saade shabdon me samjhata hai (Live + Doctor dono tabs me).
  const lastErr = (states.find((s: any) => s.lastError)?.lastError as string) || '';

  const test = async () => {
    const ad = getAdapter(c.cfg.provider);
    if (!ad) return toast(tt('Pehle provider chuniye'), 'err');
    setTesting(true); setTestMsg('');
    const r = await ad.test(c.cfg);
    setTestMsg(r.message);
    c.set({ connected: r.ok });
    await logSync(r.ok ? 'info' : 'error', `Connection test: ${r.message}`, { code: r.code });
    toast(r.ok ? tt('Connected ') : r.message, r.ok ? 'ok' : 'err');
    setTesting(false);
  };

  const run = async () => {
    if (!c.enabled) return toast(tt('Sync abhi off hai — pehle enable kijiye'), 'err');
    const r = await syncNow();
    setStats(await tableStats());
    toast(tf('Sync done · {up} up · {down} down{err}', { up: r.pushed, down: r.pulled, err: r.errors ? tf(' · {n} errors auto-handled', { n: r.errors }) : '' }));
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Cloud status')} value={c.connected ? tt('Connected') : c.cfg.provider === 'none' ? tt('Not set') : tt('Offline')}
          tone={c.connected ? 'ok' : 'bad'} icon={c.connected ? <Wifi size={16} /> : <WifiOff size={16} />} sub={info?.label || '—'} />
        <Stat label={tt('Records synced')} value={`${num(totals.synced)} / ${num(totals.total)}`} tone="brand" sub={pct(donePct)} icon={<CloudIcon size={16} />} />
        <Stat label={tt('Pending upload')} value={num(totals.pending)} tone={totals.pending ? 'warn' : 'ok'} icon={<Upload size={16} />} />
        <Stat label={tt('Devices')} value={num(devices.length)} tone="ok" icon={<Smartphone size={16} />} sub={tf('{n} auto-fixes', { n: fixes })} />
      </div>

      <Card>
        <SectionTitle title={tt('Cloud database & multi-device sync')}
          sub={tt('Firebase, Supabase ya apna API jodiye — data cloud par jaega aur saare devices ek saath chalenge')}
          right={<div className="flex flex-wrap gap-2">
            <button className="btn-soft" onClick={test} disabled={testing}>{testing ? <Spinner /> : <Plug size={15} />} {tt('Test')}</button>
            <button className="btn-soft" onClick={run} disabled={c.running}><RefreshCw size={15} className={cx(c.running && 'animate-spin')} /> {tt('Sync now')}</button>
            <Toggle checked={c.enabled} onChange={(v) => { c.set({ enabled: v }); toast(v ? tt('Cloud sync ON') : tt('Cloud sync OFF')); }} label={tt('Sync on')} />
          </div>} />
        {c.running && (
          <div className="rounded-xl border border-brand/30 bg-brand/10 p-3 text-xs text-brand">
            <b>{tt('Syncing…')}</b> {c.phase}
          </div>
        )}
        <Tabs active={tab} onChange={(t) => setTab(t as any)} tabs={[
          { id: 'connect', label: tt('Connection') },
          { id: 'live', label: tt('Live sync'), count: totals.pending },
          { id: 'screens', label: tt('Live Screens') },
          { id: 'devices', label: tt('Devices'), count: devices.length },
          { id: 'doctor', label: tt('Error doctor'), count: errors },
        ]} />
      </Card>

      {tab === 'connect' && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {PROVIDER_INFO.map((p) => (
              <button key={p.id} onClick={() => c.setCfg({ provider: p.id as ProviderId })}
                className={cx('card p-3 text-left transition', c.cfg.provider === p.id ? 'border-brand ring-1 ring-brand' : 'hover:border-brand/40')}>
                <p className="flex items-center gap-2"><BrandLogo brand={p.brand} size={26} /> <span className="text-sm font-bold text-ink">{p.label}</span></p>
                <p className="mt-1 text-[11px] text-ink3">{p.blurb}</p>
              </button>
            ))}
          </div>

          {info && (
            <Card>
              <SectionTitle title={tf('{label} setup', { label: info.label })} sub={tt('Ye details sirf aapke device par save hoti hain')} />
              <div className="grid gap-3 sm:grid-cols-2">
                {info.fields.map((f) => (
                  <Field key={String(f.key)} label={f.label} hint={f.hint}>
                    <Input type={f.secret ? 'password' : 'text'} value={(c.cfg as any)[f.key] || ''}
                      onChange={(e) => c.setCfg({ [f.key]: e.target.value } as any)} />
                  </Field>
                ))}
                <Field label={tt('Device name')} hint={tt('Is device ka naam — device list me dikhega')}>
                  <Input value={c.cfg.deviceName || ''} onChange={(e) => c.setCfg({ deviceName: e.target.value })} />
                </Field>
              </div>
              {testMsg && <p className={cx('mt-2 rounded-xl border p-2 text-xs', c.connected ? 'border-ok/30 bg-ok/10 text-ok' : 'border-bad/30 bg-bad/10 text-bad')}>{testMsg}</p>}

              {c.cfg.provider === 'supabase' && (
                <div className="mt-3 space-y-3">
                  <div className="rounded-xl border border-brand/30 bg-brand/5 p-3">
                    <p className="text-xs font-bold text-ink">{tt('Dukaan ka gupt shop-token (suraksha ke liye lazmi)')}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink2">
                      {tt('Ye token dukaan ke asal data (sales, customers, PIN) ko table-QR wali public key se alag band karta hai. Token ke bina QR scan karne wala bhi poora data padh sakta hai. Kadam: (1) Token banao, (2) neeche wala poora SQL Supabase → SQL Editor me chalao (token usi SQL me set ho jayega), (3) Test dabao. Token guest QR me KABHI nahi jata — sirf aapke devices aur pairing (dusri screen) ke link me jata hai.')}
                    </p>
                    {!c.cfg.shopToken && (
                      <p className="mt-2 rounded-lg border border-bad/40 bg-bad/10 p-2 text-[11px] font-bold text-bad">
                        {tt('Chetaavni: abhi token set nahi hai — jab tak token set nahi hota, dukaan ka data public key se khula hai.')}
                      </p>
                    )}
                    <div className="mt-2 flex gap-2">
                      <Input type="password" value={c.cfg.shopToken || ''} placeholder={tt('Shop token')}
                        onChange={(e) => c.setCfg({ shopToken: e.target.value.trim() })} />
                      <button className="btn-soft shrink-0" onClick={() => { c.setCfg({ shopToken: generateShopToken() }); toast(tt('Naya token ban gaya — ab neeche wala SQL chalaiye')); }}>
                        {tt('Token banao')}
                      </button>
                    </div>
                    <p className="mt-3 text-[11px] leading-relaxed text-ink2">
                      {tt('Screen token (doosra darja): kitchen/TV/counter screens bina PIN khulti hain, isliye un par full token nahi rakha jata. Screen token se sirf live orders chalte hain — sales, customers aur staff PIN wala data usse NAHI khulta. Pairing ke baad screen device par sirf yahi token rehta hai.')}
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Input type="password" value={c.cfg.screenToken || ''} placeholder={tt('Screen token')}
                        onChange={(e) => c.setCfg({ screenToken: e.target.value.trim() })} />
                      <button className="btn-soft shrink-0" onClick={() => { c.setCfg({ screenToken: generateShopToken() }); toast(tt('Naya screen token ban gaya — ab neeche wala SQL chalaiye')); }}>
                        {tt('Screen token banao')}
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] uppercase tracking-widest text-ink3">{tt('Ek baar ye SQL Supabase → SQL editor me chalaiye')}</p>
                    <pre className="max-h-48 overflow-auto rounded-xl border border-line bg-black p-3 text-[10px] leading-relaxed text-ink2">{supabaseSqlWithToken(c.cfg.shopToken, c.cfg.screenToken)}</pre>
                    <button className="btn-soft mt-2" onClick={() => { void copyWithToast(supabaseSqlWithToken(c.cfg.shopToken, c.cfg.screenToken), tt('SQL copied')); }}><Copy size={14} /> {tt('Copy SQL')}</button>
                  </div>
                </div>
              )}

              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label={tt('Auto sync')}><Toggle checked={c.autoSync} onChange={(v) => c.set({ autoSync: v })} label={tt('Background')} /></Field>
                <Field label={tt('Interval (seconds)')}><Input inputMode="numeric" value={c.intervalSec} onChange={(e) => c.set({ intervalSec: Math.max(15, +e.target.value || 60) })} /></Field>
                <Field label={tt('Batch size')}><Input inputMode="numeric" value={c.batchSize} onChange={(e) => c.set({ batchSize: Math.max(5, +e.target.value || 50) })} /></Field>
                <Field label={tt('Direction')}>
                  <Select value={c.direction} onChange={(e) => c.set({ direction: e.target.value as any })}>
                    <option value="both">{tt('Two-way')}</option><option value="push">{tt('Upload only')}</option><option value="pull">{tt('Download only')}</option>
                  </Select>
                </Field>
                <Field label={tt('Conflict rule')}>
                  <Select value={c.conflict} onChange={(e) => c.set({ conflict: e.target.value as any })}>
                    <option value="newest">{tt('Newest wins')}</option><option value="cloud">{tt('Cloud wins')}</option><option value="local">{tt('Local wins')}</option>
                  </Select>
                </Field>
                <Field label={tt('Auto error fix')}><Toggle checked={c.autoFix} onChange={(v) => c.set({ autoFix: v })} label={tt('Self-healing')} /></Field>
              </div>
            </Card>
          )}

          {info && (() => {
            const guide = guideFor(c.cfg.provider);
            const gt = guide ? guideText(guide, lang) : null;
            const v = validateConfig(c.cfg.provider, c.cfg);
            const gateOn = isCloudConnected({ provider: c.cfg.provider, enabled: c.enabled, connected: c.connected });
            return (
              <Card>
                <div className="mb-2 flex justify-end"><GuideLangToggle /></div>
                <SectionTitle title={tt(' Setup Wizard — step by step')}
                  sub={gt && guide ? `${gt.title} · ${guide.time} · ${guide.cost} · ${gt.realtime}` : tt('Pehle upar se provider chuniye')} />
                {!v.ok && (
                  <p className="mb-2 rounded-xl border border-warn/30 bg-warn/10 p-2 text-xs text-warn">
                    {tt('Abhi ye fields khali/galat hain:')} <b>{v.missing.join(', ')}</b> {tt('— pehle ye bharo, phir Test dabao.')}
                  </p>
                )}
                {gt && (
                  <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-ink2">
                    {gt.steps.map((st, i) => <li key={i}>{st}</li>)}
                  </ol>
                )}
                {gt && <p className="mt-2 text-xs text-ink3"> {gt.after}</p>}

                {c.cfg.provider === 'firebase' && (
                  <div className="mt-3">
                    <p className="mb-1 text-[11px] uppercase tracking-widest text-ink3">{tt('Firestore Rules — console → Firestore → Rules me paste karo')}</p>
                    <pre className="max-h-48 overflow-auto rounded-xl border border-line bg-black p-3 text-[10px] leading-relaxed text-ink2">{FIREBASE_RULES}</pre>
                    <button className="btn-soft mt-2" onClick={() => { void copyWithToast(FIREBASE_RULES, tt('Rules copied')); }}><Copy size={14} /> {tt('Copy rules')}</button>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button className="btn-soft" onClick={test} disabled={testing}>{testing ? <Spinner /> : <Plug size={15} />} {tt('Test Connection')}</button>
                  {c.connected && !c.enabled && (
                    <button className="btn-primary" onClick={async () => {
                      c.set({ enabled: true });
                      toast(tt('Sync ON — pehla sync shuru'));
                      await syncNow();
                      setStats(await tableStats());
                    }}>{tt('▶ Sync ON karo')}</button>
                  )}
                  {gateOn && <Badge tone="ok">{tt(' Database live hai — LIVE screens khul gayi hain (Live Screens tab dekho)')}</Badge>}
                </div>
              </Card>
            );
          })()}
        </>
      )}

      {tab === 'screens' && <LiveScreensTab />}

      {tab === 'live' && (
        <>
          <Card>
            <SectionTitle title={tt('Live sync view')} sub={tf('Kitna data cloud par chala gaya, kitna baaki hai · last sync {x}', { x: c.lastSync ? ago(c.lastSync) : tt('never') })}
              right={<div className="flex flex-wrap gap-2">
                <button className="btn-soft" onClick={async () => { toast(tt('Full upload shuru…')); await fullPush(); setStats(await tableStats()); }}><Upload size={15} /> {tt('Full upload')}</button>
                <button className="btn-soft" onClick={async () => { toast(tt('Full download shuru…')); await fullPull(); setStats(await tableStats()); }}><Download size={15} /> {tt('Full download')}</button>
                <button className="btn-ghost" onClick={async () => { await resetSyncState(); setStats(await tableStats()); toast(tt('Sync state reset')); }}><Trash2 size={15} /> {tt('Reset')}</button>
              </div>} />
            <div className="mb-1 flex justify-between text-xs text-ink3"><span>{tt('Overall')}</span><span className="font-mono text-ink">{num(totals.synced)} / {num(totals.total)} ({pct(donePct)})</span></div>
            <div className="h-3 overflow-hidden rounded-full bg-surface2">
              <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${donePct}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
              <Badge tone="ok">{tf('Synced {n}', { n: num(totals.synced) })}</Badge>
              <Badge tone="warn">{tf('Pending {n}', { n: num(totals.pending) })}</Badge>
              <Badge tone={totals.failed ? 'bad' : 'muted'}>{tf('Failed {n}', { n: num(totals.failed) })}</Badge>
              <Badge tone="brand">{tf('{n} tables', { n: SYNC_TABLES.length })}</Badge>
            </div>
          </Card>

          {c.cfg.provider === 'supabase' && totals.failed > 0 && <SbRepairCard reason={lastErr} />}

          <Card pad={false}>
            {stats.map((s) => {
              const p = s.total ? (s.synced / s.total) * 100 : 100;
              return (
                <div key={s.table} className="border-b border-line px-3 py-2 last:border-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-ink">{s.table}</span>
                    <span className="font-mono text-ink3">{num(s.synced)}/{num(s.total)}</span>
                    {s.pending > 0 && <Badge tone="warn">{tf('{n} pending', { n: num(s.pending) })}</Badge>}
                    {s.failed > 0 && <Badge tone="bad">{tf('{n} failed', { n: num(s.failed) })}</Badge>}
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface2">
                    <div className={cx('h-full rounded-full', p >= 100 ? 'bg-ok' : 'bg-brand')} style={{ width: `${p}%` }} />
                  </div>
                </div>
              );
            })}
          </Card>
        </>
      )}

      {tab === 'devices' && (
        <Card pad={false}>
          <div className="flex items-center justify-between border-b border-line p-3">
            <div>
              <p className="text-sm font-bold text-ink">{tt('Connected devices')}</p>
              <p className="text-[11px] text-ink3">{tt('Ek hi cloud se jitne chahe counter / mobile chalaiye')}</p>
            </div>
            <button className="btn-soft" onClick={async () => { await heartbeat(); toast(tt('Device registered')); }}><Smartphone size={15} /> {tt('Register this device')}</button>
          </div>
          {devices.length === 0 ? <Empty title={tt('Abhi koi device register nahi')} sub={tt('Cloud connect karte hi devices yahan dikhne lagenge.')} icon={<Smartphone size={22} />} /> : devices.map((d: any) => (
            <div key={d.id} className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-xs last:border-0">
              <span className={cx('h-2 w-2 rounded-full', Date.now() - d.lastSeen < 120000 ? 'bg-ok' : 'bg-ink3')} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-ink">{d.name} {d.current && <Badge tone="brand">{tt('this device')}</Badge>}</p>
                <p className="truncate text-[10px] text-ink3">{d.platform} · {d.id} · {tf('last seen {x}', { x: ago(d.lastSeen) })}</p>
              </div>
              <Badge tone="muted">↑{num(d.pushes || 0)}</Badge>
              <Badge tone="muted">↓{num(d.pulls || 0)}</Badge>
              {!d.current && <button className="btn-ghost px-2 py-1 text-[11px]" onClick={async () => { await db.devices.delete(d.id); toast(tt('Device removed')); }}>{tt('Remove')}</button>}
            </div>
          ))}
        </Card>
      )}

      {tab === 'doctor' && (
        <>
          {c.cfg.provider === 'supabase' && (totals.failed > 0 || lastErr) && <SbRepairCard reason={lastErr} />}
          <Card>
            <SectionTitle title={tt('Auto error doctor')} sub={tt('Har error khud pehchana jata hai aur mumkin ho to khud theek bhi ho jata hai')}
              right={<div className="flex gap-2">
                <button className="btn-soft" onClick={async () => { const f = await repairLocalDb(); toast(f.length ? tf('Fixed: {list}', { list: f.join(', ') }) : tt('Sab theek hai ')); }}><Stethoscope size={15} /> {tt('Repair local DB')}</button>
                <button className="btn-ghost" onClick={async () => { await db.syncLog.clear(); toast(tt('Log cleared')); }}><Trash2 size={15} /> {tt('Clear log')}</button>
              </div>} />
            <div className="flex flex-wrap gap-2 text-[11px]">
              <Badge tone="ok">{tf('{n} auto-fixes applied', { n: fixes })}</Badge>
              <Badge tone={errors ? 'bad' : 'muted'}>{tf('{n} unresolved errors', { n: errors })}</Badge>
              <Badge tone="muted">{tt('Retry: 3 attempts + backoff')}</Badge>
              <Badge tone="muted">{tf('Conflict: {x} wins', { x: c.conflict })}</Badge>
            </div>
            <div className="mt-3 grid gap-2 text-[11px] text-ink3 sm:grid-cols-2">
              {[
                ['Internet gaya', 'Queue me rakh kar wapas aate hi bhej deta hai'],
                ['Rate limit / 429', 'Batch aadha + cooldown'],
                ['Payload bada', 'Bade fields hata kar chhote batch'],
                ['Table missing', 'Auto-create try + SQL dikhata hai'],
                ['Conflict', 'Last-write-wins merge'],
                ['Corrupt local data', 'IndexedDB self-repair'],
              ].map(([a, b]) => (
                <div key={a} className="rounded-xl border border-line p-2"><b className="text-ink">{tt(a)}</b> → {tt(b)}</div>
              ))}
            </div>
          </Card>

          <Card pad={false}>
            {logs.length === 0 ? <Empty title={tt('Log khali hai')} sub={tt('Abhi tak koi sync event nahi.')} icon={<ActIcon size={22} />} /> : logs.map((l: any) => (
              <div key={l.id} className="flex gap-2 border-b border-line px-3 py-2 text-xs last:border-0">
                <span className="shrink-0">
                  {l.level === 'fix' ? <CheckCircle2 size={13} className="text-ok" />
                    : l.level === 'error' ? <AlertTriangle size={13} className="text-bad" />
                    : l.level === 'warn' ? <AlertTriangle size={13} className="text-warn" />
                    : <ActIcon size={13} className="text-ink3" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cx('truncate', l.level === 'error' ? 'text-bad' : l.level === 'fix' ? 'text-ok' : 'text-ink2')}>{l.message}</p>
                  <p className="text-[10px] text-ink3">{dt(l.ts)}{l.table ? ' · ' + l.table : ''}{l.code ? ' · code ' + l.code : ''}{l.attempt ? ' · attempt ' + l.attempt : ''}</p>
                </div>
                {l.fixed && <Badge tone="ok">{tt('auto-fixed')}</Badge>}
              </div>
            ))}
          </Card>
        </>
      )}

      {states.length > 0 && tab === 'live' && (
        <p className="px-1 text-[11px] text-ink3">{tf('Cursor info: {n} tables tracked · conflict rule', { n: states.length })} <b>{c.conflict}</b> · {tf('batch {b} · every {s}s', { b: c.batchSize, s: c.intervalSec })}</p>
      )}
    </div>
  );
}

/** Screen Pairing — ek baar setup, hamesha ke liye. Join-QR/link se
 * dusra device judta hai (cfg link ke andar bandha hai — dusre device
 * par URL/key dobara nahi dalni padti) aur judi hui screens yahin se
 * sambhali jati hain (bhoomika badlo / hatao / aakhri baar kab dikhi). */
function PairingCard({ gateOn }: { gateOn: boolean }) {
  const tt = useT();
  const c = useCloud();
  const s = useSettings();
  const [joinQr, setJoinQr] = useState('');
  const [rows, setRows] = useState<ScreenRegistryRow[]>([]);
  const [busy, setBusy] = useState(false);
  const link = gateOn ? pairLink(window.location.href, c.cfg, s.shopName, s.systemId) : '';

  const load = async () => {
    if (!gateOn) return;
    setBusy(true);
    setRows(await fetchScreens(c.cfg));
    setBusy(false);
  };
  useEffect(() => {
    if (!gateOn || !link) { setJoinQr(''); return; }
    qrDataUrl(link, 300).then(setJoinQr).catch(() => setJoinQr(''));
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateOn, link]);

  return (
    <Card>
      <SectionTitle title={tt('Screen Pairing — nayi screen jodo')}
        sub={tt('Ek baar setup, hamesha ke liye: dusra device is QR/link se jud jayega, phir har baar seedha apni screen kholega')}
        right={gateOn ? <button className="btn-soft" disabled={busy} onClick={load}><RefreshCw size={14} /> {tt('Taaza karo')}</button> : undefined} />
      {!gateOn ? (
        <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2.5 text-xs font-semibold text-warn">
          {tt('Screens bina database ke jud hi nahi sakti — saara sync database se hota hai. Pehle Connection tab me database jodo aur Sync ON karo, phir yahan se har screen ek baar me jud jayegi. Ek hi device par dusri screen chahiye to neeche wale screen link isi device par bhi khul sakte hain.')}
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start gap-4">
            {joinQr && (
              <div className="rounded-xl bg-white p-3 text-center">
                <img src={joinQr} alt="Join QR" className="h-44 w-44" />
                <p className="mt-1 text-[11px] font-bold text-black">{tt('Join QR — dusre device se scan karo')}</p>
              </div>
            )}
            <div className="min-w-60 flex-1 space-y-2 text-xs text-ink2">
              <p>{tt('1. Dusre device par SwiftPOS kholo aur is QR ko scan karo (ya neeche wala link wahan kholo).')}</p>
              <p>{tt('2. Wahan sirf apni bhoomika chunni hai — Kitchen, Station, Counter, Customer Display ya TV. Koi URL/key nahi dalni padegi.')}</p>
              <p>{tt('3. Judte hi wo device hamesha ke liye wahi screen ban jayega — dobara kholo to seedha wahi screen, setup phir kabhi nahi.')}</p>
              <p className="break-all rounded-lg border border-line bg-surface2 px-2.5 py-2 font-mono text-[10px] text-ink3">{link}</p>
              <div className="flex flex-wrap gap-2">
                <button className="btn-soft" onClick={() => { void copyWithToast(link, tt('Link copy ho gaya')); }}><Copy size={14} /> {tt('Link copy karo')}</button>
                <button className="btn-soft" onClick={() => window.open(waLink('', `${s.shopName} — Screen join link: ${link}`), '_blank')}>{tt('WhatsApp par bhejo')}</button>
              </div>
              <p className="rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-2 text-[11px] font-semibold text-warn">
                {tt('Dhyaan: is QR/link me dukaan ke database ki pehchan bandhi hai — ise dukaan ke andar hi rakho, bahar share mat karo.')}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold text-ink">{tt('Judi hui screens')}</p>
            {rows.length === 0 ? (
              <p className="text-[11px] text-ink3">{tt('Abhi koi screen nahi judi hai — pehli screen upar wale QR se jodo.')}</p>
            ) : (
              <div className="space-y-1.5">
                {rows.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-ink">{r.name}</span>
                      <span className="block text-[10px] text-ink3">{tf('Aakhri baar: {x}', { x: r.lastSeen ? ago(r.lastSeen) : '—' })}</span>
                    </span>
                    <div className="w-48">
                      <Select value={r.role} onChange={async (e) => { await updateScreenRole(c.cfg, r, e.target.value as ScreenRole, r.station); load(); }}>
                        {SCREEN_ROLES.map((sr) => <option key={sr.id} value={sr.id}>{tt(sr.label)}</option>)}
                      </Select>
                    </div>
                    {r.station && <Badge tone="brand">{r.station}</Badge>}
                    <button className="btn-soft px-2 py-1.5 text-bad" onClick={async () => { await removeScreen(c.cfg, r); load(); }}>
                      <Trash2 size={14} /> {tt('Hatao')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

/** Phase F — is device ko live screen banana: role, apna station,
 * aur category → station mapping. Sab kuch database judne par hi
 * kaam karta hai; bina DB ke screens locked dikhti hain. */
function LiveScreensTab() {
  const tt = useT();
  const c = useCloud();
  const live = useLive();
  const { system } = useShop();
  const cfg = getLiveConfig(system.id);
  const products = useProducts() || [];
  const gateOn = isCloudConnected({ provider: c.cfg.provider, enabled: c.enabled, connected: c.connected });
  const categories = [...new Set(products.map((p: any) => p.category).filter(Boolean))].sort();

  const screens = [
    { to: '/live/kitchen', label: ` ${cfg.kitchenTitle}`, sub: tt('Station ke pending items, ageing timer, bump button') },
    { to: '/live/counter', label: ` ${cfg.counterTitle}`, sub: tt('Apne station ki queue + taiyaar/pack mark karna') },
    { to: '/live/board', label: ` ${cfg.boardTitle} (TV)`, sub: tt('Bade aksharon me Ban raha / Taiyaar / Pack — door se padha jaye') },
    { to: '/live/worker', label: ` ${cfg.workerTitle || 'Worker Screen'}`, sub: tt('Worker ke apne appointments / job cards') },
    { to: '/live/queue', label: tt(' Token Board'), sub: tt('Taiyaar orders ke number — waiting area ke liye') },
    { to: '/display', label: tt(' Customer Display'), sub: tt('DB on ho to doosre device ka cart cloud se live mirror') },
  ];

  return (
    <div className="space-y-3">
      {!gateOn && (
        <Card>
          <p className="text-sm text-ink2">
             <b className="text-ink">{tt('Live screens abhi locked hain.')}</b> {tt('Pehle Connection tab me database jodo, Test pass karo aur Sync ON karo — screens apne aap khul jayengi. Neeche setup pehle se kar sakte ho.')}
          </p>
        </Card>
      )}

      <Card>
        <SectionTitle title={tt('Is device ka role')} sub={tt('Har device apna kaam chunta hai — billing wala bill katega, kitchen wali screen sirf orders dikhayegi')} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tt('Device role')}>
            <Select value={live.role} onChange={(e) => live.set({ role: e.target.value as DeviceRole })}>
              {(Object.keys(ROLE_LABELS) as DeviceRole[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </Select>
          </Field>
          <Field label={tt('Mera station (counter/kitchen device ke liye)')} hint={tf('Is system ke stations: {list}', { list: cfg.stations.join(', ') })}>
            <Select value={live.myStation || cfg.defaultStation} onChange={(e) => live.set({ myStation: e.target.value })}>
              {cfg.stations.map((st) => <option key={st} value={st}>{st}</option>)}
            </Select>
          </Field>
        </div>
        <p className="mt-2 text-[11px] text-ink3">
          {tt('Product par seedha station bhi likh sakte ho (Inventory → product → Station). Yahan wali mapping tab lagti hai jab product par station na ho.')}
        </p>
      </Card>

      <PairingCard gateOn={gateOn} />

      <Card>
        <SectionTitle title={tt('Category → Station mapping')} sub={tt('Kaunsi category ka item kis station par banta hai')} />
        {categories.length === 0 ? (
          <Empty title={tt('Abhi koi product category nahi')} sub={tt('Products add hote hi unki categories yahan aa jayengi.')} />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {categories.map((cat) => (
              <div key={cat} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{cat}</span>
                <div className="w-44">
                  <Select value={live.stationByCategory[cat] || ''} onChange={(e) => live.set({ stationByCategory: { ...live.stationByCategory, [cat]: e.target.value } })}>
                    <option value="">{tf('(default: {x})', { x: cfg.defaultStation })}</option>
                    {cfg.stations.map((st) => <option key={st} value={st}>{st}</option>)}
                  </Select>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {screens.map((sc) => (
          <Link key={sc.to} to={sc.to} className="card block p-3 transition hover:border-brand/40">
            <p className="text-sm font-bold text-ink">{sc.label}</p>
            <p className="mt-1 text-[11px] text-ink3">{sc.sub}</p>
            <p className="mt-2 text-[11px] font-bold text-brand">{gateOn ? tt('Kholo →') : tt(' Database judne par khulegi')}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
