import type { Product, Sale } from '@/db/types';

/**
 * ABC analysis + Dead stock — EK hi hisaab. Reports ke Products tab ki
 * ginati se milta-julta item-revenue usool: item revenue =
 * price × qty − line discount, void bills kabhi nahi ginte.
 * ABC: revenue ke hisaab se A (kul revenue ka pehla 80%), B (agla
 * 15%), C (aakhri 5%) — Pareto shreni.
 */

export interface AbcRow {
  id: string; name: string; qty: number; revenue: number; profit: number;
  /** Is item ki apni revenue hissedari (%). */
  ownShare: number;
  /** Yahan tak ki kul hissedari (%) — shreni isi se banti hai. */
  share: number;
  cls: 'A' | 'B' | 'C';
}

export interface AbcClassSum { count: number; revenue: number; pct: number }

export function abcAnalysis(sales: Sale[]): {
  rows: AbcRow[]; totalRevenue: number;
  classes: { A: AbcClassSum; B: AbcClassSum; C: AbcClassSum };
} {
  const m = new Map<string, { name: string; qty: number; revenue: number; profit: number }>();
  for (const x of sales) {
    if (x.status === 'void') continue;
    for (const l of x.lines) {
      const c = m.get(l.productId) || { name: l.name, qty: 0, revenue: 0, profit: 0 };
      c.qty += l.qty;
      c.revenue += l.price * l.qty - (l.discount || 0);
      c.profit += (l.price - l.cost) * l.qty - (l.discount || 0);
      m.set(l.productId, c);
    }
  }
  const arr = [...m].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.revenue - a.revenue);
  const totalRevenue = arr.reduce((t, r) => t + r.revenue, 0);
  const total = totalRevenue || 1;
  let cum = 0;
  const rows: AbcRow[] = arr.map((r) => {
    cum += r.revenue;
    const share = (cum / total) * 100;
    return {
      ...r, share, ownShare: (r.revenue / total) * 100,
      cls: (share <= 80 ? 'A' : share <= 95 ? 'B' : 'C') as AbcRow['cls'],
    };
  });
  const sum = (cls: 'A' | 'B' | 'C'): AbcClassSum => {
    const rs = rows.filter((r) => r.cls === cls);
    const revenue = rs.reduce((t, r) => t + r.revenue, 0);
    return { count: rs.length, revenue, pct: totalRevenue ? (revenue / totalRevenue) * 100 : 0 };
  };
  return { rows, totalRevenue, classes: { A: sum('A'), B: sum('B'), C: sum('C') } };
}

export interface DeadItem {
  product: Product;
  /** Stock me fasa paisa = cost × stock. */
  stuckValue: number;
  /** Aakhri baar kab bika (kabhi nahi bika ho to undefined). */
  lastSoldTs?: number;
}

/** Dead stock: active item, stock pada hai, aur chune hue pichhle
 *  `days` dinon me ek bhi nahi bika. Fasa paisa cost par gina jata
 *  hai — Inventory ki stock-value ginati se wahi usool. */
export function deadStock(
  products: Product[], sales: Sale[], days: number, now = Date.now(),
): { items: DeadItem[]; totalValue: number } {
  const since = now - days * 864e5;
  const soldInWindow = new Set<string>();
  const lastSold = new Map<string, number>();
  for (const x of sales) {
    if (x.status === 'void') continue;
    for (const l of x.lines) {
      if (x.ts > since) soldInWindow.add(l.productId);
      lastSold.set(l.productId, Math.max(lastSold.get(l.productId) ?? 0, x.ts));
    }
  }
  const items = products
    .filter((p) => p.active && p.stock > 0 && !soldInWindow.has(p.id))
    .map((p) => ({ product: p, stuckValue: +(p.cost * p.stock).toFixed(2), lastSoldTs: lastSold.get(p.id) }))
    .sort((a, b) => b.stuckValue - a.stuckValue);
  return { items, totalValue: +items.reduce((t, i) => t + i.stuckValue, 0).toFixed(2) };
}
