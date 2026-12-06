import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Lock, Delete, Check, ShieldAlert } from 'lucide-react';
import { useSettings } from '@/store/settings';
import { useUI } from '@/store/ui';
import { cx } from '@/lib/format';
import { errorSound, successSound, buzz } from '@/lib/sound';
import { verifyPin, isDefaultPin, hashPin, APP_LOCK_SALT, isLockExemptPath, shouldRelockAfterAway, readPinFailState, recordPinFailure, resetPinFailures, pinCooldownSecForLevel, PIN_MAX_FAILS } from '@/lib/pin';
import { useT, tf } from '@/lib/i18n';

const COOLDOWN_KEY = 'swiftpos-lock-cooldown-till'; // purana key — sirf migration padhne ke liye
/* Is page-load me PIN ek baar khul gaya — app ke andar ghumne par
 * baar-baar nahi mangta; par page dobara khule (refresh/naya load)
 * to module state saaf hokar PIN phir mangega. */
let sessionUnlocked = false;

export default function LockScreen() {
  const tt = useT();
  const s = useSettings();
  const { locked, setLocked } = useUI();
  const loc = useLocation();
  /* Kiosk screens (kitchen/TV/queue/display) PIN se bahar — un par
   * lock kabhi nahi lagta. Guest page AppShell ke bahar hi hai. */
  const exempt = isLockExemptPath(loc.pathname);
  const exemptRef = useRef(exempt);
  exemptRef.current = exempt;
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(false);
  /* Galat-koshish ki ginati aur cooldown ab lib/pin ki STHAYI
   * (localStorage) haalat se ate hain — reload par saaf nahi hote
   * aur cooldown har baar badhta hai (30s → 2m → 10m → 30m). */
  const [fails, setFails] = useState<number>(() => readPinFailState().count);
  const [cooldownTill, setCooldownTill] = useState<number>(() => {
    const fromNew = readPinFailState().until;
    let legacy = 0;
    try { legacy = Number(localStorage.getItem(COOLDOWN_KEY) || 0); } catch { /* ignore */ }
    return Math.max(fromNew, legacy);
  });
  const [nowTick, setNowTick] = useState(Date.now());
  const [mustChange, setMustChange] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [newPin2, setNewPin2] = useState('');
  const [changeErr, setChangeErr] = useState('');
  const pinRef = useRef('');
  pinRef.current = pin;

  /* auto-lock on idle */
  useEffect(() => {
    if (!s.appLockPin || !s.autoLockMinutes || exempt) return;
    let t: any;
    const reset = () => { clearTimeout(t); t = setTimeout(() => setLocked(true), s.autoLockMinutes * 60000); };
    ['mousemove', 'keydown', 'touchstart', 'click'].forEach((e) => window.addEventListener(e, reset));
    reset();
    return () => { clearTimeout(t); ['mousemove', 'keydown', 'touchstart', 'click'].forEach((e) => window.removeEventListener(e, reset)); };
  }, [s.appLockPin, s.autoLockMinutes, exempt]);

  /* App khulte hi PIN: PIN laga ho to POS band khulta hai — koi
   * link ghuma kar seedha andar nahi. Session me ek baar khul jaye
   * to andar ke pages par dobara nahi mangta; kiosk route se POS
   * route par aane par bhi yahi jaanch lagti hai. */
  useEffect(() => {
    if (!s.appLockPin || exempt) return;
    if (!sessionUnlocked) setLocked(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exempt, s.appLockPin]);

  /* Kuch samay band/chhupa rehne ke baad wapas aane par PIN dobara
   * (autoLockMinutes 0 ho tab bhi). */
  const hiddenAtRef = useRef(0);
  useEffect(() => {
    if (!s.appLockPin) return;
    const onVis = () => {
      if (document.hidden) { hiddenAtRef.current = Date.now(); return; }
      if (shouldRelockAfterAway(hiddenAtRef.current, Date.now(), true) && !exemptRef.current) {
        sessionUnlocked = false;
        setLocked(true);
      }
      hiddenAtRef.current = 0;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [s.appLockPin, setLocked]);

  useEffect(() => { if (locked) { setPin(''); setMustChange(false); setNewPin(''); setNewPin2(''); setChangeErr(''); } }, [locked]);

  /* cooldown countdown */
  const cooling = cooldownTill > nowTick;
  useEffect(() => {
    if (!cooling) return;
    const t = setInterval(() => setNowTick(Date.now()), 500);
    return () => clearInterval(t);
  }, [cooling]);
  const cooldownLeft = Math.max(0, Math.ceil((cooldownTill - nowTick) / 1000));

  /* Physical keyboard support on PIN pad (0-9, Backspace, Enter) */
  useEffect(() => {
    if (!locked || !s.appLockPin || exempt || mustChange) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        press(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setPin((p) => p.slice(0, -1));
      } else if (e.key === 'Enter' && pinRef.current.length >= 4) {
        e.preventDefault();
        tryUnlock(pinRef.current);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!locked || !s.appLockPin || exempt) return null;

  const startCooldown = (sec: number) => {
    const till = Date.now() + sec * 1000;
    setCooldownTill(till);
    setNowTick(Date.now());
  };

  const tryUnlock = (entered: string) => {
    if (cooling || entered.length < 4) return;
    const res = verifyPin(entered, s.appLockPin);
    if (res.ok) {
      successSound(); buzz(15);
      setFails(0);
      resetPinFailures();
      try { localStorage.removeItem(COOLDOWN_KEY); } catch { /* ignore */ }
      // Purana plain PIN tha to chup-chaap hash me migrate kar do.
      if (res.legacy) s.set({ appLockPin: hashPin(entered, APP_LOCK_SALT) });
      // Default PIN (1234 jaisa) abhi bhi laga hai to naya rakhna lazmi
      // hai — bina skip ke ek screen. Dukaan ka kaam iske baad turant
      // khul jata hai, ye sirf login ke baad ka ek kadam hai.
      if (isDefaultPin(s.appLockPin)) { setMustChange(true); setPin(''); return; }
      sessionUnlocked = true;
      setLocked(false);
    } else {
      errorSound(); buzz([20, 60, 20]); setShake(true);
      const r = recordPinFailure();
      setFails(r.state.count);
      if (r.cooldownSec > 0) startCooldown(r.cooldownSec);
      setTimeout(() => { setShake(false); setPin(''); }, 400);
    }
  };

  const press = (d: string) => {
    if (cooling || mustChange) return;
    const next = (pin + d).slice(0, 6);
    setPin(next);
    if (next.length === 6) tryUnlock(next); // 6 digit par khud jaanch lo
  };

  const saveNewPin = () => {
    const v = newPin.replace(/\D/g, '');
    if (v.length < 4) return setChangeErr(tt('PIN kam se kam 4 digit ka rakho'));
    if (['1234', '2222', '1111'].includes(v)) return setChangeErr(tt('Ye mashhoor default PIN hai — koi apna alag PIN rakho'));
    if (v !== newPin2.replace(/\D/g, '')) return setChangeErr(tt('Dono PIN ek jaise nahi hain'));
    s.set({ appLockPin: hashPin(v, APP_LOCK_SALT) });
    successSound(); buzz(15);
    sessionUnlocked = true;
    setMustChange(false);
    setLocked(false);
  };

  if (mustChange) {
    return (
      <div className="fixed inset-0 z-[200] grid place-items-center bg-canvas/95 backdrop-blur-xl">
        <div className="w-full max-w-xs px-6 text-center">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-warn/15 text-warn shadow-glow"><ShieldAlert size={24} /></div>
          <p className="text-lg font-extrabold text-ink">{tt('Default PIN badlo')}</p>
          <p className="mb-5 text-xs text-ink3">{tt('Aap abhi mashhoor default PIN (jaise 1234) use kar rahe ho — koi bhi guess kar sakta hai. Ek baar apna naya PIN rakh lo, phir dukaan khul jayegi. Ye skip nahi hota.')}</p>
          <div className="space-y-2 text-left">
            <input inputMode="numeric" maxLength={6} value={newPin} autoFocus
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              placeholder={tt('Naya PIN (4–6 digit)')} className="w-full rounded-xl border border-line bg-surface px-3 py-3 text-center text-lg font-bold tracking-[0.4em] text-ink" />
            <input inputMode="numeric" maxLength={6} value={newPin2}
              onChange={(e) => setNewPin2(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => { if (e.key === 'Enter') saveNewPin(); }}
              placeholder={tt('Wahi PIN dobara')} className="w-full rounded-xl border border-line bg-surface px-3 py-3 text-center text-lg font-bold tracking-[0.4em] text-ink" />
            {changeErr && <p className="text-center text-xs font-semibold text-bad">{changeErr}</p>}
            <button onClick={saveNewPin} className="btn-primary w-full py-3">{tt('Naya PIN save karke aage badho')}</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200] grid place-items-center bg-canvas/95 backdrop-blur-xl">
      <div className={cx('w-full max-w-xs px-6 text-center', shake && 'animate-pulse')}>
        <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-brand/15 text-brand shadow-glow"><Lock size={24} /></div>
        <p className="text-lg font-extrabold text-ink">{s.shopName}</p>
        <p className="mb-1 text-xs text-ink3">{tt('Enter your PIN to unlock')}</p>
        {cooling ? (
          <p className="mb-4 text-xs font-bold text-bad">{tf('Bahut galat koshish ho gayi — {s}s ruk kar phir try karo', { s: cooldownLeft })}</p>
        ) : fails > 0 ? (
          <p className="mb-4 text-xs font-semibold text-warn">{tf('Galat PIN — {n} koshish bachi, phir {s}s ka cooldown lagega (har baar badhta hai)', { n: PIN_MAX_FAILS - fails, s: pinCooldownSecForLevel(readPinFailState().level) })}</p>
        ) : (
          <p className="mb-4 text-xs text-ink3">{tt('4–6 digit PIN, phir ✓ dabao (6 digit par khud khul jayega)')}</p>
        )}
        <div className="mb-6 flex justify-center gap-2.5">
          {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
            <span key={i} className={cx('h-3 w-3 rounded-full border', i < pin.length ? 'border-brand bg-brand' : 'border-line')} />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button key={d} disabled={cooling} onClick={() => press(d)} className="rounded-2xl border border-line bg-surface py-4 text-xl font-bold text-ink active:scale-95 disabled:opacity-40">{d}</button>
          ))}
          <button disabled={cooling || pin.length < 4} onClick={() => tryUnlock(pinRef.current)} className="grid place-items-center rounded-2xl border border-brand/50 bg-brand/15 text-brand active:scale-95 disabled:opacity-40" title={tt('Unlock')}><Check size={20} /></button>
          <button disabled={cooling} onClick={() => press('0')} className="rounded-2xl border border-line bg-surface py-4 text-xl font-bold text-ink active:scale-95 disabled:opacity-40">0</button>
          <button onClick={() => setPin((p) => p.slice(0, -1))} className="grid place-items-center rounded-2xl border border-line bg-surface text-ink2 active:scale-95"><Delete size={20} /></button>
        </div>
      </div>
    </div>
  );
}
