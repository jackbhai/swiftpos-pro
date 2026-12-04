/** Screen Pairing — "baar-baar setup na bithana pade".
 * Main device (owner ka POS) par DB ek baar judta hai. Uske baad har
 * dusri screen (kitchen / tandoor station / counter / customer display
 * / TV) ek join-QR ya share link se judti hai — link me dukaan ki
 * pehchan + DB cfg bandhi hoti hai (guest QR wali hi takneek, cfg me
 * sirf public keys hoti hain). Dusra device: link kholo → bhoomika
 * chuno → jud gaya. Bhoomika + pehchan us device par local save ho
 * jati hai; dobara app khulte hi seedha wahi screen (kiosk andaaz).
 * Sync maujooda live engine hi karta hai — pairing sirf judna aasan
 * karta hai. Bina DB ke pairing ho hi nahi sakti (sync DB se hota hai)
 * — ye har jagah saaf likha milega. */
import { getAdapter, type CloudConfig } from '@/lib/cloud/providers';
import { encodeQrCfg, decodeQrCfg } from '@/lib/qrorder';

export const SCREENS_TABLE = 'liveScreens';

export type ScreenRole = 'kitchen' | 'counter' | 'board' | 'queue' | 'worker' | 'display';

export const SCREEN_ROLES: { id: ScreenRole; label: string }[] = [
  { id: 'kitchen', label: 'Kitchen / Station screen' },
  { id: 'counter', label: 'Counter screen' },
  { id: 'display', label: 'Customer display' },
  { id: 'board', label: 'TV status board' },
  { id: 'queue', label: 'Queue board' },
  { id: 'worker', label: 'Worker screen' },
];

/** Bhoomika ke hisaab se screen ka route. Kitchen me station bandha ho
 * to wahi station lock rehta hai (?station=), warna saare stations. */
export function screenRoute(role: ScreenRole, station?: string): string {
  switch (role) {
    case 'kitchen': return station ? `/live/kitchen?station=${encodeURIComponent(station)}` : '/live/kitchen';
    case 'counter': return '/live/counter';
    case 'board': return '/live/board';
    case 'queue': return '/live/queue';
    case 'worker': return '/live/worker';
    case 'display': return '/display';
    default: return '/live/kitchen';
  }
}

/** Join link: #/join?cfg=… — cfg ke andar dukaan ki pehchan + uske DB
 * ki public config + dukaan ka business system bandha hai
 * (encodeQrCfg wahi purana format). System bina paired device galat
 * stations wali screen khol dega, isliye ye lazmi hai. */
export function pairLink(baseUrl: string, cfg: CloudConfig, shop: string, systemId?: string): string {
  return `${baseUrl.split('#')[0]}#/join?cfg=${encodeQrCfg(cfg, shop, systemId, { trusted: true })}`;
}

export function decodePairCfg(s: string | null | undefined): { cfg: CloudConfig; shop: string; systemId?: string } | null {
  return decodeQrCfg(s);
}

/* ---------- Is device ki pairing (local, hamesha ke liye) ---------- */
export interface PairingInfo {
  role: ScreenRole; station?: string; name: string; shop: string; pairedAt: number;
}

export const PAIRING_KEY = 'swiftpos-paired-screen';

type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
const defaultStorage = (): StorageLike | null => {
  try { return window.localStorage; } catch { return null; }
};

export function readPairing(store: StorageLike | null = defaultStorage()): PairingInfo | null {
  if (!store) return null;
  try {
    const raw = store.getItem(PAIRING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || typeof p.role !== 'string' || !SCREEN_ROLES.some((r) => r.id === p.role)) return null;
    return p as PairingInfo;
  } catch { return null; }
}

export function writePairing(info: PairingInfo, store: StorageLike | null = defaultStorage()): void {
  try { store?.setItem(PAIRING_KEY, JSON.stringify(info)); } catch { /* private mode */ }
}

export function clearPairing(store: StorageLike | null = defaultStorage()): void {
  try { store?.removeItem(PAIRING_KEY); } catch { /* ignore */ }
}

/* ---------- Judi hui screens ki registry (dukaan ke DB me) ---------- */
export interface ScreenRegistryRow {
  id: string; name: string; role: ScreenRole; station?: string;
  shop?: string; joinedAt: number; lastSeen: number; removed?: boolean;
}

export async function registerScreen(cfg: CloudConfig, row: ScreenRegistryRow): Promise<boolean> {
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, SCREENS_TABLE, [row]);
  return res.ok;
}

/** Dil ki dhadkan: paired screen khulte hi apna lastSeen taaza karti
 * hai — main device par "aakhri baar kab dikhi" yahi se banta hai. */
export async function heartbeatScreen(cfg: CloudConfig, row: ScreenRegistryRow): Promise<void> {
  try { await registerScreen(cfg, { ...row, lastSeen: Date.now() }); } catch { /* optional */ }
}

export async function fetchScreens(cfg: CloudConfig): Promise<ScreenRegistryRow[]> {
  const ad = getAdapter(cfg.provider);
  if (!ad) return [];
  const res = await ad.pull(cfg, SCREENS_TABLE, 0);
  if (!res.ok) return [];
  return (res.rows as ScreenRegistryRow[])
    .filter((r) => r && typeof r.id === 'string' && !r.removed)
    .sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
}

/** Paired device ki apni jaanch ke liye: registry me MERI row kis
 * haalat me hai. Row mile aur removed ho → owner ne hataya hai.
 * Row na mile (DB reset / kabhi register nahi hua) → pairing bani
 * rehti hai — network ki gadbad par device ko sazaa nahi milti. */
export async function fetchOwnScreenRow(cfg: CloudConfig, deviceId: string): Promise<ScreenRegistryRow | null> {
  const ad = getAdapter(cfg.provider);
  if (!ad || !deviceId) return null;
  const res = await ad.pull(cfg, SCREENS_TABLE, 0);
  if (!res.ok) return null;
  return (res.rows as ScreenRegistryRow[]).find((r) => r?.id === deviceId) ?? null;
}

/** Screen hatao: tombstone push hota hai (removed + _deleted) — paired
 * device apni agli jaanch me khud ko hata hua paa kar pairing saaf kar
 * dega. */
export async function removeScreen(cfg: CloudConfig, row: ScreenRegistryRow): Promise<boolean> {
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, SCREENS_TABLE, [{ ...row, removed: true, _deleted: true, lastSeen: Date.now() }]);
  return res.ok;
}

/** Main device se bhoomika badlo — wahi row naye role ke saath. */
export async function updateScreenRole(cfg: CloudConfig, row: ScreenRegistryRow, role: ScreenRole, station?: string): Promise<boolean> {
  return registerScreen(cfg, { ...row, role, station, lastSeen: row.lastSeen });
}
