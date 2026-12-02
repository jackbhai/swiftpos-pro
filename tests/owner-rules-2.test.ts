/**
 * Owner ke 3 naye pakke niyam:
 *  1. Starting (wizard) me KOI seed/demo option nahi — sab 0 se. Poora demo
 *     store Settings me BARKARAR (naya saaf label).
 *  2. Testing ke liye SIRF 100 main items, SIRF Settings se — sirf items,
 *     koi customer/sale/vendor nahi; naam se duplicate skip; seed wale hi hatein.
 *  3. Pehli baar introduction/tutorial ka sawaal (flag se yaad), aur
 *     Tutorial Centre me har feature ka topic teeno bhashaon me.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from '../src/db/db';
import { SEED100_ITEMS, seed100Items, countSeed100Items, removeSeed100Items, SEED100_SOURCE } from '../src/db/seed100';
import { TUTORIAL_TOPICS } from '../src/lib/tutorial';
import { defaultSettings } from '../src/store/settings';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');
const norm = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');

describe('NIYAM 1 — starting me kuch nahi, Settings me dono raaste', () => {
  it('Welcome (wizard) me seed/demo ka koi zikr hi nahi', () => {
    const w = src('pages/Welcome.tsx');
    for (const bad of ['seedIfEmpty', 'seed100', 'wantDemo', 'Demo store', 'Demo —', 'demo catalogue', 'catalog-lite', 'catalog-full', 'catalog-pharmacy']) {
      expect(w, bad).not.toContain(bad);
    }
    expect(w).toContain('importFile'); // apni file import ka raasta barkarar
  });

  it('Settings me DONO options saaf alag labels ke saath maujood', () => {
    const d = src('pages/settings/DataTabs.tsx');
    expect(d).toContain("tt('Testing: add 100 main items')"); // L4: label ab shabdkosh (i18n) me — teeno bhashaon me wahi button
    expect(d).toContain("tt('Load the full demo store (old one)')");
    expect(d).toContain('seedIfEmpty(true)'); // purana poora demo barkarar
    expect(d).toContain('Remove seed items');
    expect(d).not.toContain('Reload demo store'); // purana dhundhla label gaya
  });
});

describe('NIYAM 2 — seed100: sirf 100 items, sirf Settings se', () => {
  beforeEach(async () => {
    await Promise.all([db.products.clear(), db.customers.clear(), db.sales.clear(), db.vendors.clear(), db.ledger.clear()]);
  });

  it('list me exactly 100 items, saare naam alag, sabke rate sahi', () => {
    expect(SEED100_ITEMS).toHaveLength(100);
    expect(new Set(SEED100_ITEMS.map((i) => norm(i.name))).size).toBe(100);
    for (const i of SEED100_ITEMS) { expect(i.price).toBeGreaterThan(0); expect(i.name.length).toBeGreaterThan(2); }
    const names = SEED100_ITEMS.map((i) => i.name);
    for (const must of ['Chini', 'Atta', 'Maida', 'Chawal']) expect(names.some((n) => n.includes(must)), must).toBe(true);
  });

  it('khaali DB par seed → exactly 100 jude; customers/sales/vendors/ledger = 0', async () => {
    const r = await seed100Items();
    expect(r).toEqual({ added: 100, skipped: 0, total: 100 });
    expect(await db.products.count()).toBe(100);
    expect(await db.customers.count()).toBe(0);
    expect(await db.sales.count()).toBe(0);
    expect(await db.vendors.count()).toBe(0);
    expect(await db.ledger.count()).toBe(0);
    expect(await countSeed100Items()).toBe(100);
    const all = await db.products.toArray();
    expect(all.every((p) => p.source === SEED100_SOURCE)).toBe(true);
  });

  it('dobara dabane par sab skip — duplicate kabhi nahi', async () => {
    await seed100Items();
    const r2 = await seed100Items();
    expect(r2).toEqual({ added: 0, skipped: 100, total: 100 });
    expect(await db.products.count()).toBe(100);
  });

  it('user ka pehle se maujood same-naam item skip hota hai, uska item salamat', async () => {
    await db.products.add({
      id: 'mine-1', name: 'Chini (Sugar) 1 kg', sku: 'MINE', category: 'Grocery', unit: 'pc',
      cost: 40, price: 50, stock: 7, lowStock: 2, gst: 5, active: true, trackStock: true,
      createdAt: Date.now(), updatedAt: Date.now(),
    } as any);
    const r = await seed100Items();
    expect(r).toEqual({ added: 99, skipped: 1, total: 100 });
    const mine = await db.products.get('mine-1');
    expect(mine?.price).toBe(50); // user ka rate nahi badla
    expect(mine?.source).toBeUndefined();
  });

  it('hatao → SIRF seed wale hatein, user ke items (same naam wale bhi) salamat', async () => {
    await seed100Items();
    await db.products.add({
      id: 'mine-2', name: 'Mera Apna Item', sku: 'MINE2', category: 'Grocery', unit: 'pc',
      cost: 10, price: 20, stock: 3, lowStock: 1, gst: 5, active: true, trackStock: true,
      createdAt: Date.now(), updatedAt: Date.now(),
    } as any);
    expect(await db.products.count()).toBe(101);
    const removed = await removeSeed100Items();
    expect(removed).toBe(100);
    expect(await db.products.count()).toBe(1);
    expect((await db.products.get('mine-2'))?.name).toBe('Mera Apna Item');
    expect(await countSeed100Items()).toBe(0);
    expect(await removeSeed100Items()).toBe(0); // dobara dabane par kuch nahi
  });
});

describe('NIYAM 3 — pehli baar sawaal + Tutorial Centre', () => {
  it('introAsked ka default false hai (sawaal pehli baar aayega)', () => {
    expect(defaultSettings.introAsked).toBe(false);
    expect(defaultSettings.onboarded).toBe(false);
  });

  it('IntroAsk: sawaal ka saaf text, dono jawab, flag pakka hota hai', () => {
    const c = src('components/IntroAsk.tsx');
    expect(c).toContain('Kya aapko introduction chahiye?');
    expect(c).toContain('Haan, tutorial dikhao');
    expect(c).toContain('Nahi, seedha app me jao');
    expect(c).toContain('introAsked: true');
    expect(c).toContain("nav('/help'");
    expect(c).toContain('openTutorial');
    // sawaal sirf tab jab onboarded ho aur pehle na puchha gaya ho
    expect(c).toContain('onboarded && !introAsked');
  });

  it('AppShell me IntroAsk laga hai; Help me TutorialCentre', () => {
    expect(src('components/layout/AppShell.tsx')).toContain('<IntroAsk />');
    expect(src('pages/Help.tsx')).toContain('TutorialCentre');
  });

  it('Tutorial topics: kam se kam 25, har required mudda shamil', () => {
    expect(TUTORIAL_TOPICS.length).toBeGreaterThanOrEqual(25);
    const ids = TUTORIAL_TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const required = [
      'welcome-setup', 'pos-billing', 'out-of-stock', 'inventory', 'customers',
      'khata-ledger', 'sales-refund-void', 'reports-munafa', 'dashboard', 'day-close',
      'gst-reports', 'offers-coupons', 'loyalty', 'staff-workers', 'packages-salon',
      'appointments', 'tables-kitchen', 'live-screens', 'database', 'integrations',
      'themes', 'language', 'backup', 'testing-100', 'pin-roles', 'printing',
    ];
    for (const r of required) expect(ids, r).toContain(r);
  });

  it('har topic: teeno bhashaon me title/what/tip + kam se kam 3 steps (teeno bhashaon me)', () => {
    for (const t of TUTORIAL_TOPICS) {
      for (const field of [t.title, t.what, t.tip]) {
        expect(field.hi.length, t.id).toBeGreaterThan(3);
        expect(field.hinglish.length, t.id).toBeGreaterThan(3);
        expect(field.en.length, t.id).toBeGreaterThan(3);
      }
      expect(t.steps.length, t.id).toBeGreaterThanOrEqual(3);
      for (const st of t.steps) {
        expect(st.hi.length, t.id).toBeGreaterThan(3);
        expect(st.hinglish.length, t.id).toBeGreaterThan(3);
        expect(st.en.length, t.id).toBeGreaterThan(3);
      }
    }
  });

  it('TutorialCentre me guided pager hai (Aage/Peeche/Khatm)', () => {
    const c = src('components/TutorialCentre.tsx');
    expect(c).toContain('TUTORIAL_TOPICS');
    expect(c).toContain('GuideLangToggle');
    expect(c).toContain('stepIdx');
  });
});
