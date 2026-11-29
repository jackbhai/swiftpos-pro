import type { Product, Recipe, Sale, StockLog, WriteOff } from '@/db/types';

/**
 * Restaurant variance (Phase I) — "hona kitna chahiye tha, gaya kitna".
 *
 * Theoretical: recipes × biki hui dishes — har ingredient kitna lagna
 * chahiye tha.
 * Actual: asal me kitna gaya = production runs me laga (stockLogs,
 * ref 'PROD-*', type 'transfer') + wastage/write-off entries.
 * Variance % = (actual − theoretical) / theoretical × 100. Zyada
 * actual = chori, galat portion ya bina-likhi khapat ka ishara.
 */

export interface VarianceRow {
  productId: string; name: string; unit: string;
  theoretical: number; actual: number; variance: number; variancePct: number;
  over: boolean; costImpact: number;
}

export function varianceReport(
  recipes: Recipe[], sales: Sale[], stockLogs: StockLog[], writeOffs: WriteOff[],
  products: Product[], from: number, to: number, thresholdPct = 20,
): VarianceRow[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const recipeByDish = new Map(recipes.map((r) => [r.productId, r]));

  // Theoretical — dishes sold in the period × recipe quantities.
  const theoretical = new Map<string, number>();
  for (const x of sales) {
    if (x.status === 'void' || x.ts < from || x.ts > to) continue;
    for (const l of x.lines) {
      const r = recipeByDish.get(l.productId);
      if (!r) continue;
      const perDish = 1 / Math.max(1, r.yield);
      for (const it of r.items) {
        theoretical.set(it.productId, (theoretical.get(it.productId) ?? 0) + it.qty * perDish * l.qty);
      }
    }
  }

  // Actual — production consumption + wastage in the period.
  const actual = new Map<string, number>();
  for (const log of stockLogs) {
    if (log.ts < from || log.ts > to) continue;
    if (log.type === 'transfer' && String(log.ref ?? '').startsWith('PROD-')) {
      actual.set(log.productId, (actual.get(log.productId) ?? 0) + Math.abs(log.qty));
    }
  }
  for (const w of writeOffs) {
    if (w.ts < from || w.ts > to) continue;
    actual.set(w.productId, (actual.get(w.productId) ?? 0) + w.qty);
  }

  const ids = new Set([...theoretical.keys(), ...actual.keys()]);
  const rows: VarianceRow[] = [];
  for (const id of ids) {
    const p = byId.get(id);
    const th = +(theoretical.get(id) ?? 0).toFixed(3);
    const ac = +(actual.get(id) ?? 0).toFixed(3);
    if (th <= 0 && ac <= 0) continue;
    const variance = +(ac - th).toFixed(3);
    const pct = th > 0 ? +((variance / th) * 100).toFixed(1) : (ac > 0 ? 100 : 0);
    rows.push({
      productId: id, name: p?.name ?? id, unit: p?.unit ?? '',
      theoretical: th, actual: ac, variance, variancePct: pct,
      over: pct > thresholdPct,
      costImpact: +(variance * (p?.cost ?? 0)).toFixed(2),
    });
  }
  return rows.sort((a, b) => Math.abs(b.costImpact) - Math.abs(a.costImpact));
}
