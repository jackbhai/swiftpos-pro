import { describe, it, expect } from 'vitest';
import { dishUnitCost, dishFoodCosts, channelProfit } from '../src/lib/foodcost';
import type { Product, Recipe, Sale } from '../src/db/types';

const prod = (id: string, cost: number, price = 0): Product => ({ id, name: id, cost, price } as Product);
const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', productId: 'dish', productName: 'Paneer Butter Masala', yield: 2,
  items: [{ productId: 'paneer', name: 'Paneer', qty: 1, unit: 'kg' }, { productId: 'butter', name: 'Butter', qty: 0.5, unit: 'kg' }],
  labourCost: 20, createdAt: 0, ...over,
} as Recipe);

describe('food cost %', () => {
  const byId = new Map([prod('paneer', 300), prod('butter', 200), prod('dish', 0, 400)].map((p) => [p.id, p]));
  it('unit cost divides the batch cost by yield and adds labour', () => {
    expect(dishUnitCost(recipe(), byId)).toBe((300 + 100 + 20) / 2);
  });
  it('flags dishes above the threshold', () => {
    const arr = [...byId.values()];
    const rows = dishFoodCosts([recipe()], arr, 35);
    expect(rows[0].foodCostPct).toBeCloseTo(52.5);
    expect(rows[0].over).toBe(true);
    expect(dishFoodCosts([recipe()], arr, 60)[0].over).toBe(false);
  });
});

describe('channel profit', () => {
  const sale = (channel: string, total: number, profit: number, over: Partial<Sale> = {}): Sale => ({
    id: 's' + channel + total, ts: 1, channel, total, profit, status: 'completed', lines: [], ...over,
  } as unknown as Sale);
  it('deducts the configured commission only from delivery/online channels', () => {
    const rows = channelProfit([
      sale('counter', 1000, 400),
      sale('delivery', 2000, 800),
      sale('online', 500, 200),
      sale('delivery', 999, 999, { status: 'void' }),
    ], { delivery: 20, online: 10 });
    const dine = rows.find((r) => r.channel === 'counter')!;
    const del = rows.find((r) => r.channel === 'delivery')!;
    const onl = rows.find((r) => r.channel === 'online')!;
    expect(dine).toMatchObject({ revenue: 1000, commission: 0, net: 400 });
    expect(del).toMatchObject({ revenue: 2000, commission: 400, net: 400 });
    expect(onl).toMatchObject({ revenue: 500, commission: 50, net: 150 });
  });
  it('missing channel falls back to counter', () => {
    const rows = channelProfit([sale(undefined as any, 100, 40)], { delivery: 20, online: 10 });
    expect(rows.find((r) => r.channel === 'counter')!.revenue).toBe(100);
  });
});
