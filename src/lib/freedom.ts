import type { Product } from '@/db/types';
import { isServiceItem } from './itemKind';

/**
 * FREEDOM FIRST — NO ROK-TOK (Phase I audit), EK APVAAD KE SAATH.
 *
 * Is software ka usool: software malik ka naukar hai, master nahi.
 * Koi bhi pabandi (zabardasti capture, double-booking block…) sirf ek
 * OPT-IN Settings toggle ke peeche rehti hai, default hamesha
 * permissive. Default haalat me software sirf WARNING deta hai —
 * bill kabhi nahi rokta. Block tabhi, jab malik ne khud toggle ON
 * kiya ho.
 *
 * APVAAD — STOCK (malik ka seedha hukum, Phase I ke baad): jo cheez
 * dukaan me hai hi nahi, wo bill me nahi bikegi. Stock-tracked item
 * ka stock khatam = "Out of Stock", add nahi hoga, aur cart ki
 * quantity available stock se upar nahi jayegi. Ye rok-tok nahi,
 * physical sach hai. Services aur untracked items isse bilkul
 * alag — wo hamesha azaad bechte hain.
 *
 * Ye file un saare faislon ka ek hi ghar hai jo pehle jagah-jagah
 * bikhre hue the, taaki audit ek nazar me ho jaye.
 */

/** Item stock-tracked hai? Services kabhi nahi (Phase A rule);
 *  trackStock band ho to nahi. sale.ts ke lineMovesStock se ek hi usool. */
export function stockTracked(
  p: Pick<Product, 'kind' | 'unit' | 'trackStock'> & { type?: string },
): boolean {
  return p.trackStock !== false && !isServiceItem(p);
}

export type StockGate = 'add' | 'block';

/**
 * POS par item add karne ka stock faisla:
 * - item stock-tracked nahi (service / untracked) → 'add', hamesha
 * - tracked aur (stock − cart me pehle se pada qty) > 0 → 'add'
 * - tracked aur available ≤ 0 → 'block' — "Out of Stock" dikhega
 */
export function stockGate(
  p: Pick<Product, 'kind' | 'unit' | 'trackStock' | 'stock'> & { type?: string },
  inCartQty = 0,
): StockGate {
  if (!stockTracked(p)) return 'add';
  return p.stock - inCartQty > 0 ? 'add' : 'block';
}

/** Abhi aur kitna add ho sakta hai (untracked/service = Infinity). */
export function stockAvailable(
  p: Pick<Product, 'kind' | 'unit' | 'trackStock' | 'stock'> & { type?: string },
  inCartQty = 0,
): number {
  if (!stockTracked(p)) return Infinity;
  return +(p.stock - inCartQty).toFixed(3);
}

/** Appointment ka takrao faisla — hamesha warning, block sirf toggle par. */
export function conflictGate(hasConflict: boolean, ownerBlockOn: boolean): 'ok' | 'warn' | 'block' {
  if (!hasConflict) return 'ok';
  return ownerBlockOn ? 'block' : 'warn';
}

/** Geo-fence faisla — bahar hona FLAG hai; block sirf do toggles par. */
export function geoGate(
  distanceM: number | null,
  fenceOn: boolean,
  blockOutsideOn: boolean,
  radiusM: number,
): 'off' | 'inside' | 'flag' | 'block' {
  if (!fenceOn || distanceM == null) return 'off';
  if (distanceM <= radiusM) return 'inside';
  return blockOutsideOn ? 'block' : 'flag';
}

/** Doori (metre) — haversine, selfie/geo attendance ke liye. */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}
