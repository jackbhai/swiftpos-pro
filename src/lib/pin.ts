/**
 * PIN suraksha (review fix batch-2).
 *
 * Pehle PIN plain rakha jata tha (seed: Owner 1234 / Manager 2222 /
 * Cashier 1111) aur LockScreen plain `===` se milata tha. Ab:
 * - PIN hamesha salted SHA-256 hash me store hota hai: `s256$<salt>$<hex>`
 * - Hash ke liye ek chhota sa khud ka SHA-256 hai (neeche) — WebCrypto
 * `subtle` async hai aur har jagah (purane WebView, tests) ek sa
 * bartav chahiye tha; ye sync implementation har jagah ek hi format
 * deti hai. IMAANDAARI: ye sirf at-rest suraksha hai — 4-digit PIN
 * koi bhi hash tod sakta hai brute-force se; asal fayda ye hai ki
 * database/settings khul jane par PIN seedha padha nahi jata, aur
 * LockScreen ki attempt-limit guessing ko rok-ti hai.
 * - Purani plain wali installs: sahi jagah par verify/migrate hota hai
 * (LockScreen login par, aur app start par migrateStoredPins() —
 * plain value pata hai, isliye bina user ko pareshan kiye hash ho
 * jata hai).
 * - Default PIN abhi bhi laga ho to pehle successful unlock ke baad
 * naya PIN rakhna lazmi hai (LockScreen, bina skip ke).
 */
import { db } from '@/db/db';
import { useSettings } from '@/store/settings';

/* ------------------------------------------------- SHA-256 (sync, khud ka) */
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 4, bitLen >>> 0);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000));
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  for (let block = 0; block < paddedLen; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}

/* ------------------------------------------------------------ PIN helpers */
export const APP_LOCK_SALT = 'applock';
export const DEFAULT_PINS = ['1234', '2222', '1111'];
const PREFIX = 's256$';

export function hashPin(pin: string, salt: string): string {
  return `${PREFIX}${salt}$${sha256Hex(`${salt}:${pin}`)}`;
}
export function isHashedPin(stored?: string | null): boolean {
  return !!stored && stored.startsWith(PREFIX);
}
/** input ko stored se milao. stored purana plain ho to bhi chalta hai —
 * `legacy: true` mile to caller use hash me migrate kar de. */
export function verifyPin(input: string, stored?: string | null): { ok: boolean; legacy: boolean } {
  if (!stored || !input) return { ok: false, legacy: false };
  if (isHashedPin(stored)) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { ok: false, legacy: false };
    return { ok: sha256Hex(`${parts[1]}:${input}`) === parts[2], legacy: false };
  }
  return { ok: input === stored, legacy: true };
}
/** Stored PIN seed ke mashhoor defaults (1234/2222/1111) me se hai? */
export function isDefaultPin(stored?: string | null): boolean {
  if (!stored) return false;
  return DEFAULT_PINS.some((p) => verifyPin(p, stored).ok);
}

/** App start par ek baar: jahan bhi PIN abhi plain pada hai, use hash me
 * badal do (plain value pata hai, user ko kuch karna nahi padta).
 * Staff PINs + settings ka app-lock PIN dono cover hote hain. */
export async function migrateStoredPins(): Promise<void> {
  try {
    const all = await db.staff.toArray();
    for (const m of all) {
      if (m.pin && !isHashedPin(m.pin)) {
        // updatedAt bhi badhao taaki hashed PIN agle sync me cloud/dusri
        // devices tak bhi pahunch jaye (warna row purana maan liya jata).
        await db.staff.update(m.id, { pin: hashPin(m.pin, m.id), updatedAt: Date.now() } as any);
      }
    }
  } catch { /* db taiyaar na ho to agle start par phir hoga */ }
  try {
    const s = useSettings.getState();
    if (s.appLockPin && !isHashedPin(s.appLockPin)) {
      s.set({ appLockPin: hashPin(s.appLockPin, APP_LOCK_SALT) });
    }
  } catch { /* settings store na mile to LockScreen login par migrate kar dega */ }
}

/* ── App-lock ka daira ──────────────────────────────────────
 * PIN lock POS par lagta hai, kiosk screens par NAHI: kitchen/TV/
 * queue jaise bandhe hue screens aur customer display bina PIN ke
 * khulte hain (unka kaam hi hai hamesha khula rehna). Guest page
 * (#/order, menu.html) AppShell ke bahar hi hai — wahan lock kabhi
 * tha hi nahi. */
export const LOCK_EXEMPT_PREFIXES = ['/live', '/display'];
export function isLockExemptPath(pathname: string): boolean {
  return LOCK_EXEMPT_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/') || pathname.startsWith(p + '?'));
}

/* App itni der band/chhupa rahe to wapas aane par PIN dobara —
 * "kuch samay band rehne ke baad" wala hissa (idle auto-lock se
 * alag; ye tab bhi lagta hai jab autoLockMinutes 0 ho). */
export const AWAY_RELOCK_MS = 5 * 60 * 1000;
export function shouldRelockAfterAway(hiddenAt: number, now: number, hasPin: boolean): boolean {
  return hasPin && hiddenAt > 0 && now - hiddenAt >= AWAY_RELOCK_MS;
}

/* ------------------------------------------------------------------
 * Galat PIN par BADHTI HUI rok (throttling) — Dec 2026 sudhaar.
 * Pehle: 5 galat = hamesha 30 sec, aur fail-ginati sirf memory me
 * thi (page reload = ginati saaf, hamlaawar ko har baar nayi 5
 * koshishen). Ab ginati + star (level) localStorage me rehte hain
 * — reload se nahi mit-te — aur har cooldown pichle se DO-GUNA
 * lamba hota hai: 30s → 2min → 10min → 30min (adhiktam).
 * IMAANDAARI: 4-ank ke PIN ke kul 10,000 jod hote hain; ye rok
 * andaz-lagana dheema karti hai, namumkin nahi. Asal suraksha
 * lamba PIN (6 ank) rakhne se badhti hai — app use deta hai.
 * ------------------------------------------------------------------ */
export const PIN_FAIL_KEY = 'swiftpos-pin-fail-state';
export const PIN_MAX_FAILS = 5;
export const PIN_COOLDOWN_LADDER_SEC = [30, 120, 600, 1800];
export interface PinFailState { count: number; level: number; until: number }

export function readPinFailState(storage: Pick<Storage, 'getItem'> | null = safeStorage()): PinFailState {
  try {
    const j = JSON.parse(storage?.getItem(PIN_FAIL_KEY) || 'null');
    if (j && typeof j.count === 'number') return { count: j.count, level: j.level || 0, until: j.until || 0 };
  } catch { /* khaali haalat */ }
  return { count: 0, level: 0, until: 0 };
}

export function pinCooldownSecForLevel(level: number): number {
  return PIN_COOLDOWN_LADDER_SEC[Math.min(Math.max(level, 0), PIN_COOLDOWN_LADDER_SEC.length - 1)];
}

/** Ek galat koshish darj karo. Cooldown laga to uski lambai (sec)
 * wapas — nahi laga to 0. Haalat storage me rehti hai (reload-safe). */
export function recordPinFailure(now = Date.now(), storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): { cooldownSec: number; failsLeft: number; state: PinFailState } {
  const st = readPinFailState(storage);
  const count = st.count + 1;
  if (count >= PIN_MAX_FAILS) {
    const cooldownSec = pinCooldownSecForLevel(st.level);
    const next: PinFailState = { count: 0, level: Math.min(st.level + 1, PIN_COOLDOWN_LADDER_SEC.length - 1 + 99), until: now + cooldownSec * 1000 };
    try { storage?.setItem(PIN_FAIL_KEY, JSON.stringify(next)); } catch { /* storage band ho to memory-wali rok LockScreen me hai */ }
    return { cooldownSec, failsLeft: 0, state: next };
  }
  const next: PinFailState = { count, level: st.level, until: st.until };
  try { storage?.setItem(PIN_FAIL_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return { cooldownSec: 0, failsLeft: PIN_MAX_FAILS - count, state: next };
}

/** Sahi PIN par saari rok/ginati saaf. */
export function resetPinFailures(storage: Pick<Storage, 'removeItem'> | null = safeStorage()): void {
  try { storage?.removeItem(PIN_FAIL_KEY); } catch { /* ignore */ }
}

export function pinLockoutRemainingSec(now = Date.now(), storage: Pick<Storage, 'getItem'> | null = safeStorage()): number {
  const st = readPinFailState(storage);
  return st.until > now ? Math.ceil((st.until - now) / 1000) : 0;
}

function safeStorage(): Storage | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}
