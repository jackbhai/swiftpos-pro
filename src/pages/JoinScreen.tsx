import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MonitorSmartphone, QrCode, Trash2, Play } from 'lucide-react';
import { useCloud } from '@/store/cloud';
import { useLive, type DeviceRole } from '@/store/live';
import { useSettings } from '@/store/settings';
import { getLiveConfig } from '@/lib/live/configs';
import {
  decodePairCfg, readPairing, writePairing, clearPairing, registerScreen,
  screenRoute, SCREEN_ROLES, type ScreenRole,
} from '@/lib/pairing';
import { useT, tf } from '@/lib/i18n';
import { cx } from '@/lib/format';

/** Screen Pairing — dusre device ke liye judne ka rasta (AppShell ke
 * BAHAR, guest page ki tarah). Main device ke join-QR/link se khulta
 * hai: cfg link ke andar bandha hota hai, is device par koi URL/key
 * dobara NAHI dalni padti. Bhoomika chunte hi ye device jud jata hai
 * aur hamesha ke liye yaad rakh leta hai — dobara kholo to seedha
 * wahi screen. */
const ROLE_TO_DEVICE: Record<ScreenRole, DeviceRole> = {
  kitchen: 'kitchen', counter: 'counter', board: 'board',
  queue: 'board', worker: 'worker', display: 'counter',
};

export default function JoinScreen() {
  const tt = useT();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const decoded = useMemo(() => decodePairCfg(params.get('cfg')), [params]);
  const existing = useMemo(() => readPairing(), []);
  const s = useSettings();
  const stations = useMemo(() => getLiveConfig(s.systemId).stations, [s.systemId]);
  const [role, setRole] = useState<ScreenRole>('kitchen');
  const [station, setStation] = useState('');
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false);
  const [done, setDone] = useState(false);

  const join = async () => {
    if (!decoded) return;
    setJoining(true);
    const st = role === 'kitchen' || role === 'counter' ? (station || undefined) : undefined;
    const deviceName = name.trim() || `${SCREEN_ROLES.find((r) => r.id === role)?.label ?? 'Screen'} — ${decoded.shop}`;
    // 1) DB cfg is device par bandh do. SURAKSHA (two-tier): link me
    // screen token ho to is device par FULL shop-token rakha hi nahi
    // jata — screen bina PIN khulti hai, isliye iske paas sirf
    // live-orders wala screen token rahega (sales/customers/PIN
    // wale data tak is device se rasta hi nahi).
    const cfgForScreen = decoded.cfg.screenToken
      ? { ...decoded.cfg, shopToken: undefined }
      : decoded.cfg;
    useCloud.getState().setCfg({ ...cfgForScreen });
    useCloud.getState().set({ enabled: true, connected: true });
    // 1b) Pairing hi is device ka setup hai — pehli-baari wala dukaan
    // wizard (/welcome) is par kabhi na aaye, warna screen judne ke
    // baad bhi wizard use kheench lega. Dukaan ka naam bhi wahi jo
    // main device ka hai.
    useSettings.getState().set({
      onboarded: true, introAsked: true,
      ...(decoded.shop ? { shopName: decoded.shop } : {}),
      // Dukaan ka business system bhi wahi — warna is device ki live
      // screens galat system ke stations (Counter/Packing) dikhayengi,
      // asal dukaan ke (Kitchen/Tandoor) nahi.
      ...(decoded.systemId ? { systemId: decoded.systemId } : {}),
    } as any);
    // 2) Bhoomika local save — dobara setup kabhi nahi
    useLive.getState().set({ role: ROLE_TO_DEVICE[role], myStation: st ?? '' });
    writePairing({ role, station: st, name: deviceName, shop: decoded.shop, pairedAt: Date.now() });
    // 3) Registry me apna naam darj karo (best effort — judna isse nahi rukta)
    const cfgNow = useCloud.getState().cfg;
    try {
      await registerScreen(cfgNow, {
        id: cfgNow.deviceId || deviceName, name: deviceName, role, station: st,
        shop: decoded.shop, joinedAt: Date.now(), lastSeen: Date.now(),
      });
    } catch { /* registry best effort */ }
    setJoining(false);
    setDone(true);
    navigate(screenRoute(role, st), { replace: true });
  };

  const unpair = () => {
    clearPairing();
    useLive.getState().set({ role: 'billing', myStation: '' });
    navigate('/join', { replace: true });
    window.location.reload();
  };

  return (
    <div className="min-h-[100dvh] bg-amoled px-4 py-8" style={{ color: '#eef4ff' }}>
      <div className="mx-auto max-w-md space-y-4">
        <header className="text-center">
          <MonitorSmartphone className="mx-auto mb-2 text-brand" size={36} />
          <h1 className="text-2xl font-black">{tt('Screen ke roop me judo')}</h1>
          <p className="mt-1 text-xs text-ink3">{tt('Ek baar jud jao — phir ye device hamesha wahi screen kholega. Koi URL ya key dobara nahi dalni padegi.')}</p>
        </header>

        {existing && !done && (
          <div className="rounded-2xl border border-ok/40 bg-ok/10 p-4 text-center">
            <p className="font-bold text-ink">{tf('Ye device pehle se juda hai — {name}', { name: existing.name })}</p>
            <p className="mt-0.5 text-xs text-ink2">{tf('Bhoomika: {role}', { role: SCREEN_ROLES.find((r) => r.id === existing.role)?.label ?? existing.role })}{existing.station ? ` · ${existing.station}` : ''} · {existing.shop}</p>
            <div className="mt-3 flex justify-center gap-2">
              <button className="btn-primary" onClick={() => navigate(screenRoute(existing.role, existing.station), { replace: true })}>
                <Play size={15} /> {tt('Apni screen kholo')}
              </button>
              <button className="btn-soft" onClick={unpair}><Trash2 size={15} /> {tt('Pairing hatao')}</button>
            </div>
          </div>
        )}

        {!decoded && !existing && (
          <div className="rounded-2xl border border-line bg-surface p-6 text-center text-ink">
            <QrCode className="mx-auto mb-2 text-warn" size={30} />
            <p className="font-bold">{tt('Judne ke liye main device ka join-QR chahiye')}</p>
            <p className="mt-1 text-xs text-ink2">
              {tt('Main device (owner ke POS) par Cloud → Live Screens me "Nayi screen jodo" se QR banta hai — use is device se scan karo, ya wahi link yahan kholo. Bina database ke screens jud hi nahi sakti, kyunki saara sync database se hota hai.')}
            </p>
          </div>
        )}

        {decoded && !done && (
          <div className="space-y-3 rounded-2xl border border-line bg-surface p-4 text-ink">
            <p className="text-center text-sm">
              {tf('Dukaan: {shop}', { shop: decoded.shop })}
            </p>
            <div>
              <p className="mb-1.5 text-xs font-bold text-ink2">{tt('Ye screen kya dikhayegi? (bhoomika chuno)')}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {SCREEN_ROLES.map((r) => (
                  <button key={r.id} onClick={() => setRole(r.id)}
                    className={cx('rounded-xl border px-3 py-2.5 text-left text-sm', role === r.id ? 'border-brand bg-brand/10 font-bold' : 'border-line')}>
                    {tt(r.label)}
                  </button>
                ))}
              </div>
            </div>
            {(role === 'kitchen' || role === 'counter') && (
              <label className="block text-xs font-bold text-ink2">{tt('Station (sirf isi station ke items chaahe to)')}
                <select className="input mt-1 w-full" value={station} onChange={(e) => setStation(e.target.value)}>
                  <option value="">{tt('Saare stations')}</option>
                  {stations.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </label>
            )}
            <label className="block text-xs font-bold text-ink2">{tt('Is screen ka naam (owner ko aise dikhega)')}
              <input className="input mt-1 w-full" value={name} onChange={(e) => setName(e.target.value)}
                placeholder={tf('e.g. {x}', { x: role === 'kitchen' ? 'Tandoor wali screen' : 'Counter TV' })} />
            </label>
            <button className="btn-primary w-full py-3 text-sm" disabled={joining} onClick={join}>
              {joining ? tt('Jud raha hai…') : tt('Is screen ko jodo')}
            </button>
            <p className="text-center text-[10px] text-ink3">{tt('Judte hi live sync chalu ho jayega — order aur KOT apne aap har screen par dikhenge.')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
