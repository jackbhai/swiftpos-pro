import type { PayMode, Sale, SplitPart } from '@/db/types';
import type { Lang } from './billLang';

/**
 * Customer Balance (khata) ka ek hi hisaab — koi alag balance system
 * NAHI hai. `customer.credit` hi ekmatra balance number hai:
 *   credit > 0  → graahak ke utne paise BAKI hain (dukaan ko lene hain)
 *   credit < 0  → graahak ke utne paise JAMA hain (advance — agle bill
 *                 me adjust honge)
 *   credit = 0  → khata saaf
 * Saari screens (POS, Ledger, Reports, receipt) yahi convention padhti
 * hain, isliye do jagah do number kabhi nahi bante.
 */

/** How much of a settled bill went on udhaar (whole bill or a split part). */
export function creditPortionOf(payMode: PayMode, total: number, splits?: SplitPart[]): number {
  if (payMode === 'credit') return total;
  if (payMode === 'split' && splits) {
    return +splits.filter((x) => x.mode === 'credit').reduce((t, x) => t + (+x.amount || 0), 0).toFixed(2);
  }
  return 0;
}

/** Graahak ke jama (advance) paise — credit negative ho to wahi jama hai. */
export const advanceOf = (credit: number): number => +(Math.max(0, -credit)).toFixed(2);

/** Graahak ka baki (dukaan ko lena hai). */
export const dueOf = (credit: number): number => +(Math.max(0, credit)).toFixed(2);

/** Khata ki kul haalat — bill ki KHATA section wali bhasha me. */
export function khataStateText(credit: number, fmt: (n: number) => string, lang: Lang = 'hinglish'): string {
  if (credit < 0) {
    if (lang === 'hi') return `कुल जमा: ${fmt(-credit)}`;
    if (lang === 'en') return `total deposited: ${fmt(-credit)}`;
    return `kul jama: ${fmt(-credit)}`;
  }
  if (credit > 0) {
    if (lang === 'hi') return `कुल बाकी: ${fmt(credit)}`;
    if (lang === 'en') return `total due: ${fmt(credit)}`;
    return `kul baki: ${fmt(credit)}`;
  }
  if (lang === 'hi') return 'खाता साफ़';
  if (lang === 'en') return 'account clear';
  return 'khata saaf';
}

/**
 * Ek sale ke khata-asar ki receipt/WhatsApp par chhapne wali lines —
 * bill ki KHATA section ki bhasha me (teeno bhashaon me uplabdh).
 * Sirf wahi lines banti hain jo is bill par asal me hui hon:
 *  - balanceUsed  → purani jama is bill me adjust hui
 *  - credit hissa → is bill ka kuch hissa khate me baki gaya
 *  - balanceDeposit → change graahak ke khate me jama hua
 * Har line ke saath bill ke BAAD ki kul haalat (sale.khataAfter) bhi
 * aati hai taaki graahak ko apna poora hisaab ek nazar me mile.
 */
export function khataLinesForSale(
  sale: Pick<Sale, 'payMode' | 'total' | 'splits' | 'balanceDeposit' | 'balanceUsed' | 'khataAfter'>,
  fmt: (n: number) => string,
  lang: Lang = 'hinglish',
): string[] {
  const lines: string[] = [];
  const after = sale.khataAfter;
  const state = after !== undefined ? ` (${khataStateText(after, fmt, lang)})` : '';
  if (sale.balanceUsed && sale.balanceUsed > 0) {
    if (lang === 'hi') lines.push(`खाता बैलेंस से समायोजित: ${fmt(sale.balanceUsed)}${state}`);
    else if (lang === 'en') lines.push(`Adjusted from your account balance: ${fmt(sale.balanceUsed)}${state}`);
    else lines.push(`Khata balance se adjust: ${fmt(sale.balanceUsed)}${state}`);
  }
  const cp = creditPortionOf(sale.payMode, sale.total, sale.splits);
  if (cp > 0) {
    if (lang === 'hi') lines.push(`खाता बाकी: ${fmt(cp)}${state}`);
    else if (lang === 'en') lines.push(`Balance due: ${fmt(cp)}${state}`);
    else lines.push(`Khata baki: ${fmt(cp)}${state}`);
  }
  if (sale.balanceDeposit && sale.balanceDeposit > 0) {
    if (lang === 'hi') lines.push(`आपके खाते में जमा: ${fmt(sale.balanceDeposit)}${state} — अगले बिल में समायोजित होगा`);
    else if (lang === 'en') lines.push(`Deposited in your account: ${fmt(sale.balanceDeposit)}${state} — will be adjusted in your next bill`);
    else lines.push(`Khate me jama: ${fmt(sale.balanceDeposit)}${state} — agle bill me adjust hoga`);
  }
  return lines;
}
