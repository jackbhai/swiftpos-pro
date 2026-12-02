import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { usedBalanceAmount, amountDue, effectiveTendered, expectedBalanceUse } from '../src/lib/payDue';
import { buildCartMirror, parseCartMirror } from '../src/lib/live/stations';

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

/* Dusri baar wahi jad, ek screen pehle (owner: "Customer payable me
 * abhi bhi wohi aa raha hai"): POS cart ka Total Payable aur customer
 * display ka Total payable/QR ab bhi pura bill dikhate the, jabki
 * upar wali strip wada karti thi "will be adjusted in this bill".
 * Ab cart-stage ka payable bhi wahi payDue jad se banta hai. */
describe('payDue — cart-stage customer payable (POS + Display)', () => {
  it('owner wala case: bill 230 + jama 270 → expected use 230, payable ₹0', () => {
    const used = expectedBalanceUse(270, 230);
    expect(used).toBe(230);
    expect(amountDue(230, used)).toBe(0);
  });

  it('partial: bill 230 + jama 100 → use 100, payable ₹130', () => {
    const used = expectedBalanceUse(100, 230);
    expect(used).toBe(100);
    expect(amountDue(230, used)).toBe(130);
  });

  it('jama nahi / graahak nahi → use 0, payable = pura bill', () => {
    expect(expectedBalanceUse(0, 230)).toBe(0);
    expect(expectedBalanceUse(-50, 230)).toBe(0);
    expect(amountDue(230, expectedBalanceUse(0, 230))).toBe(230);
  });

  it('cart mirror payable saath le jata hai — display wahi dikhayega', () => {
    const m = buildCartMirror(
      [{ id: 'l1', productId: 'p1', name: 'Atta', qty: 1, price: 230, basePrice: 230, cost: 0, gst: 0, unit: 'pc' } as any],
      230, undefined, 'Sharma General Store', 1_000_000,
      { payable: 0, balanceAdjust: 230 },
    );
    expect(m.payable).toBe(0);
    expect(m.balanceAdjust).toBe(230);
    const back = parseCartMirror(JSON.parse(JSON.stringify(m)), 1_000_500);
    expect(back?.payable).toBe(0);
    expect(back?.balanceAdjust).toBe(230);
  });

  it('adjustment na ho to mirror me payable ghusta hi nahi (purana bartav)', () => {
    const m = buildCartMirror([], 230, undefined, 'Shop', 1_000_000, { payable: 230, balanceAdjust: 0 });
    expect(m.payable).toBeUndefined();
    expect(m.balanceAdjust).toBeUndefined();
  });
});

describe('POS cart + Display — payable wahi helper se', () => {
  const pos = src('pages/POS.tsx');
  const display = src('pages/Display.tsx');
  const shell = src('components/layout/AppShell.tsx');

  it('POS Total Payable aur Pay & Settle button custPayable dikhate hain', () => {
    expect(pos).toContain("from '@/lib/payDue'");
    expect(pos).toContain('const custPayable = amountDue(totals.total, cartAdjUsed)');
    expect(pos).toContain('const cartAdjUsed = expectedBalanceUse(custAdvance, totals.total)');
    expect(pos).toContain('{money(custPayable, s.currency)}');
    expect(pos).not.toContain('({money(totals.total, s.currency)})');
  });

  it('POS breakdown me adjust ki saaf line dikhti hai', () => {
    expect(pos).toContain("tt('Khata balance adjust')");
  });

  it('Display cloud mirror ka payable istemal karta hai, local par khud gin leta hai', () => {
    expect(display).toContain('cloudMirror.payable ?? cloudMirror.total');
    expect(display).toContain('expectedBalanceUse(advanceOf(localCust.credit), t.total)');
  });

  it('AppShell mirror bhejte waqt payable gin kar saath bhejta hai', () => {
    expect(shell).toContain('expectedBalanceUse(advanceOf(cust.credit), t.total)');
    expect(shell).toContain('payable: amountDue(t.total, adj), balanceAdjust: adj');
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
