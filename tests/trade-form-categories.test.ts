/**
 * Trade-aware Product Form + POS scope + Category Manager ke tests.
 * Owner ki teen shikayatein (2026-12-01):
 *  1. Mithai wale ko brand/barcode/SKU/HSN/supplier/salt kyun dikhta hai —
 *     form har trade ke hisaab se core / trade / "Aur details" me bata.
 *  2. Inventory me 109 items, billing par sirf 8 — POS ka default scope
 *     mode-catalogue tak seemit tha; ab default SAB active items.
 *  3. Categories par poora control — pre-loaded list, create/rename/delete,
 *     rename par products saath, delete par products kabhi gayab nahi.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/db/db';
import {
  PRODUCT_FORM_FIELDS, PRODUCT_FORM_CORE, productFormLayout, productFieldLabel,
  fieldHasValue, filledMoreFields, displayBrand, scheduleTagOf, withScheduleTag,
  type ProductFormField,
} from '../src/lib/productFormFields';
import { scheduleOf } from '../src/lib/pharmacy';
import { vendorLicenceApplies } from '../src/lib/pharmacy';
import { sortModeFirst, posModeOnlyKey, modeTag } from '../src/lib/modeCatalog';
import {
  SYSTEM_CATEGORY_DEFAULTS, defaultCategories, resolveCategories, categoryExists,
  addToList, renameInList, removeFromList, productsAfterRename, productsAfterMove,
  applyCategoryRename, applyCategoryMove, CATEGORY_FALLBACK,
} from '../src/lib/categoryCatalog';
import { SYSTEMS, type SystemId } from '../src/lib/systems';
import type { Product } from '../src/db/types';

const prod = (over: Partial<Product> = {}): Product => ({
  id: 'p1', name: 'Item', sku: '', category: 'General', unit: 'pc', cost: 10, price: 20,
  stock: 5, lowStock: 10, gst: 5, active: true, trackStock: true, createdAt: 1, updatedAt: 1, ...over,
} as Product);

/* ── 1. Trade-aware form layout ────────────────────────────────────── */

describe('product form layout — har system', () => {
  it('saare 11 systems: core ek jaisa, koi field do jagah nahi, kuch gayab nahi', () => {
    for (const sys of SYSTEMS) {
      const l = productFormLayout(sys.id);
      expect(l.core, sys.id).toEqual(PRODUCT_FORM_CORE);
      const all = [...l.core, ...l.trade, ...l.more];
      expect(new Set(all).size, `${sys.id} duplicate`).toBe(all.length);
      const expected = PRODUCT_FORM_FIELDS.filter((f) => f !== 'schedule' || sys.id === 'pharmacy');
      expect(new Set(all), `${sys.id} coverage`).toEqual(new Set(expected));
    }
  });

  it('mithai (sweets): brand/barcode/SKU/HSN/supplier/salt saamne NAHI — band dibbe me', () => {
    const l = productFormLayout('sweets');
    const upfront = [...l.core, ...l.trade];
    for (const f of ['brand', 'barcode', 'sku', 'hsn', 'vendor', 'salt'] as ProductFormField[]) {
      expect(upfront, f).not.toContain(f);
      expect(l.more, f).toContain(f);
    }
    // mithai ke matlab ke: station + batch/expiry khule hue
    expect(l.trade).toEqual(expect.arrayContaining(['station', 'batch', 'expiry']));
  });

  it('pharmacy: salt/schedule/batch/expiry khule trade me; brand dibbe me', () => {
    const l = productFormLayout('pharmacy');
    for (const f of ['salt', 'schedule', 'batch', 'expiry', 'daysSupply'] as ProductFormField[]) {
      expect(l.trade, f).toContain(f);
    }
    expect(l.more).toContain('brand');
    expect(l.more).not.toContain('schedule');
  });

  it('kirana: barcode/SKU/brand/supplier trade me; salt dibbe me', () => {
    const l = productFormLayout('kirana');
    for (const f of ['brand', 'barcode', 'sku', 'vendor'] as ProductFormField[]) {
      expect(l.trade, f).toContain(f);
    }
    expect(l.more).toContain('salt');
  });

  it('electronics: brand + warranty trade me', () => {
    const l = productFormLayout('electronics');
    expect(l.trade).toContain('brand');
    expect(l.trade).toContain('warranty');
  });

  it('garage: SKU = Part number, Brand = Gaadi make/model (labels)', () => {
    expect(productFieldLabel('garage', 'sku')).toMatch(/Part number/);
    expect(productFieldLabel('garage', 'brand')).toMatch(/Gaadi make/);
    expect(productFieldLabel('kirana', 'sku')).toBe('SKU');
    expect(productFieldLabel('pharmacy', 'vendor', 'Distributor')).toBe('Distributor');
  });

  it('salon: trade list khaali (uska trade content service-block hai)', () => {
    expect(productFormLayout('salon').trade).toEqual([]);
  });
});

describe('saved value kabhi chhupa nahi — filledMoreFields', () => {
  it('mithai product par saved brand dibbe ko khulne par majboor karta hai', () => {
    const l = productFormLayout('sweets');
    expect(filledMoreFields(prod({ brand: 'Apni Mithai Co' }), l)).toContain('brand');
    expect(filledMoreFields(prod(), l)).toEqual([]);
  });

  it('lowStock default (10) bhara nahi mana jata; badla hua (3) mana jata hai', () => {
    const l = productFormLayout('sweets');
    expect(fieldHasValue(prod({ lowStock: 10 }), 'lowStock')).toBe(false);
    expect(fieldHasValue(prod({ lowStock: 3 }), 'lowStock')).toBe(true);
  });

  it('variants/mrp/warranty ki value pehchani jati hai', () => {
    expect(fieldHasValue(prod({ variants: [{ name: 'M', price: 10, stock: 1 }] }), 'variants')).toBe(true);
    expect(fieldHasValue(prod({ mrp: 99 }), 'mrp')).toBe(true);
    expect(fieldHasValue(prod({ warrantyMonths: 12 }), 'warranty')).toBe(true);
    expect(fieldHasValue(prod(), 'variants')).toBe(false);
  });
});

describe('brand fallback — khud banane wale trades', () => {
  it('mithai/bakery/cafe/restaurant: khaali brand = dukaan ka naam', () => {
    for (const id of ['sweets', 'bakery', 'cafe', 'rms'] as SystemId[]) {
      expect(displayBrand(prod(), id, 'Sharma Sweets')).toBe('Sharma Sweets');
    }
  });
  it('saved brand hamesha wahi dikhta hai; kirana me khaali = khaali', () => {
    expect(displayBrand(prod({ brand: 'Haldiram' }), 'sweets', 'Sharma Sweets')).toBe('Haldiram');
    expect(displayBrand(prod(), 'kirana', 'Sharma Store')).toBe('');
  });
});

describe('pharmacy schedule tags', () => {
  it('scheduleOf (pharmacy lib) se milta-julta bartav', () => {
    expect(scheduleTagOf(['H1'])).toBe('H1');
    expect(scheduleTagOf(['Schedule H'])).toBe('H');
    expect(scheduleTagOf(['veg', '500g'])).toBe('');
    expect(scheduleOf({ tags: ['H1'] })).toBe(scheduleTagOf(['H1']));
  });
  it('withScheduleTag: purana flag badle, baaki tags salamat, khaali = flag hata', () => {
    expect(withScheduleTag(['veg', 'H'], 'H1')).toEqual(['veg', 'H1']);
    expect(withScheduleTag(['veg', 'H1'], '')).toEqual(['veg']);
    expect(withScheduleTag(undefined, 'OTC')).toEqual(['OTC']);
  });
});

describe('vendor licence gate — drug licence sirf pharmacy ko', () => {
  it('pharmacy par hamesha; dusri dukaan par sirf saved data ho tab', () => {
    expect(vendorLicenceApplies('pharmacy', {})).toBe(true);
    expect(vendorLicenceApplies('sweets', {})).toBe(false);
    expect(vendorLicenceApplies('kirana', { licenceNo: 'DL-1' })).toBe(true);
    expect(vendorLicenceApplies('salon', { licenceValidTill: '2030-01-01' })).toBe(true);
    expect(vendorLicenceApplies('salon', null)).toBe(false);
  });
});

/* ── 2. POS scope — default SAB items ──────────────────────────────── */

describe('POS mode-first order + pasand ki chaabi', () => {
  it('mode-tagged items pehle, baaki uske baad — andar ki tartib barkarar, kuch gayab nahi', () => {
    const items = [
      { id: 'a', tags: [] as string[] },
      { id: 'b', tags: [modeTag('sweets')] },
      { id: 'c', tags: ['seed100'] },
      { id: 'd', tags: [modeTag('sweets')] },
      { id: 'e', tags: [] as string[] },
    ];
    const out = sortModeFirst(items, 'sweets');
    expect(out.map((x) => x.id)).toEqual(['b', 'd', 'a', 'c', 'e']);
    expect(out.length).toBe(items.length);
  });
  it('pasand per-system alag chaabi par save hoti hai', () => {
    expect(posModeOnlyKey('sweets')).not.toBe(posModeOnlyKey('kirana'));
    expect(posModeOnlyKey('sweets')).toContain('sweets');
  });
});

/* ── 3. Category Manager ───────────────────────────────────────────── */

describe('category defaults + resolve', () => {
  it('har system ki apni pre-loaded list — mithai me Laddu/Barfi, kirana me Grocery', () => {
    expect(defaultCategories('sweets')).toEqual(expect.arrayContaining(['Laddu', 'Barfi', 'Namkeen', 'Dry Fruits']));
    expect(defaultCategories('kirana')).toEqual(expect.arrayContaining(['Grocery', 'Snacks', 'Household']));
    expect(defaultCategories('sweets')).not.toEqual(defaultCategories('kirana'));
    for (const sys of SYSTEMS) expect(defaultCategories(sys.id).length, sys.id).toBeGreaterThan(0);
    expect(Object.keys(SYSTEM_CATEGORY_DEFAULTS).sort()).toEqual(SYSTEMS.map((s) => s.id).sort());
  });

  it('saved list ho to wahi; per-system alag — mithai ki list kirana me nahi ghusti', () => {
    const stored = { sweets: ['Sirf Mithai'] };
    expect(resolveCategories('sweets', stored)).toEqual(['Sirf Mithai']);
    expect(resolveCategories('kirana', stored)).toEqual(defaultCategories('kirana'));
    expect(resolveCategories('sweets', null)).toEqual(defaultCategories('sweets'));
    expect(resolveCategories('sweets', {})).toEqual(defaultCategories('sweets'));
  });

  it('list ke shudh badlav: add (dup rok), rename, remove', () => {
    const list = ['Laddu', 'Barfi'];
    expect(addToList(list, 'Namkeen')).toEqual(['Laddu', 'Barfi', 'Namkeen']);
    expect(addToList(list, 'laddu')).toEqual(['Laddu', 'Barfi']);
    expect(addToList(list, '  ')).toEqual(['Laddu', 'Barfi']);
    expect(renameInList(list, 'Barfi', 'Kaju Barfi')).toEqual(['Laddu', 'Kaju Barfi']);
    expect(renameInList(list, 'Barfi', 'Laddu')).toEqual(['Laddu', 'Barfi']);
    expect(removeFromList(list, 'laddu')).toEqual(['Barfi']);
    expect(categoryExists(list, 'BARFI')).toBe(true);
  });
});

describe('category cascade — products (pure)', () => {
  const items = [
    prod({ id: '1', category: 'Laddu' }),
    prod({ id: '2', category: 'Laddu' }),
    prod({ id: '3', category: 'Barfi' }),
  ];
  it('rename: us category ke saare products naye naam par, baaki salamat', () => {
    const out = productsAfterRename(items, 'Laddu', 'Motichoor Laddu');
    expect(out.filter((p) => p.category === 'Motichoor Laddu')).toHaveLength(2);
    expect(out.find((p) => p.id === '3')?.category).toBe('Barfi');
    expect(out.length).toBe(3);
  });
  it('delete-move: products dusri jagah, ek bhi gayab nahi; khaali target = General', () => {
    const out = productsAfterMove(items, 'Laddu', 'Barfi');
    expect(out).toHaveLength(3);
    expect(out.filter((p) => p.category === 'Barfi')).toHaveLength(3);
    const out2 = productsAfterMove(items, 'Laddu', '');
    expect(out2.filter((p) => p.category === CATEGORY_FALLBACK)).toHaveLength(2);
  });
});

describe('category cascade — DB par asal', () => {
  beforeEach(async () => { await db.products.clear(); });
  it('rename + delete-move asal DB me — ginati kabhi nahi ghat ti', async () => {
    await db.products.bulkAdd([
      prod({ id: 'a', category: 'Laddu' }),
      prod({ id: 'b', category: 'Laddu' }),
      prod({ id: 'c', category: 'Barfi' }),
    ]);
    const renamed = await applyCategoryRename('Laddu', 'Motichoor Laddu');
    expect(renamed).toBe(2);
    expect(await db.products.count()).toBe(3);
    expect((await db.products.get('a'))?.category).toBe('Motichoor Laddu');

    const moved = await applyCategoryMove('Barfi', CATEGORY_FALLBACK);
    expect(moved).toBe(1);
    expect(await db.products.count()).toBe(3);
    expect((await db.products.get('c'))?.category).toBe('General');
  });
  it('nayi category form ki list me dikhti hai (resolve ke raaste)', () => {
    const stored: Record<string, string[]> = {};
    const before = resolveCategories('sweets', stored);
    stored.sweets = addToList(before, 'Gift Pack');
    expect(resolveCategories('sweets', stored)).toContain('Gift Pack');
    expect(resolveCategories('kirana', stored)).not.toContain('Gift Pack');
  });
});
