import type { Product, Recipe, Sale } from '@/db/types';

/**
 * Restaurant / cafe depth (Phase E5): recipe-driven food-cost % per dish
 * and per-channel profitability with estimated aggregator commissions.
 */

/** Ingredient + labour cost of ONE unit of a dish, from its recipe. */
export function dishUnitCost(recipe: Recipe, productById: Map<string, Product>): number {
  const ingredients = recipe.items.reduce((t, it) => t + (productById.get(it.productId)?.cost ?? 0) * it.qty, 0);
  return +(((ingredients + (recipe.labourCost || 0)) / Math.max(1, recipe.yield)).toFixed(2));
}

export interface DishCost { productId: string; name: string; price: number; unitCost: number; foodCostPct: number; over: boolean }

/** Food-cost % for every dish that has both a recipe and a price. */
export function dishFoodCosts(
  recipes: Recipe[], products: Product[], thresholdPct: number,
): DishCost[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const out: DishCost[] = [];
  for (const r of recipes) {
    const dish = byId.get(r.productId);
    if (!dish || !(dish.price > 0)) continue;
    const unitCost = dishUnitCost(r, byId);
    const pct = +((unitCost / dish.price) * 100).toFixed(1);
    out.push({ productId: dish.id, name: dish.name, price: dish.price, unitCost, foodCostPct: pct, over: pct > thresholdPct });
  }
  return out.sort((a, b) => b.foodCostPct - a.foodCostPct);
}

export type ChannelId = 'counter' | 'takeaway' | 'delivery' | 'online';

export interface ChannelRow {
  channel: ChannelId; bills: number; revenue: number; grossProfit: number;
  commissionPct: number; commission: number; net: number;
}

/** Revenue and estimated net per sales channel. Delivery / online lose
 *  the platform commission configured in settings; counter / takeaway
 *  keep everything. Legacy sales without a channel count as counter. */
export function channelProfit(
  sales: Sale[], commissions: { delivery: number; online: number },
): ChannelRow[] {
  const pctFor = (ch: ChannelId) => (ch === 'delivery' ? commissions.delivery : ch === 'online' ? commissions.online : 0);
  const m = new Map<ChannelId, ChannelRow>();
  for (const ch of ['counter', 'takeaway', 'delivery', 'online'] as ChannelId[]) {
    m.set(ch, { channel: ch, bills: 0, revenue: 0, grossProfit: 0, commissionPct: pctFor(ch), commission: 0, net: 0 });
  }
  for (const x of sales) {
    if (x.status === 'void') continue;
    const ch = (x.channel ?? 'counter') as ChannelId;
    const r = m.get(ch) ?? m.get('counter')!;
    r.bills += 1; r.revenue += x.total; r.grossProfit += x.profit;
  }
  for (const r of m.values()) {
    r.commission = +((r.revenue * r.commissionPct) / 100).toFixed(2);
    r.revenue = +r.revenue.toFixed(2);
    r.grossProfit = +r.grossProfit.toFixed(2);
    r.net = +(r.grossProfit - r.commission).toFixed(2);
  }
  return [...m.values()];
}
