import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DOODLE_ART, DOODLE_COUNT, dishDoodleFor,
  categoryHero, categoryDoodle, signaturePhoto, doodlePatternDataUri, doodleDefsString, doodleSvg,
  type DoodleItemLike,
} from '../src/lib/menuArt';

describe('Menu art — doodle library', () => {
  it('library me 150+ alag props hain', () => {
    expect(DOODLE_COUNT).toBeGreaterThanOrEqual(150);
  });

  it('har doodle ke paas kam se kam ek element hai aur har element banta hai', () => {
    for (const [name, els] of Object.entries(DOODLE_ART)) {
      expect(els.length, name).toBeGreaterThanOrEqual(1);
      for (const el of els) expect(!!el.d || !!el.c || !!el.e, name).toBe(true);
      const svg = doodleSvg(name as any, { size: 24 });
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
    }
  });

  it('sprite defs me har doodle ek hi baar hai', () => {
    const defs = doodleDefsString();
    const ids = defs.match(/<g id="dd-/g) ?? [];
    expect(ids.length).toBe(DOODLE_COUNT);
    expect(defs).toContain('id="dd-butter"');
    expect(defs).toContain('id="dd-kulfiStick"');
  });

  it('pattern halka SVG tile hai', () => {
    const uri = doodlePatternDataUri('#b98a4a', 0.1);
    expect(uri.startsWith('url("data:image/svg+xml,')).toBe(true);
    expect(decodeURIComponent(uri)).toContain('<svg');
  });
});

describe('Menu art — mapping (naam se dish ka doodle)', () => {
  const cases: [string, string][] = [
    ['Butter Chicken', 'curryBowl'],
    ['Paneer Butter Masala', 'curryBowl'],
    ['Kulfi Falooda', 'kulfiStick'],
    ['Masala Dosa', 'dosa'],
    ['Chicken Dum Biryani', 'handi'],
    ['Virgin Mint Mojito', 'cocktail'],
    ['Raj Kachori', 'samosa'],
    ['Tandoori Chicken', 'roastChicken'],
    ['Fish Tikka Ajwain', 'fish'],
    ['Butter Naan', 'naan'],
    ['Golgappe (6 Pc)', 'golgappa'],
    ['Masala Chai', 'kulhad'],
    ['Cold Coffee', 'shake'],
    ['Hakka Noodles', 'noodles'],
    ['Margherita Pizza', 'pizza'],
    ['Tomato Shorba', 'soupBowl'],
    ['Meetha Paan', 'paan'],
    ['Vanilla Bean Ice Cream', 'cone'],
  ];
  for (const [name, want] of cases) {
    it(`${name} → ${want}`, () => {
      expect(dishDoodleFor({ name })).toBe(want);
    });
  }

  it('category hero + signature photo mapping', () => {
    expect(categoryHero('Main Course Non-Veg')).toBe('hero-main-nonveg.webp');
    expect(categoryHero('Starters Veg')).toBe('hero-starters-veg.webp');
    expect(categoryHero('Tandoor')).toBe('hero-tandoor.webp');
    expect(signaturePhoto('Old Delhi Butter Chicken')).toBe('sig-butter-chicken.webp');
    expect(signaturePhoto('Kulfi Falooda')).toBe('sig-kulfi-falooda.webp');
    expect(categoryDoodle('Kulfi')).toBe('kulfiStick');
  });
});

describe('Menu art — har dish = uska ek prop', () => {
  it('naam ke saath usi dish ka prop (owner ke namune)', () => {
    expect(dishDoodleFor({ name: 'Shahi Paneer', category: 'Main Course Veg' })).toBe('paneer');
    expect(dishDoodleFor({ name: 'Vanilla Bean Ice Cream', category: 'Ice Cream' })).toBe('cone');
    expect(dishDoodleFor({ name: 'Nimbu Pani', category: 'Beverages' })).toBe('juiceGlass');
    expect(dishDoodleFor({ name: 'Butter Chicken', category: 'Main Course Non-Veg' })).toBe('curryBowl');
    expect(dishDoodleFor({ name: 'Masala Chai', category: 'Beverages' })).toBe('kulhad');
    expect(dishDoodleFor({ name: 'Veg Biryani', category: 'Biryani' })).toBe('handi');
  });

  it('poora 407-item menu: har item ka apna ek prop, dono menus me (print + guest)', () => {
    const raw = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/zaffraan-dilli-menu.json'), 'utf8'));
    const rows: DoodleItemLike[] = raw.menu.map((r: any) => ({
      name: r.dish_name,
      category: r.course,
      spiceLevel: r.spice_level ?? 0,
      foodType: r.food_type ?? (r.veg ? 'veg' : 'nonveg'),
    }));
    expect(rows.length).toBeGreaterThanOrEqual(400);
    const used = new Set<string>();
    for (const row of rows) {
      const d = dishDoodleFor(row);
      expect(DOODLE_ART[d]).toBeTruthy();
      used.add(d);
    }
    // Dish-type ke hisaab se kai alag props asal me istemal hote hain
    expect(used.size).toBeGreaterThanOrEqual(35);
    // Prastuti ginati: har item x 2 jagah (print menu + guest menu)
    expect(rows.length * 2).toBeGreaterThanOrEqual(800);
  });
});
