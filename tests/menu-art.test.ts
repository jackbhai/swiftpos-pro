import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DOODLE_ART, DOODLE_COUNT, dishDoodleFor, itemComposition, compositionSignature,
  categoryHero, categoryDoodle, signaturePhoto, doodlePatternDataUri, doodleDefsString, doodleSvg,
  TILE_THEMES,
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

describe('Menu art — composition engine', () => {
  it('Butter Chicken ki rachna: curryBowl + makkhan + mirch + bhaap', () => {
    const c = itemComposition({ name: 'Butter Chicken', category: 'Main Course Non-Veg', spiceLevel: 2, foodType: 'nonveg' });
    expect(c.main).toBe('curryBowl');
    expect(c.props).toContain('butter');
    expect(c.props).toContain('chili');
    expect(c.props).toContain('steam');
  });

  it('Paneer Butter Masala ki rachna: paneer + makkhan props', () => {
    const c = itemComposition({ name: 'Paneer Butter Masala', category: 'Main Course Veg', spiceLevel: 1, foodType: 'veg' });
    expect(c.props).toContain('paneer');
    expect(c.props).toContain('butter');
  });

  it('poora 407-item menu: har item ki rachna, lagbhag sab alag, ginati asal', () => {
    const raw = JSON.parse(readFileSync(join(process.cwd(), '..', 'zaffraan-dilli-menu.json'), 'utf8'));
    const rows: DoodleItemLike[] = raw.menu.map((r: any) => ({
      name: r.dish_name,
      category: r.course,
      spiceLevel: r.spice_level ?? 0,
      foodType: r.food_type ?? (r.veg ? 'veg' : 'nonveg'),
    }));
    expect(rows.length).toBeGreaterThanOrEqual(400);
    const sigs = new Set<string>();
    let instances = 0;
    for (const row of rows) {
      const c = itemComposition(row);
      sigs.add(compositionSignature(row));
      instances += 1 + c.props.length + 1; // main + props + sajawat
      expect(DOODLE_ART[c.main]).toBeTruthy();
      for (const p of c.props) expect(DOODLE_ART[p]).toBeTruthy();
    }
    // Har item ki rachna — kul prastutiyan (scene ke andar ke doodle) 1200+
    expect(instances).toBeGreaterThanOrEqual(1200);
    // Rachnaein lagbhag sab alag (props+vyavastha+rang ke sangrah se)
    expect(sigs.size).toBeGreaterThanOrEqual(Math.floor(rows.length * 0.95));
  });

  it('composition ke theme/deco/variant hamesha valid range me (bade hash par bhi)', () => {
    const names = ['Golgappe (6 Pc)', 'Butter Chicken', 'Paneer Butter Masala', 'Masala Chai', 'Zaffraan Spl. Dum Biryani (Handi)', 'Fire Paan', 'Virgin Mint Mojito', 'Tandoori Pomfret (Whole)', 'Chocolate Truffle Pastry', 'Dal Zaffraan (Black Dal)'];
    for (const name of names) {
      const c = itemComposition({ name, category: 'Main Course', spiceLevel: 2 });
      expect(c.theme).toBeGreaterThanOrEqual(0);
      expect(c.theme).toBeLessThan(TILE_THEMES.length);
      expect(['sparkle', 'star', 'heart', 'drop']).toContain(c.deco);
      expect(c.variant).toBeGreaterThanOrEqual(0);
      expect(c.variant).toBeLessThan(4);
    }
  });
});
