/**
 * Category Manager — har dukaan ki apni category list, poora control.
 *
 * Owner ka hukum (2026-12-01): har type ki dukaan ke paas pre-loaded
 * category list ho — jise dukaan-daar hata sake, naam badal sake, nayi
 * bana sake. Rename par products apne aap naye naam par chale jayein;
 * delete par products kabhi gayab na hon (dusri category ya 'General').
 *
 * List per-system alag persist hoti hai (settings.categoriesBySystem);
 * pehle din managed list = us system ki pre-loaded list se bhari hoti hai.
 */
import { db } from '@/db/db';
import { getSystem, type SystemId } from './systems';
import { getProfile } from './shopProfiles';
import { useSettings } from '@/store/settings';
import type { Product } from '@/db/types';

/** Delete par products ki aakhri panaah — kabhi gayab nahi hote. */
export const CATEGORY_FALLBACK = 'General';

/**
 * Har system ki pre-loaded categories — trade ki asal duniya se.
 * (System ke base profile ki list hi buniyad hai; garage/sweets ko
 * owner ki misaalon par aur gehra kiya gaya hai.)
 */
export const SYSTEM_CATEGORY_DEFAULTS: Record<SystemId, string[]> = {
  rms: ['Starters', 'Main Course', 'Breads', 'Rice & Biryani', 'Chinese', 'Desserts', 'Beverages', 'Combos'],
  pharmacy: ['Tablets', 'Syrups', 'Injections', 'Ointments', 'Ayurveda', 'Surgical', 'Baby Care', 'Wellness', 'OTC'],
  kirana: ['Grocery', 'Beverages', 'Snacks', 'Dairy', 'Bakery', 'Personal Care', 'Household', 'Frozen'],
  retail: ['Men', 'Women', 'Kids', 'Footwear', 'Accessories', 'Winter Wear'],
  electronics: ['Mobiles', 'Laptops', 'Audio', 'Accessories', 'Appliances', 'Cables', 'Storage'],
  salon: ['Hair', 'Skin', 'Nails', 'Spa', 'Grooming', 'Packages', 'Products'],
  hardware: ['Tools', 'Fasteners', 'Electrical', 'Plumbing', 'Paint', 'Auto Parts', 'Safety'],
  bakery: ['Cakes', 'Pastries', 'Cookies', 'Breads', 'Sweets', 'Namkeen', 'Chocolates'],
  sweets: ['Laddu', 'Barfi', 'Kaju Mithai', 'Bengali Mithai', 'Milk Sweets', 'Dry Fruits', 'Namkeen', 'Chikki', 'Festival Boxes', 'Sugar Free'],
  cafe: ['Hot Coffee', 'Cold Coffee', 'Shakes', 'Juices', 'Sandwiches', 'Bakery', 'Combos'],
  garage: ['Spare Parts', 'Engine', 'Brakes', 'Suspension', 'Electrical', 'Tyres & Wheels', 'Accessories', 'Labour', 'Consumables'],
};

/** Ek system ki pre-loaded list (curated default → base profile fallback). */
export function defaultCategories(systemId: SystemId): string[] {
  const curated = SYSTEM_CATEGORY_DEFAULTS[systemId];
  if (curated?.length) return [...curated];
  return [...getProfile(getSystem(systemId).base).categories];
}

/**
 * Asal managed list: owner ne kabhi edit kiya ho to uski saved list,
 * warna pre-loaded defaults. Hamesha ek saaf copy milti hai.
 */
export function resolveCategories(
  systemId: SystemId,
  stored?: Record<string, string[]> | null,
): string[] {
  const mine = stored?.[systemId];
  if (Array.isArray(mine)) {
    const clean = mine.map((c) => String(c).trim()).filter(Boolean);
    return [...new Set(clean)];
  }
  return defaultCategories(systemId);
}

/* ── List par shudh (pure) badlav — tests inhi par chalte hain ─────── */

const sameCat = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** List me naam pehle se hai? (case-insensitive) */
export const categoryExists = (list: string[], name: string) => list.some((c) => sameCat(c, name));

/** Nayi category jodo — duplicate (case-insensitive) par list waisi ki waisi. */
export function addToList(list: string[], name: string): string[] {
  const n = name.trim();
  if (!n || categoryExists(list, n)) return [...list];
  return [...list, n];
}

/** Rename — list me wahi jagah naya naam; naya naam pehle se ho to koi badlav nahi. */
export function renameInList(list: string[], oldName: string, newName: string): string[] {
  const n = newName.trim();
  if (!n || !categoryExists(list, oldName)) return [...list];
  if (!sameCat(oldName, n) && categoryExists(list, n)) return [...list];
  return list.map((c) => (sameCat(c, oldName) ? n : c));
}

/** Delete — list se hata do (products ka faisla cascade se hota hai). */
export const removeFromList = (list: string[], name: string) =>
  list.filter((c) => !sameCat(c, name));

/* ── Products par cascade — data kabhi atakta/gayab nahi ───────────── */

/** Rename ka asar: us category ke saare products naye naam par. */
export function productsAfterRename<T extends { category: string }>(products: T[], oldName: string, newName: string): T[] {
  return products.map((p) => (sameCat(p.category ?? '', oldName) ? { ...p, category: newName.trim() } : p));
}

/** Delete ka asar: us category ke saare products `to` par — ek bhi gayab nahi. */
export function productsAfterMove<T extends { category: string }>(products: T[], from: string, to: string): T[] {
  const target = to.trim() || CATEGORY_FALLBACK;
  return products.map((p) => (sameCat(p.category ?? '', from) ? { ...p, category: target } : p));
}

/** DB par rename cascade — kitne products badle, wo ginati launtata hai. */
export async function applyCategoryRename(oldName: string, newName: string): Promise<number> {
  const all = await db.products.toArray();
  const hits = all.filter((p) => sameCat(p.category ?? '', oldName));
  const now = Date.now();
  await Promise.all(hits.map((p) => db.products.update(p.id, { category: newName.trim(), updatedAt: now })));
  return hits.length;
}

/** DB par delete-move cascade — products `to` par bhejo, ginati launtata hai. */
export async function applyCategoryMove(from: string, to: string): Promise<number> {
  const target = to.trim() || CATEGORY_FALLBACK;
  const all = await db.products.toArray();
  const hits = all.filter((p) => sameCat(p.category ?? '', from));
  const now = Date.now();
  await Promise.all(hits.map((p) => db.products.update(p.id, { category: target, updatedAt: now })));
  return hits.length;
}

/* ── React hook — current system ki managed list + save ────────────── */

export function useManagedCategories(): {
  systemId: SystemId;
  list: string[];
  save: (next: string[]) => void;
} {
  const systemId = useSettings((s) => s.systemId);
  const stored = useSettings((s) => s.categoriesBySystem);
  const setSystemCategories = useSettings((s) => s.setSystemCategories);
  return {
    systemId,
    list: resolveCategories(systemId, stored),
    save: (next: string[]) => setSystemCategories(systemId, next),
  };
}
