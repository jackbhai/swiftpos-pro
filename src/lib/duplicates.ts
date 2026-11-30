/**
 * Exact-duplicate guard — owner ka niyam (2026-11-30):
 * "Ek naam + ek rate se bilkul exact same item ke duplicate zyada se
 * zyada 2 banein, uske baad confirmation mange — chahe customer ho ya item."
 *
 * Sirf EXACT match par rok hai:
 *  - Product: naam (trim/case/extra-space normalize) + selling price dono same.
 *  - Customer: naam same + phone (ho to) same; phone khaali ho to sirf naam.
 * Milta-julta naam ya alag rate = koi rok nahi (freedom-first).
 * 2 tak free, 3sre se pehle confirmation — ye file sirf ginati aur
 * faisla deti hai; dialog UI taraf (confirm) hota hai taaki ye pure
 * aur testable rahe.
 */

export const DUP_FREE_LIMIT = 2;

const normName = (s: string) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const normPhone = (s: string) => (s ?? '').replace(/\D/g, '');

/** Kitne maujooda products bilkul isi naam + isi rate ke hain. */
export function exactProductDupCount(
  products: Array<{ id?: string; name: string; price: number }>,
  name: string,
  price: number,
  excludeId?: string,
): number {
  const n = normName(name);
  if (!n) return 0;
  const p = +price;
  return products.filter(
    (x) => x.id !== excludeId && normName(x.name) === n && +x.price === p,
  ).length;
}

/** Kitne maujooda customers bilkul isi naam (+ phone ho to phone) ke hain. */
export function exactCustomerDupCount(
  customers: Array<{ id?: string; name: string; phone?: string }>,
  name: string,
  phone?: string,
  excludeId?: string,
): number {
  const n = normName(name);
  if (!n) return 0;
  const ph = normPhone(phone ?? '');
  return customers.filter((x) => {
    if (x.id === excludeId || normName(x.name) !== n) return false;
    // Phone dono taraf ho tabhi phone ginati me aata hai; warna naam hi exact hai.
    return !ph || !normPhone(x.phone ?? '') || normPhone(x.phone ?? '') === ph;
  }).length;
}

/** count = pehle se maujood exact duplicates. 3sra banane se pehle
 *  (count >= DUP_FREE_LIMIT) confirmation zaroori hai. */
export function dupNeedsConfirm(existingCount: number): boolean {
  return existingCount >= DUP_FREE_LIMIT;
}
