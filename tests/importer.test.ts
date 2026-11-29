import { describe, it, expect } from 'vitest';
import { mapProduct, mapCustomer, previewImport, defaultImportOptions } from '../src/lib/importer';

describe('Vyapar / Busy-style CSV mapping', () => {
  it('maps Item Name / Sale Price / Purchase Price / Opening Stock / HSN / GST %', () => {
    const p = mapProduct({
      'Item Name': 'Tata Salt 1kg', 'Sale Price': '28', 'Purchase Price': '24',
      'Opening Stock': '150', 'HSN': '2501', 'GST %': '5', 'Unit': 'pc',
    }, defaultImportOptions(), 0);
    expect(p.name).toBe('Tata Salt 1kg');
    expect(p.price).toBe(28);
    expect(p.cost).toBe(24);
    expect(p.stock).toBe(150);
    expect(p.hsn).toBe('2501');
    expect(p.gst).toBe(5);
  });
  it('maps Customer Name / Mobile / Opening Balance to khata credit', () => {
    const c = mapCustomer({ 'Customer Name': 'Ramesh Gupta', 'Mobile': '9810012345', 'Opening Balance': '750' }, 0);
    expect(c.name).toBe('Ramesh Gupta');
    expect(c.phone).toBe('9810012345');
    expect(c.credit).toBe(750);
  });
});

describe('import preview — row-level report before commit', () => {
  it('flags missing names and zero-price rows as errors, odd GST as a warning', () => {
    const prev = previewImport([
      { 'Item Name': 'Good Item', 'Sale Price': '100', 'Purchase Price': '80', 'GST %': '18' },
      { 'Item Name': '', 'Sale Price': '50' },
      { 'Item Name': 'Free Item', 'Sale Price': '0', 'Purchase Price': '0' },
      { 'Item Name': 'Odd GST', 'Sale Price': '10', 'GST %': '40' },
    ]);
    expect(prev.kind).toBe('products');
    expect(prev.total).toBe(4);
    expect(prev.valid).toBe(2);
    expect(prev.errors).toHaveLength(2);
    expect(prev.warnings.some((w) => /GST/.test(w.message))).toBe(true);
    expect(prev.sample).toContain('Good Item');
  });
  it('warns on short mobiles and duplicate phones in customer files', () => {
    const prev = previewImport([
      { 'Customer Name': 'A', 'Mobile': '9810012345' },
      { 'Customer Name': 'B', 'Mobile': '9810012345' },
      { 'Customer Name': 'C', 'Mobile': '12345' },
    ]);
    expect(prev.kind).toBe('customers');
    expect(prev.valid).toBe(3);
    expect(prev.warnings).toHaveLength(2);
  });
  it('backup payloads are reported as backup, not row-checked', () => {
    const prev = previewImport({ app: 'SwiftPOS Pro', version: 3, settings: {}, sales: [] });
    expect(prev.kind).toBe('backup');
  });
});
