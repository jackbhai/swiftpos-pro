/**
 * Owner-reported bugs (2026-11-30) ke regression tests:
 *  1) Add par feedback nahi + double-click par background duplicate.
 *  2) Exact duplicate (naam + rate) 2 ke baad confirmation wala niyam.
 *  3) Delete click par kaam nahi karta.
 * Saath me WeightPicker React #310 (hooks early-return ke baad) ki
 * jad wali static jaanch aur ledger-entry delete ka hisaab.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  exactProductDupCount, exactCustomerDupCount, dupNeedsConfirm, DUP_FREE_LIMIT,
} from '../src/lib/duplicates';
import { ledgerDeleteReversal, ledgerRestoreReversal } from '../src/lib/ledger';
import { db, flushPendingTombstones } from '../src/db/db';
import { useCart } from '../src/store/cart';
import { useUI } from '../src/store/ui';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Bug 2 — exact duplicate guard (naam + rate)', () => {
  const products = [
    { id: 'a', name: 'Tata Namak 1kg', price: 28 },
    { id: 'b', name: 'tata namak 1kg', price: 28 },
    { id: 'c', name: 'Tata Namak 1kg', price: 30 }, // rate alag — exact nahi
    { id: 'd', name: 'Tata Namak 500g', price: 28 }, // naam alag — exact nahi
  ];

  it('naam normalize (case/space) + rate dono exact ginata hai', () => {
    expect(exactProductDupCount(products, '  Tata   Namak 1kg ', 28)).toBe(2);
    expect(exactProductDupCount(products, 'Tata Namak 1kg', 30)).toBe(1);
    expect(exactProductDupCount(products, 'Tata Namak 1kg', 99)).toBe(0);
  });

  it('2 tak free, 3sre par confirmation (gate)', () => {
    expect(DUP_FREE_LIMIT).toBe(2);
    expect(dupNeedsConfirm(0)).toBe(false);
    expect(dupNeedsConfirm(1)).toBe(false);
    expect(dupNeedsConfirm(2)).toBe(true);
    expect(dupNeedsConfirm(5)).toBe(true);
  });

  it('edit karte waqt khud ko nahi ginata (excludeId)', () => {
    expect(exactProductDupCount(products, 'Tata Namak 1kg', 28, 'a')).toBe(1);
  });

  it('customer: naam + phone exact; phone na ho to naam hi', () => {
    const customers = [
      { id: '1', name: 'Ramesh', phone: '98110 12345' },
      { id: '2', name: 'ramesh', phone: '9811012345' },
      { id: '3', name: 'Ramesh', phone: '9000000000' }, // phone alag
      { id: '4', name: 'Ramesh Kumar', phone: '9811012345' }, // naam alag
    ];
    expect(exactCustomerDupCount(customers, 'Ramesh', '9811012345')).toBe(2);
    expect(exactCustomerDupCount(customers, 'Ramesh', '')).toBe(3); // naam-only: 1,2,3
    expect(exactCustomerDupCount(customers, 'Suresh', '9811012345')).toBe(0);
  });
});

describe('Bug 3 — delete asal me delete hota hai (DB layer + tombstone)', () => {
  beforeEach(async () => {
    await db.products.clear();
    await db.customers.clear();
    await db.tombstones.clear();
  });

  it('product delete → row gayab + tombstone queue flush hota hai', async () => {
    await db.products.add({ id: 'p_del', name: 'Delete Test', price: 10 } as any);
    expect(await db.products.get('p_del')).toBeTruthy();
    await db.products.delete('p_del');
    expect(await db.products.get('p_del')).toBeUndefined();
    await sleep(20);
    await flushPendingTombstones();
    const tomb = await db.tombstones.get('products:p_del');
    expect(tomb?.rowId).toBe('p_del');
  });

  it('customer delete → row gayab', async () => {
    await db.customers.add({ id: 'c_del', name: 'Hatana Hai', phone: '9999999999' } as any);
    await db.customers.delete('c_del');
    expect(await db.customers.get('c_del')).toBeUndefined();
  });

  it('ledger entry delete → row gayab', async () => {
    await db.ledger.add({
      id: 'lg_del', ts: Date.now(), party: 'customer', partyId: 'c1',
      partyName: 'Ramesh', direction: 'in', amount: 500, mode: 'cash', balanceAfter: 0,
    } as any);
    await db.ledger.delete('lg_del');
    expect(await db.ledger.get('lg_del')).toBeUndefined();
  });
});

describe('Ledger delete ka balance hisaab', () => {
  it('customer entry delete par credit wapas badhta hai', () => {
    const rev = ledgerDeleteReversal({ party: 'customer', amount: 500 }, 300);
    expect(rev).toEqual({ table: 'customers', field: 'credit', next: 800 });
  });
  it('vendor entry delete par payable wapas badhta hai', () => {
    const rev = ledgerDeleteReversal({ party: 'vendor', amount: 250.5 }, 100);
    expect(rev).toEqual({ table: 'vendors', field: 'payable', next: 350.5 });
  });
  it('undo (restore) par balance phir kat jata hai', () => {
    const rev = ledgerRestoreReversal({ party: 'customer', amount: 500 }, 800);
    expect(rev.next).toBe(300);
  });
});

describe('Bug 1 — cart add ka bartav + toast dedupe', () => {
  beforeEach(() => {
    useCart.getState().clear();
    useUI.setState({ toasts: [] });
  });

  it('ek hi product do baar add = ek line, qty 2 (alag record nahi)', () => {
    const p: any = { id: 'px', name: 'Chai Patti', price: 120, cost: 90, gst: 5, unit: 'pc', active: true };
    expect(useCart.getState().add(p)).toBe('added');
    expect(useCart.getState().add(p)).toBe('added');
    const lines = useCart.getState().lines;
    expect(lines).toHaveLength(1);
    expect(lines[0].qty).toBe(2);
  });

  it('cart line remove asal me hatata hai', () => {
    const p: any = { id: 'py', name: 'Biscuit', price: 30, cost: 20, gst: 18, unit: 'pc', active: true };
    useCart.getState().add(p);
    const id = useCart.getState().lines[0].id;
    useCart.getState().remove(id);
    expect(useCart.getState().lines).toHaveLength(0);
  });

  it('ek hi toast baar-baar aaye to stack nahi banta (refresh hota hai)', () => {
    const t = useUI.getState().toast;
    t('✓ Chai jud gaya — cart me 1 pc');
    t('✓ Chai jud gaya — cart me 1 pc');
    t('✓ Chai jud gaya — cart me 1 pc');
    expect(useUI.getState().toasts).toHaveLength(1);
    t('doosra message');
    t('doosra message');
    expect(useUI.getState().toasts).toHaveLength(2);
  });
});

describe('Bonus — React #310 (WeightPicker hooks) jad fix', () => {
  it('useHardware hooks early-return se PEHLE hain', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/pos/WeightPicker.tsx'), 'utf8');
    const hookIdx = src.indexOf('useHardware((x) => x.scaleWeight)');
    const returnIdx = src.indexOf('if (!product) return null;');
    expect(hookIdx).toBeGreaterThan(-1);
    expect(returnIdx).toBeGreaterThan(-1);
    expect(hookIdx).toBeLessThan(returnIdx);
  });

  it('POS addProduct me success toast maujood hai (feedback fix)', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/pages/POS.tsx'), 'utf8');
    // i18n pass ke baad toast tf() key se aata hai; Hinglish anuvaad me
    // owner ki asal line 'jud gaya — cart me' barkarar hai.
    expect(src).toContain("tf('✓ {name} added — {qty} {unit} in cart'");
    const i18n = fs.readFileSync(path.join(ROOT, 'src/lib/i18n.ts'), 'utf8');
    expect(i18n).toContain('jud gaya — cart me {qty} {unit}');
  });

  it('Ledger entries par delete button maujood hai', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/pages/Ledger.tsx'), 'utf8');
    expect(src).toContain('deleteEntry');
    expect(src).toContain("tt('Delete entry')"); // L4: title shabdkosh me gaya (pehle 'Entry delete karein')
  });
});
