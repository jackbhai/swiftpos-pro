/**
 * L7 — Clean UI (owner ki shart, receipt screenshot dekh kar):
 * kam-istemal wale ACTION buttons "View more" ke peeche, default band.
 *  - SaleDetailModal: upar sirf WhatsApp + Thermal; A4/Refund/Void more me.
 *  - ReceiptModal: upar sirf Print + WhatsApp; template/copies + A4/KOT/
 *    Duplicate/Preview/Save HTML/Image/Share/Copy waghera more me.
 *  - POS chips: Discount + Hold upar; Charges/Note/Exchange/Clear more me.
 * Jaankari wale hisse (bill info, items, totals, khata) kahin nahi sarke —
 * sirf buttons sarke hain. Koi option hata nahi hai.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');

describe('L7 — View more ka band hissa', () => {
  it('i18n: View more / View less teeno bhashaon ke liye wired hai', () => {
    const i18n = src('lib/i18n.ts');
    expect(i18n).toContain("'View more': 'और देखें'");
    expect(i18n).toContain("'View more': 'Aur dekho'");
    expect(i18n).toContain("'View less': 'कम देखें'");
    expect(i18n).toContain("'View less': 'Kam dekho'");
  });

  it('SaleDetailModal: A4/Refund/Void sirf more wale hisse me, reset har bill par', () => {
    const m = src('components/pos/SaleDetailModal.tsx');
    expect(m).toContain("tt('View more')");
    expect(m).toContain('useEffect(() => { setMore(false); }, [sale?.id]);');
    const moreAt = m.indexOf('{more && (');
    expect(moreAt).toBeGreaterThan(-1);
    const before = m.slice(0, moreAt);
    const after = m.slice(moreAt);
    // Upar wale hisse me A4/Refund/Void ke buttons NAHI hone chahiye
    expect(before).toContain('WhatsApp');
    expect(before).toContain("tt('Thermal')");
    expect(before).not.toContain('a4Template');
    expect(before).not.toContain('setVoiding(sale)');
    expect(before).not.toContain('setRefund(sale)');
    // More wale hisse me teeno maujood — koi option hata nahi
    expect(after).toContain('a4Template');
    expect(after).toContain('setRefund(sale)');
    expect(after).toContain('setVoiding(sale)');
  });

  it('ReceiptModal: Print + WhatsApp upar, baaki actions more me', () => {
    const m = src('components/pos/ReceiptModal.tsx');
    expect(m).toContain("tt('View more')");
    expect(m).toContain('setMore(false);');
    const moreAt = m.indexOf('{more && (');
    expect(moreAt).toBeGreaterThan(-1);
    const before = m.slice(0, moreAt);
    const after = m.slice(moreAt);
    expect(before).toContain("tt('Print')");
    expect(before).toContain("tt('WhatsApp')");
    expect(before).not.toContain("tt('A4 invoice')");
    expect(before).not.toContain("tt('Download image')");
    expect(after).toContain("tt('A4 invoice')");
    expect(after).toContain("tt('Download image')");
    expect(after).toContain("tt('Save HTML')");
    expect(after).toContain("tt('Copy text')");
    // Jaankari wala hissa (Paid summary) upar hi raha
    expect(before).toContain('Paid · {mode}');
  });

  it('POS: Charges/Note/Clear chips more ke peeche, Discount/Hold upar', () => {
    const p = src('pages/POS.tsx');
    expect(p).toContain("tt('View more')");
    const moreAt = p.indexOf('{moreChips && (');
    expect(moreAt).toBeGreaterThan(-1);
    const before = p.slice(0, moreAt);
    const after = p.slice(moreAt);
    expect(before).toContain("tt('Discount')");
    expect(before).toContain("tt('Hold')");
    expect(before).not.toContain('setChargeOpen(true)');
    expect(before).not.toContain('setNoteOpen(true)');
    expect(after).toContain('setChargeOpen(true)');
    expect(after).toContain('setNoteOpen(true)');
    expect(after).toContain('setExchOpen(true)');
    expect(after).toContain("tt('Clear')");
    // Roz ka pravah — Turant Bill + Pay & Settle bilkul nahi chhuye gaye
    expect(p).toContain("tt('Cash (instant)')");
    expect(p).toContain("tt('Pay & Settle')");
  });
});
