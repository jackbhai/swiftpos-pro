import type { Product, Sale, Vendor } from '@/db/types';
import { expiryBuckets } from './calc';

/**
 * Pharmacy depth (Phase E1). All pure functions over the live catalogue /
 * sales lists — pages and POS wire them to the UI.
 *
 * Data reality: a Product row carries ONE batch + ONE expiry (there is no
 * separate lots table). A "batch" of the same medicine is therefore a
 * sibling row with the same name + brand. FEFO below works on that model.
 */

/** Salt / composition of a product: the dedicated field first, then the
 *  legacy import location (pharmacy catalog imports stored it in tags). */
export function saltOf(p: Pick<Product, 'salt' | 'tags'>): string {
  if (p.salt?.trim()) return p.salt.trim();
  const tags = p.tags ?? [];
  const junk = /^(schedule\s*)?[hx]\d?$|^otc$|^veg$|^non-?veg$|^\d+(\.\d+)?\s*(g|kg|ml|l|mg|mcg|iu|tabs?|caps?|pcs?)$/i;
  return tags.find((t) => t && !junk.test(t.trim()))?.trim() ?? '';
}

export const normalizeSalt = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export interface Substitute { product: Product; price: number; marginPct: number; saving: number }

/** Cheaper (and pricier) same-salt alternatives for a product, cheapest
 *  first, with the margin the shop makes on each and the saving versus
 *  the product the customer asked for. */
export function findSubstitutes(products: Product[], product: Product): Substitute[] {
  const salt = normalizeSalt(saltOf(product));
  if (!salt) return [];
  return products
    .filter((p) => p.id !== product.id && p.active && normalizeSalt(saltOf(p)) === salt)
    .map((p) => ({
      product: p,
      price: p.price,
      marginPct: p.price > 0 ? +(((p.price - p.cost) / p.price) * 100).toFixed(1) : 0,
      saving: +(product.price - p.price).toFixed(2),
    }))
    .sort((a, b) => a.price - b.price);
}

/** Products whose salt matches the query (POS salt search). */
export function searchBySalt(products: Product[], query: string): Product[] {
  const q = normalizeSalt(query);
  if (!q) return [];
  return products.filter((p) => p.active && normalizeSalt(saltOf(p)).includes(q));
}

export interface FefoPick { pick: Product; siblings: number; isBatchPick: boolean }

/**
 * FEFO (first-expiry-first-out): among the batch rows of one medicine
 * (same name + brand), the row to bill from is the in-stock one expiring
 * soonest. Already-expired rows are never picked while a fresh batch
 * exists. Returns the product itself when it has no batch siblings.
 */
export function fefoPick(products: Product[], product: Product): FefoPick {
  const key = (p: Product) => `${p.name.trim().toLowerCase()}|${(p.brand ?? '').trim().toLowerCase()}`;
  const sibs = products.filter((p) => p.active && key(p) === key(product));
  if (sibs.length <= 1) return { pick: product, siblings: sibs.length, isBatchPick: false };
  const today = new Date().toISOString().slice(0, 10);
  const sellable = sibs
    .filter((p) => !p.trackStock || p.stock > 0)
    .sort((a, b) => (a.expiry ?? '9999-12-31').localeCompare(b.expiry ?? '9999-12-31'));
  const fresh = sellable.filter((p) => !p.expiry || p.expiry >= today);
  const pick = (fresh[0] ?? sellable[0] ?? product);
  return { pick, siblings: sibs.length, isBatchPick: pick.id !== product.id };
}

export interface DoctorStat { doctor: string; bills: number; revenue: number; lastTs: number }

/** Sales aggregated by the prescribing doctor (bill-scope capture). */
export function doctorSales(sales: Sale[]): DoctorStat[] {
  const m = new Map<string, DoctorStat>();
  for (const x of sales) {
    if (x.status === 'void') continue;
    const d = String(x.meta?.doctor ?? '').trim();
    if (!d) continue;
    const r = m.get(d.toLowerCase()) ?? { doctor: d, bills: 0, revenue: 0, lastTs: 0 };
    r.bills += 1; r.revenue += x.total; r.lastTs = Math.max(r.lastTs, x.ts);
    m.set(d.toLowerCase(), r);
  }
  return [...m.values()].sort((a, b) => b.revenue - a.revenue);
}

export interface ExpiryReturnGroup {
  vendorId: string; vendorName: string;
  items: { product: Product; qty: number; value: number }[];
  totalValue: number; totalQty: number;
}

/** Near-expiry + expired stock with units on hand, grouped by the
 *  distributor it came from — the distributor return / credit-note memo. */
export function expiryReturnList(products: Product[], vendors: Vendor[], alertDays = 30): ExpiryReturnGroup[] {
  const { attention } = expiryBuckets(products, alertDays);
  const byVendor = new Map<string, ExpiryReturnGroup>();
  for (const p of attention) {
    if (!(p.stock > 0)) continue;
    const vid = p.vendorId ?? '';
    const g = byVendor.get(vid) ?? {
      vendorId: vid,
      vendorName: vendors.find((v) => v.id === vid)?.name ?? (vid ? 'Unknown vendor' : 'No vendor recorded'),
      items: [], totalValue: 0, totalQty: 0,
    };
    const value = +(p.cost * p.stock).toFixed(2);
    g.items.push({ product: p, qty: p.stock, value });
    g.totalValue = +(g.totalValue + value).toFixed(2);
    g.totalQty += p.stock;
    byVendor.set(vid, g);
  }
  return [...byVendor.values()].sort((a, b) => b.totalValue - a.totalValue);
}

export interface RefillDue {
  customerId: string; customerName: string; phone: string;
  productId: string; productName: string;
  lastSaleTs: number; daysSupply: number; dueTs: number; overdueDays: number;
}

/**
 * Chronic-refill radar: for every customer + medicine, the last sale's
 * date plus the days that supply lasts (line capture `daysSupply` wins,
 * else the product's default) gives the refill date. Returns the ones
 * due within `withinDays` (overdue included), soonest first.
 */
export function refillReminders(
  sales: Sale[], products: Product[], now = Date.now(), withinDays = 7,
): RefillDue[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const latest = new Map<string, RefillDue>();
  for (const x of sales) {
    if (x.status === 'void' || !x.customerId) continue;
    for (const l of x.lines) {
      const days = +(l.meta?.daysSupply ?? '') || byId.get(l.productId)?.daysSupply || 0;
      if (!(days > 0)) continue;
      const key = `${x.customerId}|${l.productId}`;
      const prev = latest.get(key);
      if (prev && prev.lastSaleTs >= x.ts) continue;
      latest.set(key, {
        customerId: x.customerId, customerName: x.customerName ?? 'Customer', phone: '',
        productId: l.productId, productName: l.name,
        lastSaleTs: x.ts, daysSupply: days,
        dueTs: x.ts + days * 864e5, overdueDays: 0,
      });
    }
  }
  const horizon = now + withinDays * 864e5;
  return [...latest.values()]
    .filter((r) => r.dueTs <= horizon)
    .map((r) => ({ ...r, overdueDays: Math.max(0, Math.floor((now - r.dueTs) / 864e5)) }))
    .sort((a, b) => a.dueTs - b.dueTs);
}

/** Ready-to-send refill WhatsApp text for one due entry. */
export function refillMessage(r: RefillDue, shopName: string): string {
  const when = r.overdueDays > 0 ? `${r.overdueDays} din pehle khatm ho gayi hogi` : 'jald hi khatm hone wali hai';
  return `Namaste ${r.customerName}, ${shopName} se reminder: aapki ${r.productName} ${when}. Refill chahiye to reply kar dijiye, hum ready rakh denge. Dhanyavaad!`;
}
