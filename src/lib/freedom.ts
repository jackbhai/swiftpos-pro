import type { Product } from '@/db/types';

/**
 * FREEDOM FIRST — NO ROK-TOK (Phase I audit).
 *
 * Is software ka usool: software malik ka naukar hai, master nahi.
 * Koi bhi pabandi (stock block, zabardasti capture, double-booking
 * block…) sirf ek OPT-IN Settings toggle ke peeche rehti hai, default
 * hamesha permissive. Default haalat me software sirf WARNING deta
 * hai — bill kabhi nahi rokta. Block tabhi, jab malik ne khud toggle
 * ON kiya ho.
 *
 * Ye file un saare faislon ka ek hi ghar hai jo pehle jagah-jagah
 * bikhre hue the, taaki audit ek nazar me ho jaye.
 */

export type StockGate = 'add' | 'warn' | 'block';

/**
 * POS par item add karne ka stock faisla:
 * - stock hai / item stock-tracked nahi → 'add' (chup-chaap add)
 * - stock khatam, malik ne bikne diya hai (default) → 'warn' (add + chetaavni)
 * - stock khatam, malik ne "Allow selling out-of-stock" BAND kiya → 'block'
 */
export function stockGate(
  p: Pick<Product, 'trackStock' | 'stock'>,
  allowOutOfStock: boolean,
): StockGate {
  if (!p.trackStock || p.stock > 0) return 'add';
  return allowOutOfStock ? 'warn' : 'block';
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
