/**
 * Phase G5 — GSTR-3B summary + e-invoice (IRN-ready) JSON.
 * 3B: bahar gayi supply par tax (sales) − khareed par ITC = net dena.
 * E-invoice JSON: IRP schema ke hisaab se taiyaar format — GSP jodne par
 * isi par IRN banta hai; bina GSP ke bhi ye file download hoti hai.
 */
import type { Sale, PurchaseOrder } from '@/db/types';

export interface Gstr3b {
  outwardTaxable: number; outwardTax: number; exempt: number;
  itc: number; itcTaxable: number;
  netPayable: number; salesCount: number; purchaseCount: number;
  byRate: { rate: number; taxable: number; tax: number }[];
}

const rateOf = (l: any) => Number(l.gst ?? l.taxRate ?? 0);
const lineTaxable = (l: any) => {
  const gross = (l.price || 0) * (l.qty || 0) - (l.discount || 0);
  const rate = rateOf(l);
  // App tax-inclusive default hai: taxable = gross / (1 + rate/100)
  return rate > 0 ? gross / (1 + rate / 100) : gross;
};

export function computeGstr3b(sales: Sale[], purchases: PurchaseOrder[]): Gstr3b {
  const byRateMap = new Map<number, { taxable: number; tax: number }>();
  let outwardTaxable = 0, outwardTax = 0, exempt = 0;
  const valid = sales.filter((s) => s.status !== 'void' && s.status !== 'refunded');
  for (const s of valid) {
    for (const l of s.lines as any[]) {
      const taxable = lineTaxable(l);
      const rate = rateOf(l);
      const tax = taxable * rate / 100;
      outwardTaxable += taxable; outwardTax += tax;
      if (rate === 0) exempt += taxable;
      const cur = byRateMap.get(rate) || { taxable: 0, tax: 0 };
      cur.taxable += taxable; cur.tax += tax; byRateMap.set(rate, cur);
    }
  }
  let itc = 0, itcTaxable = 0;
  const received = purchases.filter((p: any) => p.status === 'received' || p.status === 'partial');
  for (const p of received) {
    for (const l of (p as any).lines || []) {
      const taxable = lineTaxable(l);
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

/** IRP e-invoice schema (Version 1.1) ke hisaab se taiyaar JSON. */
export function buildEinvoiceJson(sale: Sale, shop: { shopName: string; gstin: string; address: string }, buyer: { name: string; gstin?: string; address?: string; stateCode?: string }) {
  const items = (sale.lines as any[]).map((l, i) => {
    const rate = rateOf(l);
    const taxable = lineTaxable(l);
    const tax = taxable * rate / 100;
    return {
      SlNo: String(i + 1), PrdDesc: l.name, IsServc: l.kind === 'service' ? 'Y' : 'N',
      HsnCd: l.hsn || '9997', Qty: l.qty, Unit: 'NOS', UnitPrice: Math.round((l.price || 0) * 100) / 100,
      TotAmt: Math.round(((l.price || 0) * (l.qty || 0)) * 100) / 100,
      Discount: Math.round((l.discount || 0) * 100) / 100,
      AssAmt: Math.round(taxable * 100) / 100, GstRt: rate,
      IgstAmt: Math.round(tax * 100) / 100, CgstAmt: 0, SgstAmt: 0,
      TotItemVal: Math.round((taxable + tax) * 100) / 100,
    };
  });
  const totAss = items.reduce((t, x) => t + x.AssAmt, 0);
  const totTax = items.reduce((t, x) => t + x.IgstAmt, 0);
  return {
    Version: '1.1',
    TranDtls: { TaxSch: 'GST', SupTyp: buyer.gstin ? 'B2B' : 'B2C', IgstOnIntra: 'N' },
    DocDtls: { Typ: 'INV', No: sale.invoiceNo.slice(0, 16), Dt: new Date(sale.ts).toLocaleDateString('en-GB').replace(/\//g, '/') },
    SellerDtls: { Gstin: shop.gstin, LglNm: shop.shopName, Addr1: shop.address, Loc: '', Pin: 110001, Stcd: (shop.gstin || '07').slice(0, 2) },
    BuyerDtls: { Gstin: buyer.gstin || 'URP', LglNm: buyer.name, Addr1: buyer.address || '', Loc: '', Pin: 110001, Stcd: buyer.stateCode || (buyer.gstin || '07').slice(0, 2), Pos: buyer.stateCode || (buyer.gstin || '07').slice(0, 2) },
    ItemList: items,
    ValDtls: { AssVal: Math.round(totAss * 100) / 100, CgstVal: 0, SgstVal: 0, IgstVal: Math.round(totTax * 100) / 100, TotInvVal: Math.round(sale.total * 100) / 100, RndOffAmt: sale.roundOff || 0 },
  };
}
