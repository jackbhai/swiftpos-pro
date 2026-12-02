/** L5 — Distributor mode (halka): Recovery Sheet.
 * SundarVahi ki seekh, par naya bhari module NAHI — ye sirf maujooda
 * khata (customer.credit) ko area ke hisaab se sajata hai, taaki
 * route/vasooli ki list ek nazar me mil jaye.
 *
 * IMAANDAAR NOTE: Customer record me alag "area" field nahi hai.
 * Area pehle customer ke pehle tag se, warna address se nikala jata
 * hai (neeche ka niyam). Galat nikle to customer ke address/tag
 * theek karne se sheet khud theek ho jati hai — koi chhupa hisaab
 * kahin aur nahi banta. */
import type { Customer } from '@/db/types';

export const NO_AREA = 'No area';

/** Bade shehron ke naam — address ke aakhir me sheher aaye to us se
 * pehla hissa area hota hai ("Janakpuri, Delhi" → Janakpuri). */
const CITY_WORDS = new Set([
  'delhi', 'new delhi', 'mumbai', 'kolkata', 'chennai', 'bengaluru', 'bangalore',
  'hyderabad', 'pune', 'ahmedabad', 'jaipur', 'lucknow', 'kanpur', 'indore',
  'surat', 'patna', 'nagpur', 'bhopal', 'chandigarh', 'gurgaon', 'gurugram',
  'noida', 'ghaziabad', 'faridabad', 'agra', 'varanasi', 'ludhiana', 'amritsar',
]);

const PIN = /^\d{6}$/;

/** Customer ka area: 1) pehla tag, 2) address ka area-hissa,
 * 3) NO_AREA. Address niyam: pincode hatao; aakhri hissa bada sheher
 * ho to us se pehla hissa area, warna aakhri hissa hi area. */
export function customerArea(c: Pick<Customer, 'address' | 'tags'>): string {
  const tag = (c.tags ?? []).map((t) => t.trim()).find(Boolean);
  if (tag) return tag;
  const parts = (c.address ?? '')
    .split(',')
    .map((p) => p.trim().replace(/\b\d{6}\b/g, '').trim())
    .filter((p) => p && !PIN.test(p));
  if (parts.length === 0) return NO_AREA;
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1].toLowerCase();
  if (CITY_WORDS.has(last)) return parts[parts.length - 2];
  return parts[parts.length - 1];
}

export interface RecoveryRow { customer: Customer; due: number }
export interface RecoveryArea { area: string; total: number; rows: RecoveryRow[] }

/** Recovery sheet: sirf jinka lena hai (credit > 0), area ke hisaab
 * se samooh; area kul vasooli ke hisaab se bade se chhota, andar
 * sabse bada bakaya pehle. Kul yog khata ke kul receivable se
 * hamesha milega — ye wahi ankde hain, sirf sajaye hue. */
export function recoverySheet(customers: Customer[]): { areas: RecoveryArea[]; totalDue: number; count: number } {
  const byArea = new Map<string, RecoveryRow[]>();
  let totalDue = 0, count = 0;
  for (const c of customers) {
    if (!(c.credit > 0)) continue;
    const area = customerArea(c);
    if (!byArea.has(area)) byArea.set(area, []);
    byArea.get(area)!.push({ customer: c, due: c.credit });
    totalDue += c.credit;
    count += 1;
  }
  const areas = [...byArea.entries()]
    .map(([area, rows]) => ({
      area,
      rows: rows.sort((a, b) => b.due - a.due),
      total: rows.reduce((t, r) => t + r.due, 0),
    }))
    .sort((a, b) => b.total - a.total);
  return { areas, totalDue, count };
}
