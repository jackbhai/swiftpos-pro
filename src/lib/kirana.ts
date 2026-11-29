import type { Customer, Product, PurchaseOrder, Subscription } from '@/db/types';

/**
 * Kirana depth (Phase E2): khata credit limits, supplier rate memory,
 * the monthly ration indent, and weigh-scale PLU label codes.
 * All pure functions — pages wire them to Dexie data.
 */

/* ---------------- Khata credit limit ---------------- */

export interface CreditCheck {
  limit: number;          // 0 = no limit set
  current: number;        // outstanding due right now
  adding: number;         // credit this bill would add
  projected: number;      // current + adding
  exceeds: boolean;
  headroom: number;       // limit - projected (negative when over)
}

export function creditCheck(customer: Pick<Customer, 'credit' | 'creditLimit'> | undefined, adding: number): CreditCheck {
  const limit = customer?.creditLimit ?? 0;
  const current = Math.max(0, customer?.credit ?? 0);
  const projected = +(current + Math.max(0, adding)).toFixed(2);
  return {
    limit, current, adding: Math.max(0, adding), projected,
    exceeds: limit > 0 && projected > limit,
    headroom: limit > 0 ? +(limit - projected).toFixed(2) : Infinity,
  };
}

/* ---------------- Supplier rate memory ---------------- */

export interface PurchaseInfo {
  lastCost: number; lastVendor: string; lastTs: number; lastPoNo: string;
  cheapestCost: number; cheapestVendor: string; cheapestTs: number;
  times: number;
}

/** What the purchase history says about one product: the most recent
 *  rate paid (from received POs) and the cheapest rate ever, per vendor. */
export function purchaseHistory(pos: PurchaseOrder[], productId: string): PurchaseInfo | null {
  let last: PurchaseInfo | null = null;
  for (const po of pos) {
    if (po.status !== 'received' && po.status !== 'partial') continue;
    for (const it of po.items) {
      if (it.productId !== productId || !(it.cost > 0)) continue;
      if ((po.status === 'partial' || po.status === 'received') && it.received === 0 && po.status === 'partial') continue;
      const ts = po.receivedAt ?? po.createdAt;
      if (!last) {
        last = {
          lastCost: it.cost, lastVendor: po.vendorName, lastTs: ts, lastPoNo: po.poNo,
          cheapestCost: it.cost, cheapestVendor: po.vendorName, cheapestTs: ts, times: 1,
        };
      } else {
        last.times += 1;
        if (ts >= last.lastTs) { last.lastCost = it.cost; last.lastVendor = po.vendorName; last.lastTs = ts; last.lastPoNo = po.poNo; }
        if (it.cost < last.cheapestCost) { last.cheapestCost = it.cost; last.cheapestVendor = po.vendorName; last.cheapestTs = ts; }
      }
    }
  }
  return last;
}

/* ---------------- Monthly ration indent ---------------- */

export interface IndentLine { productId: string; name: string; unit: string; totalQty: number; customers: number; estValue: number }
export interface RationIndent { lines: IndentLine[]; plans: number; totalValue: number }

/** This month's combined shopping list across all active monthly
 *  subscriptions — what the kirana owner must stock / order in bulk. */
export function rationIndent(subs: Subscription[]): RationIndent {
  const monthly = subs.filter((x) => x.active && x.every === 'month');
  const m = new Map<string, IndentLine>();
  for (const sub of monthly) {
    const seen = new Set<string>();
    for (const l of sub.lines) {
      const r = m.get(l.productId) ?? { productId: l.productId, name: l.name, unit: l.unit, totalQty: 0, customers: 0, estValue: 0 };
      r.totalQty = +(r.totalQty + l.qty).toFixed(3);
      r.estValue = +(r.estValue + (l.price * l.qty - (l.discount || 0))).toFixed(2);
      if (!seen.has(l.productId)) { r.customers += 1; seen.add(l.productId); }
      m.set(l.productId, r);
    }
  }
  const lines = [...m.values()].sort((a, b) => b.estValue - a.estValue);
  return { lines, plans: monthly.length, totalValue: +lines.reduce((t, l) => t + l.estValue, 0).toFixed(2) };
}

/* ---------------- Weigh-scale PLU labels ----------------
 * Loose items (atta, cheeni, mithai) get a shelf label whose barcode is
 * an EAN-13 in the classic weigh-scale layout:
 *   "21" + 5-digit PLU + 5-digit weight in grams + check digit.
 * Weight 00000 means "weigh at the counter" — the POS prompts for the
 * weight when such a code is scanned. A code printed after weighing can
 * carry the real grams instead. */

export function pluForProduct(p: Pick<Product, 'id' | 'sku' | 'barcode'>): string {
  const fromSku = (p.sku || '').replace(/\D/g, '');
  if (fromSku) return fromSku.slice(-5).padStart(5, '0');
  const fromBarcode = (p.barcode || '').replace(/\D/g, '');
  if (fromBarcode) return fromBarcode.slice(-5).padStart(5, '0');
  let h = 0;
  for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) % 100000;
  return String(h).padStart(5, '0');
}

export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += (+first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

export function buildWeighCode(plu: string, weightGrams = 0): string {
  const body = '21' + plu.padStart(5, '0').slice(-5) + String(Math.max(0, Math.min(99999, Math.round(weightGrams)))).padStart(5, '0');
  return body + ean13CheckDigit(body);
}

export interface WeighCode { plu: string; weightGrams: number }

export function parseWeighCode(code: string): WeighCode | null {
  const c = (code || '').replace(/\D/g, '');
  if (c.length !== 13 || !c.startsWith('21')) return null;
  if (ean13CheckDigit(c.slice(0, 12)) !== +c[12]) return null;
  return { plu: c.slice(2, 7), weightGrams: +c.slice(7, 12) };
}

/** Find the loose product a scanned weigh code belongs to. */
export function productForWeighCode(products: Product[], code: string): { product: Product; weightGrams: number } | null {
  const w = parseWeighCode(code);
  if (!w) return null;
  const p = products.find((x) => x.active && pluForProduct(x) === w.plu);
  return p ? { product: p, weightGrams: w.weightGrams } : null;
}
