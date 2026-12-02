import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { usedBalanceAmount, amountDue, effectiveTendered } from '../src/lib/payDue';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');

/* Payment modal "AMOUNT DUE" bug (owner ne live par pakda):
 * bill ₹230, Kamal ke khate me ₹270 jama, poora adjust ON — hari line
 * "you only pay ₹0.00" sahi thi par bada AMOUNT DUE ₹230.00 dikhata
 * tha aur Cash Tendered ka default bhi ₹230 aata tha. Ab headline,
 * tendered default aur UPI QR — teeno ek hi helper (lib/payDue) se. */
describe('payDue — Amount Due = bill − balance adjustment', () => {
  it('poora adjust: bill 230 + jama 270 + adjust 230 → due ₹0, tendered default ₹0', () => {
    const used = usedBalanceAmount({ enabled: true, amount: 230, advance: 270, total: 230 });
    expect(used).toBe(230);
    const due = amountDue(230, used);
    expect(due).toBe(0);
    expect(effectiveTendered('', due)).toBe(0); // khaali khana = due hi default
  });

  it('partial adjust 100 → due ₹130, tendered default ₹130', () => {
    const used = usedBalanceAmount({ enabled: true, amount: 100, advance: 270, total: 230 });
    expect(used).toBe(100);
    const due = amountDue(230, used);
    expect(due).toBe(130);
    expect(effectiveTendered('', due)).toBe(130);
  });

  it('adjustment OFF → due = pura bill, tendered default = pura bill', () => {
    const used = usedBalanceAmount({ enabled: false, amount: 230, advance: 270, total: 230 });
    expect(used).toBe(0);
    expect(amountDue(230, used)).toBe(230);
    expect(effectiveTendered('', 230)).toBe(230);
  });

  it('adjust rakam advance/total dono se zyada kabhi nahi', () => {
    expect(usedBalanceAmount({ enabled: true, amount: 999, advance: 270, total: 230 })).toBe(230);
    expect(usedBalanceAmount({ enabled: true, amount: 999, advance: 100, total: 230 })).toBe(100);
    expect(amountDue(230, 230)).toBe(0);
    expect(amountDue(100, 150)).toBe(0); // due kabhi negative nahi
  });

  it('cashier ki haath se dali tendered rakam kabhi overwrite nahi hoti', () => {
    expect(effectiveTendered('500', 0)).toBe(500);
    expect(effectiveTendered('500', 130)).toBe(500);
    expect(effectiveTendered('50', 130)).toBe(50); // kam dala to wahi — shortfall khata wala rasta chalega
  });
});

describe('PaymentModal — ek hi helper har jagah', () => {
  const modal = src('components/pos/PaymentModal.tsx');

  it('headline AMOUNT DUE ab payable dikhata hai, total nahi', () => {
    expect(modal).toContain("{money(payable, s.currency)}");
    expect(modal).toContain("const payable = amountDue(total, usedAmt)");
  });

  it('usedAmt bhi helper se — usedBalanceAmount', () => {
    expect(modal).toContain("from '@/lib/payDue'");
    expect(modal).toContain('const usedAmt = usedBalanceAmount({');
  });

  it('Cash Tendered ka default (placeholder + khaali ki keemat) payable par', () => {
    expect(modal).toContain('placeholder={String(payable)}');
    expect(modal).toContain('const cashDue = effectiveTendered(tendered, payable)');
    expect(modal).not.toContain('placeholder={String(total)}');
  });

  it('UPI QR ki rakam bhi bacha-hua due hai (split hissa apni jagah)', () => {
    expect(modal).toContain("mode === 'upi'\n                  ? payable");
  });

  it('Confirm button ke label par kul settlement (total) hi rehta hai — recording ka hisaab nahi badla', () => {
    expect(modal).toContain("tf('Confirm Payment ({amount})', { amount: money(total, s.currency) })");
  });

  it('hari samjhane wali line waisi hi hai', () => {
    expect(modal).toContain("'After adjusting khata balance {used}, you only pay {payable}'");
  });
});
