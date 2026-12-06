/**
 * Phase G5 — GSTR-3B summary + e-invoice (IRN-ready) JSON.
 * 3B: bahar gayi supply par tax (sales) − khareed par ITC = net dena.
 * E-invoice JSON: IRP schema ke hisaab se taiyaar format — GSP jodne par
 * isi par IRN banta hai; bina GSP ke bhi ye file download hoti hai.
 */
import type { Sale, PurchaseOrder } from '@/db/types';
import { lineUnitPrice } from './rms';

export interface Gstr3b {
  outwardTaxable: number; outwardTax: number; exempt: number;
  itc: number; itcTaxable: number;
  netPayable: number; salesCount: number; purchaseCount: number;
  byRate: { rate: number; taxable: number; tax: number }[];
}

const rateOf = (l: any) => Number(l.gst ?? l.taxRate ?? 0);
const unitRateOf = (l: any) => (typeof l.price === 'number' ? lineUnitPrice(l) : Number(l.cost ?? 0));
const lineTaxable = (l: any, taxInclusive = true) => {
  const gross = Math.max(0, unitRateOf(l) * (l.qty || 0) - (l.discount || 0));
  const rate = rateOf(l);
  // Dukaan ki asal setting par nirbhar: inclusive ho to keemat ke
  // andar ka tax alag karo; exclusive ho to gross hi taxable hai.
  // (Pehle ye hamesha inclusive maanta tha — exclusive dukaan ka
  // GSTR-3B hamesha galat ata tha.)
  return taxInclusive && rate > 0 ? gross / (1 + rate / 100) : gross;
};

/** 6-ank ka PIN pate (address) se nikalo — na mile to null. */
export function pinFromAddress(address?: string): number | null {
  const m = (address || '').match(/\b(\d{6})\b/);
  return m ? Number(m[1]) : null;
}

export function computeGstr3b(sales: Sale[], purchases: PurchaseOrder[], taxInclusive = true): Gstr3b {
  const byRateMap = new Map<number, { taxable: number; tax: number }>();
  let outwardTaxable = 0, outwardTax = 0, exempt = 0;
  /* EK hi hisaab-source (review sudhaar): pehle GSTR-3B bill ki
   * lines se dobara ginata tha — bill-level discount aur coupon
   * usme gayab ho jate the aur rakam bill/Tax Centre se kabhi
   * milti hi nahi thi. Ab headline rakam SALE par darj
   * taxable/gstAmount se ati hai (jo computeTotals ne bill ke
   * samay lagayi thi — discount/coupon samet). Partial-refund
   * wali sale aanupaatik kam ginni jati hai; poori refund aur
   * void bilkul nahi (pehle jagah-jagah alag bartav tha). */
  const valid = sales.filter((s) => s.status !== 'void' && s.status !== 'refunded');
  for (const s of valid) {
    const refunded = Math.min(s.refundedAmount || 0, s.total);
    const effFactor = s.total > 0 ? (s.total - refunded) / s.total : 0;
    // Sale par darj taxable/gstAmount hi asal source hai; purani
    // rows (jinpar ye darj nahi) ke liye lines se hi nikaal lo —
    // hisaab ek hi rahe, data purana ho ya naya.
    const lineTaxableSum = (s.lines as any[]).reduce((t, l) => t + lineTaxable(l, taxInclusive), 0);
    const lineTaxSum = (s.lines as any[]).reduce((t, l) => t + lineTaxable(l, taxInclusive) * rateOf(l) / 100, 0);
    const effTaxable = (typeof s.taxable === 'number' ? s.taxable : lineTaxableSum) * effFactor;
    const effTax = (typeof s.gstAmount === 'number' ? s.gstAmount : lineTaxSum) * effFactor;
    outwardTaxable += effTaxable; outwardTax += effTax;
    // Rate-wise vibhajan lines se — par kul wahi jo sale par darj
    // hai: lines ke yog par ek factor laga kar milan pakka.
    const lineSum = lineTaxableSum;
    const f = lineSum > 0 ? effTaxable / lineSum : 0;
    for (const l of s.lines as any[]) {
      const taxable = lineTaxable(l, taxInclusive) * f;
      const rate = rateOf(l);
      const tax = taxable * rate / 100;
      if (rate === 0) exempt += taxable;
      const cur = byRateMap.get(rate) || { taxable: 0, tax: 0 };
      cur.taxable += taxable; cur.tax += tax; byRateMap.set(rate, cur);
    }
  }
  let itc = 0, itcTaxable = 0;
  const received = purchases.filter((p: any) => p.status === 'received' || p.status === 'partial');
  for (const p of received) {
    const rows = (p as any).lines || (p as any).items || [];
    for (const l of rows) {
      const taxable = lineTaxable(l, taxInclusive);
      itcTaxable += taxable; itc += taxable * rateOf(l) / 100;
    }
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    outwardTaxable: r2(outwardTaxable), outwardTax: r2(outwardTax), exempt: r2(exempt),
    itc: r2(itc), itcTaxable: r2(itcTaxable),
    netPayable: r2(Math.max(0, outwardTax - itc)),
    salesCount: valid.length, purchaseCount: received.length,
    byRate: [...byRateMap.entries()].sort((a, b) => a[0] - b[0]).map(([rate, v]) => ({ rate, taxable: r2(v.taxable), tax: r2(v.tax) })),
  };
}

/** IRP e-invoice schema (Version 1.1) ke hisaab se taiyaar JSON.
 * Sudhaar (Dec 2026 review): pehle har bill par IGST lag jata tha
 * (same-state me bhi) aur PIN dono taraf 110001 fixed tha — filing
 * me galat jata. Ab: seller/buyer ke rajya (GSTIN ke pehle 2 ank;
 * buyer ka rajya na mile to seller ka rajya — B2C ki aam
 * jagah-aapoorti dhara) ki tulna se CGST+SGST (aadha-aadha) ya
 * IGST, aur PIN asal pate se nikala jata hai. */
export function buildEinvoiceJson(sale: Sale, shop: { shopName: string; gstin: string; address: string }, buyer: { name: string; gstin?: string; address?: string; stateCode?: string }, taxInclusive = true) {
  const sellerState = (shop.gstin || '').slice(0, 2) || '07';
  const buyerState = buyer.stateCode || (buyer.gstin || '').slice(0, 2) || sellerState;
  const intra = sellerState === buyerState;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const items = (sale.lines as any[]).map((l, i) => {
    const rate = rateOf(l);
    const unitPrice = unitRateOf(l);
    const taxable = lineTaxable(l, taxInclusive);
    const tax = r2(taxable * rate / 100);
    const cgst = intra ? r2(tax / 2) : 0;
    const sgst = intra ? r2(tax - cgst) : 0;
    return {
      SlNo: String(i + 1), PrdDesc: l.name, IsServc: l.kind === 'service' ? 'Y' : 'N',
      HsnCd: l.hsn || '9997', Qty: l.qty, Unit: 'NOS', UnitPrice: r2(unitPrice),
      TotAmt: r2(unitPrice * (l.qty || 0)),
      Discount: r2(l.discount || 0),
      AssAmt: r2(taxable), GstRt: rate,
      IgstAmt: intra ? 0 : tax,
      CgstAmt: cgst, SgstAmt: sgst,
      TotItemVal: r2(taxable + tax),
    };
  });
  const totAss = items.reduce((t, x) => t + x.AssAmt, 0);
  const totIgst = items.reduce((t, x) => t + x.IgstAmt, 0);
  const totCgst = items.reduce((t, x) => t + x.CgstAmt, 0);
  const totSgst = items.reduce((t, x) => t + x.SgstAmt, 0);
  return {
    Version: '1.1',
    TranDtls: { TaxSch: 'GST', SupTyp: buyer.gstin ? 'B2B' : 'B2C', IgstOnIntra: 'N' },
    DocDtls: { Typ: 'INV', No: sale.invoiceNo.slice(0, 16), Dt: new Date(sale.ts).toLocaleDateString('en-GB').replace(/\//g, '/') },
    SellerDtls: { Gstin: shop.gstin, LglNm: shop.shopName, Addr1: shop.address, Loc: '', Pin: pinFromAddress(shop.address) ?? 110001, Stcd: sellerState },
    BuyerDtls: { Gstin: buyer.gstin || 'URP', LglNm: buyer.name, Addr1: buyer.address || '', Loc: '', Pin: pinFromAddress(buyer.address) ?? pinFromAddress(shop.address) ?? 110001, Stcd: buyerState, Pos: buyerState },
    ItemList: items,
    ValDtls: { AssVal: r2(totAss), CgstVal: r2(totCgst), SgstVal: r2(totSgst), IgstVal: r2(totIgst), TotInvVal: r2(sale.total), RndOffAmt: sale.roundOff || 0 },
  };
}
