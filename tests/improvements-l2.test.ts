import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');

/* L2 — Billing polish: cart stepper ke touch target 28px -> 40px,
 * remove/edit ke bade target, aur turant-bill (Cash/UPI ek tap,
 * bina PaymentModal) — modal wala poora flow Pay & Settle par barkarar. */
describe('L2 — POS polish + turant bill', () => {
  const pos = src('pages/POS.tsx');

  it('stepper buttons 40px ke hain (pehle 28px the)', () => {
    expect(pos).toContain('grid h-10 w-10 place-items-center');
    expect(pos).not.toContain('grid h-7 w-7 place-items-center');
    expect(pos).toContain('h-10 w-16 rounded-xl border border-line bg-surface text-center font-mono text-sm');
  });

  it('turant-bill: quickPay Cash/UPI, deposit wale customer par modal hi khulta hai', () => {
    expect(pos).toContain('const quickPay');
    expect(pos).toContain("customer.credit < 0) return openPay()");
    expect(pos).toContain("tt('Cash (instant)')");
    expect(pos).toContain("tt('UPI (instant)')");
    // poora modal flow barkarar
    expect(pos).toContain("tt('Pay & Settle')");
    expect(pos).toContain('<PaymentModal');
  });

  it('required bill-fields ki jaanch dono raaston (modal + turant) me ek hi helper se', () => {
    expect(pos).toContain('const missingBillFields');
    expect(pos.match(/missingBillFields\(\)/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
