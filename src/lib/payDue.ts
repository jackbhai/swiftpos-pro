/**
 * Payment/Settle modal ka "abhi asal me dena kitna hai" — EK hi hisaab.
 *
 * Jad (owner ne live par pakda, Dec 2026): bill ₹230, graahak ke khate
 * me ₹270 jama, poora ₹230 balance se adjust — neeche hari line sahi
 * kehti thi "you only pay ₹0.00", par upar bada AMOUNT DUE ab bhi
 * ₹230.00 dikhata tha aur Cash Tendered ka default bhi ₹230 bhara
 * aata tha. Galti sirf dikhane/default ki thi — sale ke record
 * (total, balance-adjust, cash hissa, void reversal) se iska koi
 * lena-dena nahi; wahan pehle se hi payable hi jata hai.
 *
 * Isiliye headline, tendered ka default aur UPI QR ki rakam — teeno
 * ab yahi helper istemal karte hain. Do jagah do hisaab nahi.
 */

/** Graahak ki purani jama (advance) is bill me asal me kitni adjust hogi.
 *  Toggle band / mode me allowed nahi → 0. Rakam advance aur bill,
 *  dono se zyada kabhi nahi. */
export function usedBalanceAmount(opts: {
  enabled: boolean;
  amount: number;
  advance: number;
  total: number;
}): number {
  if (!opts.enabled) return 0;
  const amt = Number.isFinite(opts.amount) ? opts.amount : 0;
  return Math.max(0, Math.min(amt, Math.max(0, opts.advance), Math.max(0, opts.total)));
}

/** Amount Due = bill − jo balance se adjust ho raha hai (kam se kam 0). */
export function amountDue(total: number, usedAmt: number): number {
  return +(Math.max(0, total - Math.max(0, usedAmt))).toFixed(2);
}

/**
 * Cart stage par ummeed wala adjustment — billing screen par rakam
 * tay karne se pehle hi "customer payable" dikhana ho to yahi hisaab:
 * graahak ki jama is bill me poori adjust hogi (bill tak seemit).
 * POS ki customer strip yahi wada karti hai ("will be adjusted in
 * this bill") aur PaymentModal bhi toggle dabane par yahi rakam
 * pehle se bhar deta hai — isiliye POS ka Total Payable, Pay & Settle
 * button aur customer display ka Total payable/QR teeno yahi
 * helper istemal karte hain. Modal ke andar asal rakam cashier ke
 * toggle/rakam se banti hai (usedBalanceAmount), ye uska cart-stage
 * wala purvanuman hai — do hisaab nahi, ek hi jad.
 */
export function expectedBalanceUse(advance: number, total: number): number {
  return usedBalanceAmount({ enabled: true, amount: advance, advance, total });
}

/**
 * Cash Tendered ka default: khana khaali ho (cashier ne haath se kuch
 * na dala ho) to pura bacha-hua due hi diya mana jata hai — isiliye
 * adjustment badalte hi default khud due ke saath badal jata hai.
 * Cashier ne ek baar rakam dal di to wahi rehti hai; adjustment
 * badalne par use kabhi overwrite nahi kiya jata.
 */
export function effectiveTendered(tendered: string, due: number): number {
  if (!tendered.trim()) return due;
  const n = parseFloat(tendered);
  return Number.isFinite(n) ? n : due;
}
