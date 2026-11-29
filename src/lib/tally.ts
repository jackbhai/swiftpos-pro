/**
 * Phase G5 — Tally export. Sales aur Purchase registers Tally ke import
 * format (XML vouchers) me — accountant seedha Tally Prime / ERP 9 me
 * "Import Data → Vouchers" se daal sakta hai.
 */
import type { Sale, PurchaseOrder } from '@/db/types';

const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const d8 = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function buildTallyXml(sales: Sale[], purchases: PurchaseOrder[], shop: { shopName: string; gstin: string }): string {
  const vouchers: string[] = [];
  for (const s of sales.filter((x) => x.status !== 'void')) {
    const party = esc(s.customerName || 'Cash');
    const lines = (s.lines as any[]).map((l) => `
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>${esc(l.name)}</STOCKITEMNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <RATE>${r2(l.price)}/Nos</RATE>
          <AMOUNT>${r2((l.price || 0) * (l.qty || 0) - (l.discount || 0))}</AMOUNT>
          <ACTUALQTY>${l.qty || 0} Nos</ACTUALQTY>
          <BILLEDQTY>${l.qty || 0} Nos</BILLEDQTY>
        </ALLINVENTORYENTRIES.LIST>`).join('');
    vouchers.push(`
      <VOUCHER VCHTYPE="Sales" ACTION="Create">
        <DATE>${d8(s.ts)}</DATE>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>${esc(s.invoiceNo)}</VOUCHERNUMBER>
        <PARTYLEDGERNAME>${party}</PARTYLEDGERNAME>
        <PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${party}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-${r2(s.total)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Sales @ GST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>${r2(s.total)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>${lines}
      </VOUCHER>`);
  }
  for (const p of purchases.filter((x: any) => x.status === 'received' || x.status === 'partial')) {
    const party = esc((p as any).vendorName || 'Supplier');
    const total = r2(((p as any).lines || []).reduce((t: number, l: any) => t + (l.cost || l.price || 0) * (l.qty || 0), 0));
    vouchers.push(`
      <VOUCHER VCHTYPE="Purchase" ACTION="Create">
        <DATE>${d8((p as any).ts || Date.now())}</DATE>
        <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
        <VOUCHERNUMBER>${esc((p as any).poNo || p.id)}</VOUCHERNUMBER>
        <PARTYLEDGERNAME>${party}</PARTYLEDGERNAME>
        <PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${party}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>${total}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Purchase @ GST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-${total}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${esc(shop.shopName)}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>
      <REQUESTDATA><TALLYMESSAGES xmlns:UDF="TallyUDF">${vouchers.join('')}
      </TALLYMESSAGES></REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

export const TALLY_GUIDE = {
  hi: 'यह XML file Tally Prime / ERP 9 में ऐसे जाएगी: Gateway of Tally → Import → Vouchers → file चुनो। पहले Tally में "Sales @ GST" और "Purchase @ GST" नाम के ledger और अपने stock items बना लेना — नाम बिल्कुल same होने चाहिए।',
  hinglish: 'Ye XML file Tally Prime / ERP 9 me aise jayegi: Gateway of Tally → Import → Vouchers → file chuno. Pehle Tally me "Sales @ GST" aur "Purchase @ GST" naam ke ledger aur apne stock items bana lena — naam bilkul same hone chahiye.',
  en: 'Import this XML in Tally Prime / ERP 9 via: Gateway of Tally → Import → Vouchers → choose the file. First create ledgers named "Sales @ GST" and "Purchase @ GST" and your stock items in Tally — names must match exactly.',
};
