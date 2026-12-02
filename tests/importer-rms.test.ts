/**
 * Importer upgrade (menu JSON v2) ke tests — RMS fields ab tags ki jagah
 * Product ke asal fields me import hote hain: foodType (veg/nonveg/egg),
 * station, prepMins, spiceLevel, chefSpecial, naam-wale variants
 * (250 ml / 500 ml / 1 Ltr, 1/2/3 Scoop) aur addons. Purani v1 file aur
 * aam generic rows par peeche-compatible bartav bhi yahin band hai.
 * Pushti asal importData() ko fake-indexeddb par chala kar hoti hai,
 * asal Zaffraan Dilli v2 file ke saath.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { db } from '../src/db/db';
import { importData, mapProduct, defaultImportOptions } from '../src/lib/importer';

// Canonical file ~/workspace/zaffraan-dilli-menu.json ki hu-ba-hu copy
// (repo ke bahar wali file CI me nahi milti, isliye fixture repo me hai).
const menuV2 = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/zaffraan-dilli-menu.json'), 'utf8'));

const EGG_NAMES = ['Egg Pakora', 'Masala Boiled Egg', 'Egg Fried Rice', 'Egg Curry', 'Anda Masala', 'Egg Biryani'];

beforeEach(async () => { await db.products.clear(); });

describe('Zaffraan Dilli menu v2 — asal importData pushti', () => {
  it('407 items import hote hain, foodType teeno roop asal field me', async () => {
    const res = await importData(menuV2, { ...defaultImportOptions(), mode: 'replace' });
    expect(res.inserted).toBe(407);
    const all = await db.products.toArray();
    expect(all).toHaveLength(407);
    const by = (t: string) => all.filter((p) => p.foodType === t);
    expect(by('veg')).toHaveLength(296);
    expect(by('nonveg')).toHaveLength(105);
    expect(by('egg').map((p) => p.name).sort()).toEqual([...EGG_NAMES].sort());
  });

  it('station, prepMins aur spiceLevel har item par asal field me aate hain', async () => {
    await importData(menuV2, { ...defaultImportOptions(), mode: 'replace' });
    const all = await db.products.toArray();
    expect(all.every((p) => !!p.station)).toBe(true);
    expect(all.every((p) => typeof p.prepMins === 'number' && p.prepMins! > 0)).toBe(true);
    expect(all.every((p) => p.spiceLevel !== undefined && p.spiceLevel >= 0 && p.spiceLevel <= 3)).toBe(true);
    const bc = all.find((p) => p.name === 'Butter Chicken')!;
    expect(bc.station).toBe('Kitchen');
    expect(bc.prepMins).toBe(18);
    expect(bc.chefSpecial).toBe(true);
  });

  it('chefSpecial ginati aur addons asal addons field me', async () => {
    await importData(menuV2, { ...defaultImportOptions(), mode: 'replace' });
    const all = await db.products.toArray();
    expect(all.filter((p) => p.chefSpecial)).toHaveLength(18);
    expect(all.filter((p) => (p.addons || []).length > 0)).toHaveLength(351);
    const bc = all.find((p) => p.name === 'Butter Chicken')!;
    expect(bc.addons!.map((a) => [a.name, a.price])).toEqual([
      ['Extra Butter', 40], ['Extra Gravy', 80], ['Extra Chicken Piece', 150],
    ]);
    expect(bc.addons!.every((a) => !!a.id)).toBe(true);
  });

  it('beverages par 3-size variants, ice cream par scoop variants, Half/Full barkarar', async () => {
    await importData(menuV2, { ...defaultImportOptions(), mode: 'replace' });
    const all = await db.products.toArray();
    const byName = (n: string) => all.find((p) => p.name === n)!;
    expect(byName('Virgin Mint Mojito').variants).toEqual([
      { name: '250 ml', price: 135, stock: 9999 },
      { name: '500 ml', price: 195, stock: 9999 },
      { name: '1 Ltr', price: 350, stock: 9999 },
    ]);
    expect(byName('Vanilla Bean Ice Cream').variants!.map((v) => [v.name, v.price])).toEqual([
      ['1 Scoop', 145], ['2 Scoop', 275], ['3 Scoop', 390],
    ]);
    // Sundae fixed — koi variant nahi
    expect(byName('Tutti Frutti Sundae').variants).toBeUndefined();
    // Half/Full purana raasta bhi saath chalta hai, dohre naam nahi bante
    expect(byName('Butter Chicken').variants!.map((v) => v.name)).toEqual(['Half', 'Full']);
    const sized = all.filter((p) => (p.variants || []).some((v) => v.name === '1 Ltr'));
    expect(sized).toHaveLength(44);
    const scooped = all.filter((p) => (p.variants || []).some((v) => v.name === '3 Scoop'));
    expect(scooped).toHaveLength(10);
  });
});

describe('Purani v1 file — peeche-compatible (kuch tootta nahi)', () => {
  const v1 = {
    app: 'SwiftPOS Pro', format: 'restaurant-menu-v1', shop_type: 'restaurant', system: 'rms',
    shop_name: 'Purana Dhaba', count: 3,
    menu: [
      { dish_name: 'Butter Chicken', course: 'Main Course', unit: 'plate', price: 545, half_price: 315, veg: false, kitchen_station: 'Kitchen', prep_minutes: 18, gst: 5, stock: 9999, spice_level: 1 },
      { dish_name: 'Cold Coffee', course: 'Beverages', unit: 'glass', price: 195, price_large: 345, veg: true, kitchen_station: 'Beverage Counter', prep_minutes: 5, gst: 5, stock: 9999, spice_level: 0 },
      { dish_name: 'Dal Tadka', course: 'Main Course', unit: 'bowl', price: 240, veg: true, kitchen_station: 'Kitchen', prep_minutes: 12, gst: 5, stock: 9999, spice_level: 2 },
    ],
  };

  it('v1 rows: veg flag se foodType, station/prep asal field me, Half/Full + Regular/Large variants', async () => {
    const res = await importData(v1, { ...defaultImportOptions(), mode: 'replace' });
    expect(res.inserted).toBe(3);
    const all = await db.products.toArray();
    const bc = all.find((p) => p.name === 'Butter Chicken')!;
    expect(bc.foodType).toBe('nonveg');
    expect(bc.station).toBe('Kitchen');
    expect(bc.prepMins).toBe(18);
    expect(bc.spiceLevel).toBe(1);
    expect(bc.variants!.map((v) => [v.name, v.price])).toEqual([['Half', 315], ['Full', 545]]);
    const cc = all.find((p) => p.name === 'Cold Coffee')!;
    expect(cc.foodType).toBe('veg');
    expect(cc.variants!.map((v) => v.name)).toEqual(['Regular', 'Large']);
    expect(all.find((p) => p.name === 'Dal Tadka')!.chefSpecial).toBeUndefined();
  });
});

describe('Generic rows — naye fields sirf tab, jab row me hon', () => {
  it('food_type / variants / addons (string roop) wali aam row bhi asal fields leti hai', () => {
    const p = mapProduct({
      name: 'Anda Curry Special', price: 220, food_type: 'egg', station: 'Tawa',
      variants: [{ name: 'Half', price: 130 }, { name: 'Full', price: 220 }],
      addons: 'Extra Shot, Oat Milk',
    }, defaultImportOptions(), 0);
    expect(p.foodType).toBe('egg');
    expect(p.station).toBe('Tawa');
    expect(p.variants!.map((v) => v.name)).toEqual(['Half', 'Full']);
    expect(p.addons!.map((a) => [a.name, a.price])).toEqual([['Extra Shot', 0], ['Oat Milk', 0]]);
  });

  it('bina in fields wali kirana row par koi RMS field nahi lagta', () => {
    const p = mapProduct({ name: 'Aata 10kg', price: 420, stock: 30 }, defaultImportOptions(), 0);
    expect(p.foodType).toBeUndefined();
    expect(p.station).toBeUndefined();
    expect(p.prepMins).toBeUndefined();
    expect(p.variants).toBeUndefined();
    expect(p.addons).toBeUndefined();
  });
});
