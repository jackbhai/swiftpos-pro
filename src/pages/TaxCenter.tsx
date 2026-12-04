import { useMemo, useState } from 'react';
import { FileSpreadsheet, Download, Printer, Percent, Building2, ReceiptText } from 'lucide-react';
import { useSales, usePOs } from '@/hooks/useData';
import { computeGstr3b, buildEinvoiceJson } from '@/lib/gst';
import { buildTallyXml, TALLY_GUIDE } from '@/lib/tally';
import { useUnlocked } from '@/lib/integrations';
import { gspGenerateIrn } from '@/lib/integrationsActions';
import { lt, useGuideLang } from '@/lib/guideLang';
import GuideLangToggle from '@/components/GuideLangToggle';
import { db } from '@/db/db';
import { toast } from '@/store/ui';
import { useCatalog } from '@/hooks/useCatalog';
import { money, num, dOnly, dt } from '@/lib/format';
import { downloadCSV, download } from '@/lib/csv';
import { Card, Stat, Input, Empty, Tabs, SectionTitle, Badge } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { printHTML } from '@/lib/receipt';
import type { Sale } from '@/db/types';
import { useT, tf } from '@/lib/i18n';

/** Tax centre — GSTR-1 style B2B/B2C summaries, HSN report and rate-wise breakup. */
export default function TaxCenter() {
  const tt = useT();
  const sales = useSales() || [];
  const pos = usePOs() || [];
  const { products } = useCatalog();
  const s = useSettings();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [tab, setTab] = useState<'summary' | 'b2b' | 'b2c' | 'hsn' | 'gstr3b' | 'tally'>('summary');
  const [lang] = useGuideLang();
  const gspOn = useUnlocked('gsp');

  const from = new Date(month + '-01T00:00:00').getTime();
  const to = new Date(new Date(from).getFullYear(), new Date(from).getMonth() + 1, 0, 23, 59, 59).getTime();

  const list = useMemo(() => sales.filter((x: Sale) => x.ts >= from && x.ts <= to && x.status !== 'void'), [sales, from, to]);
  const monthPos = useMemo(() => pos.filter((p: any) => { const t = p.ts || p.createdAt || 0; return t >= from && t <= to; }), [pos, from, to]);
  const g3b = useMemo(() => computeGstr3b(list, monthPos as any, s.taxInclusive), [list, monthPos, s.taxInclusive]);
  const hsnOf = useMemo(() => new Map(products.map((p: any) => [p.id, { hsn: p.hsn || '', unit: p.unit }])), [products]);

  const rateWise = useMemo(() => {
    const m = new Map<number, { taxable: number; tax: number; qty: number }>();
    list.forEach((x: Sale) => x.lines.forEach((l) => {
      const gross = l.price * l.qty - l.discount;
      const taxable = s.taxInclusive ? gross / (1 + l.gst / 100) : gross;
      const tax = s.taxInclusive ? gross - taxable : gross * (l.gst / 100);
      const c = m.get(l.gst) || { taxable: 0, tax: 0, qty: 0 };
      c.taxable += taxable; c.tax += tax; c.qty += l.qty;
      m.set(l.gst, c);
    }));
    return [...m].sort((a, b) => a[0] - b[0]);
  }, [list, s.taxInclusive]);

  const b2b = useMemo(() => list.filter((x: Sale) => x.customerId && (x as any).gstin), [list]);
  const b2c = useMemo(() => list.filter((x: Sale) => !b2b.includes(x)), [list, b2b]);

  const hsnRows = useMemo(() => {
    const m = new Map<string, { hsn: string; desc: string; qty: number; taxable: number; tax: number; rate: number }>();
    list.forEach((x: Sale) => x.lines.forEach((l) => {
      const meta: any = hsnOf.get(l.productId) || {};
      const key = (meta.hsn || 'NA') + ':' + l.gst;
      const gross = l.price * l.qty - l.discount;
      const taxable = s.taxInclusive ? gross / (1 + l.gst / 100) : gross;
      const c = m.get(key) || { hsn: meta.hsn || 'NA', desc: l.name, qty: 0, taxable: 0, tax: 0, rate: l.gst };
      c.qty += l.qty; c.taxable += taxable; c.tax += (s.taxInclusive ? gross - taxable : gross * (l.gst / 100));
      m.set(key, c);
    }));
    return [...m.values()].sort((a, b) => b.taxable - a.taxable);
  }, [list, hsnOf, s.taxInclusive]);

  const totalTaxable = rateWise.reduce((t, [, v]) => t + v.taxable, 0);
  const totalTax = rateWise.reduce((t, [, v]) => t + v.tax, 0);
  const cgst = totalTax / 2;
  const missingHsn = hsnRows.filter((r) => r.hsn === 'NA').length;

  const exportGstrJson = () => {
    const payload = {
      gstin: s.gstin || 'URP',
      fp: month.slice(5) + month.slice(0, 4),
      gt: +totalTaxable.toFixed(2),
      b2b: b2b.map((x: Sale) => ({
        ctin: (x as any).gstin || '', inv: [{ inum: x.invoiceNo, idt: dOnly(x.ts), val: +x.total.toFixed(2), pos: (s.gstin || '07').slice(0, 2), rchrg: 'N',
          itms: x.lines.map((l, i) => ({ num: i + 1, itm_det: { rt: l.gst, txval: +(l.price * l.qty - l.discount).toFixed(2), camt: +((l.price * l.qty - l.discount) * l.gst / 200).toFixed(2), samt: +((l.price * l.qty - l.discount) * l.gst / 200).toFixed(2) } })) }],
      })),
      b2cs: rateWise.map(([rate, v]) => ({ sply_ty: 'INTRA', typ: 'OE', pos: (s.gstin || '07').slice(0, 2), rt: rate, txval: +v.taxable.toFixed(2), camt: +(v.tax / 2).toFixed(2), samt: +(v.tax / 2).toFixed(2) })),
      hsn: { data: hsnRows.map((r, i) => ({ num: i + 1, hsn_sc: r.hsn, desc: r.desc.slice(0, 30), qty: +r.qty.toFixed(2), txval: +r.taxable.toFixed(2), rt: r.rate, camt: +(r.tax / 2).toFixed(2), samt: +(r.tax / 2).toFixed(2) })) },
    };
    download(`gstr1-${month}.json`, JSON.stringify(payload, null, 2), 'application/json');
  };

  const printReturn = () => printHTML(`<html><head><meta charset="utf-8"><title>GST summary ${month}</title><style>
    body{font-family:system-ui,Arial;padding:22px;color:#111;max-width:760px;margin:auto}
    table{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px}td,th{border:1px solid #ccc;padding:6px}.r{text-align:right}
    .muted{color:#666;font-size:11px}</style></head><body>
    <h2 style="margin:0">${s.shopName || 'Shop'} — GST summary</h2>
    <p class=muted>GSTIN: ${s.gstin || '—'} · Period: ${month} · Generated ${dt(Date.now())}</p>
    <h3 style="font-size:14px">Rate-wise outward supplies</h3>
    <table><thead><tr><th>Rate</th><th class=r>Taxable</th><th class=r>CGST</th><th class=r>SGST</th><th class=r>Total tax</th></tr></thead><tbody>
    ${rateWise.map(([rate, v]) => `<tr><td>${rate}%</td><td class=r>${v.taxable.toFixed(2)}</td><td class=r>${(v.tax / 2).toFixed(2)}</td><td class=r>${(v.tax / 2).toFixed(2)}</td><td class=r>${v.tax.toFixed(2)}</td></tr>`).join('')}
    <tr><td><b>Total</b></td><td class=r><b>${totalTaxable.toFixed(2)}</b></td><td class=r><b>${cgst.toFixed(2)}</b></td><td class=r><b>${cgst.toFixed(2)}</b></td><td class=r><b>${totalTax.toFixed(2)}</b></td></tr>
    </tbody></table>
    <h3 style="font-size:14px">HSN summary</h3>
    <table><thead><tr><th>HSN</th><th>Description</th><th class=r>Qty</th><th class=r>Taxable</th><th class=r>Rate</th><th class=r>Tax</th></tr></thead><tbody>
    ${hsnRows.slice(0, 100).map((r) => `<tr><td>${r.hsn}</td><td>${r.desc}</td><td class=r>${r.qty.toFixed(2)}</td><td class=r>${r.taxable.toFixed(2)}</td><td class=r>${r.rate}%</td><td class=r>${r.tax.toFixed(2)}</td></tr>`).join('')}
    </tbody></table>
    <p class=muted>Computed from ${list.length} invoices. Please verify with your accountant before filing.</p></body></html>`);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Taxable value')} value={money(totalTaxable, s.currency)} tone="brand" icon={<FileSpreadsheet size={16} />} sub={tf('{n} invoices', { n: num(list.length) })} />
        <Stat label={tt('Total tax')} value={money(totalTax, s.currency)} tone="warn" icon={<Percent size={16} />} />
        <Stat label="CGST / SGST" value={money(cgst, s.currency)} tone="ok" sub={tt('each')} />
        <Stat label={tt('B2B invoices')} value={num(b2b.length)} tone="brand" icon={<Building2 size={16} />} />
      </div>

      <Card>
        <SectionTitle title={tt('Tax centre')} sub={tt('GSTR-1 style summary, HSN report aur JSON export — accountant ko bas bhej dijiye')}
          right={<div className="flex flex-wrap gap-2">
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9" />
            <button className="btn-soft" onClick={printReturn}><Printer size={15} /> {tt('Print')}</button>
            <button className="btn-primary" onClick={exportGstrJson}><Download size={15} /> GSTR-1 JSON</button>
          </div>} />
        <Tabs active={tab} onChange={(t) => setTab(t as any)} tabs={[
          { id: 'summary', label: tt('Rate-wise') }, { id: 'b2b', label: 'B2B', count: b2b.length },
          { id: 'b2c', label: 'B2C', count: b2c.length }, { id: 'hsn', label: 'HSN', count: hsnRows.length },
          { id: 'gstr3b', label: 'GSTR-3B' }, { id: 'tally', label: tt('Tally Export') },
        ]} />
        {missingHsn > 0 && <p className="mt-2 rounded-xl border border-warn/30 bg-warn/10 p-2.5 text-[11px] text-warn">
          {tf('{n} line groups have no HSN code. Inventory me HSN bhar dijiye — filing ke liye zaroori hai.', { n: missingHsn })}
        </p>}
      </Card>

      {list.length === 0 ? <Empty title={tt('No invoices in this period')} sub={tt('Doosra mahina choose kijiye.')} icon={<ReceiptText size={22} />} /> : (
        <>
          {tab === 'summary' && (
            <Card pad={false}>
              <div className="flex items-center justify-between p-3">
                <SectionTitle title={tt('Rate-wise outward supplies')} />
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV(`gst-ratewise-${month}.csv`, rateWise.map(([rate, v]) => ({
                  rate: rate + '%', qty: +v.qty.toFixed(2), taxable: +v.taxable.toFixed(2), cgst: +(v.tax / 2).toFixed(2), sgst: +(v.tax / 2).toFixed(2), total_tax: +v.tax.toFixed(2),
                })))}><Download size={13} /> CSV</button>
              </div>
              {rateWise.map(([rate, v]) => (
                <div key={rate} className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs last:border-0">
                  <Badge tone="brand">{rate}%</Badge>
                  <span className="min-w-0 flex-1 text-ink3">{tf('{q} units', { q: v.qty.toFixed(2) })}</span>
                  <span className="w-28 text-right font-mono text-ink">{money(v.taxable, s.currency)}</span>
                  <span className="w-24 text-right font-mono text-ink3">{money(v.tax / 2, s.currency)}</span>
                  <span className="w-24 text-right font-mono text-ink3">{money(v.tax / 2, s.currency)}</span>
                  <span className="w-24 text-right font-mono font-bold text-warn">{money(v.tax, s.currency)}</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-line p-3 text-sm font-bold text-ink">
                <span>{tt('Total tax payable')}</span><span className="font-mono">{money(totalTax, s.currency)}</span>
              </div>
            </Card>
          )}

          {tab === 'gstr3b' && (
            <Card>
              <SectionTitle title={tt('GSTR-3B — mahine ka saar')} sub={tt('Bahari supply par tax − khareed ka ITC = net dena. Filing se pehle accountant se pakka kijiye.')} />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label={tt('Outward taxable')} value={money(g3b.outwardTaxable, s.currency)} tone="brand" />
                <Stat label={tt('Output tax')} value={money(g3b.outwardTax, s.currency)} tone="warn" />
                <Stat label={tt('ITC (khareed)')} value={money(g3b.itc, s.currency)} tone="ok" sub={tf('{n} received POs', { n: g3b.purchaseCount })} />
                <Stat label={tt('Net tax payable')} value={money(g3b.netPayable, s.currency)} tone="bad" />
              </div>
              <div className="mt-3 overflow-hidden rounded-xl border border-line">
                {g3b.byRate.map((r) => (
                  <div key={r.rate} className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs last:border-0">
                    <Badge tone="brand">{r.rate}%</Badge>
                    <span className="flex-1 text-ink3">{tt('Taxable')}</span>
                    <span className="w-28 text-right font-mono text-ink">{money(r.taxable, s.currency)}</span>
                    <span className="w-24 text-right font-mono text-warn">{money(r.tax, s.currency)}</span>
                  </div>
                ))}
              </div>
              <button className="btn-soft mt-3" onClick={() => download(`gstr3b-${month}.json`, JSON.stringify({ period: month, gstin: s.gstin, ...g3b }, null, 2), 'application/json')}><Download size={14} /> GSTR-3B summary JSON</button>
            </Card>
          )}

          {tab === 'tally' && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <SectionTitle title={tt('Tally Export')} sub={tt('Sales + Purchase vouchers — Tally Prime / ERP 9 import format (XML)')} />
                <GuideLangToggle />
              </div>
              <p className="rounded-xl bg-surface2 p-3 text-sm leading-relaxed text-ink2">{lt(TALLY_GUIDE, lang)}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-primary" onClick={() => download(`tally-vouchers-${month}.xml`, buildTallyXml(list, monthPos as any, { shopName: s.shopName, gstin: s.gstin }), 'application/xml')}><Download size={15} /> {tf('Tally XML download ({a} sales · {b} purchases)', { a: list.length, b: monthPos.length })}</button>
                <button className="btn-soft" onClick={() => downloadCSV(`sales-register-${month}.csv`, list.map((x: Sale) => ({ invoice: x.invoiceNo, date: dOnly(x.ts), customer: x.customerName || 'Walk-in', taxable: +x.taxable.toFixed(2), tax: +x.gstAmount.toFixed(2), total: +x.total.toFixed(2) })))}>{tt('Sales register CSV')}</button>
                <button className="btn-soft" onClick={() => downloadCSV(`purchase-register-${month}.csv`, (monthPos as any[]).map((p) => ({ po: p.poNo || p.id, date: dOnly(p.ts || p.createdAt || Date.now()), vendor: p.vendorName || '', total: +(p.lines || []).reduce((t: number, l: any) => t + (l.cost || 0) * (l.qty || 0), 0).toFixed(2), status: p.status })))}>{tt('Purchase register CSV')}</button>
              </div>
            </Card>
          )}

          {(tab === 'b2b' || tab === 'b2c') && (
            <Card pad={false}>
              <div className="flex items-center justify-between p-3">
                <SectionTitle title={tab === 'b2b' ? tt('B2B invoices (registered buyers)') : tt('B2C invoices')} />
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV(`gst-${tab}-${month}.csv`, (tab === 'b2b' ? b2b : b2c).map((x: Sale) => ({
                  invoice: x.invoiceNo, date: dOnly(x.ts), customer: x.customerName || 'Walk-in', taxable: +(x.taxable).toFixed(2), tax: +x.gstAmount.toFixed(2), total: +x.total.toFixed(2), mode: x.payMode,
                })))}><Download size={13} /> CSV</button>
              </div>
              {(tab === 'b2b' ? b2b : b2c).slice(0, 300).map((x: Sale) => (
                <div key={x.id} className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs last:border-0">
                  <span className="w-28 shrink-0 font-semibold text-ink">{x.invoiceNo}</span>
                  <span className="w-24 shrink-0 text-ink3">{dOnly(x.ts)}</span>
                  <span className="min-w-0 flex-1 truncate text-ink2">{x.customerName || tt('Walk-in')}</span>
                  <span className="w-24 text-right font-mono text-ink3">{money(x.taxable, s.currency)}</span>
                  <span className="w-20 text-right font-mono text-warn">{money(x.gstAmount, s.currency)}</span>
                  <span className="w-24 text-right font-mono font-bold text-ink">{money(x.total, s.currency)}</span>
                  {tab === 'b2b' && (
                    <span className="flex shrink-0 gap-1">
                      <button className="btn-ghost px-2 py-1 text-[11px]" title={tt('E-invoice JSON (IRN-ready format) download')}
                        onClick={() => download(`einvoice-${x.invoiceNo}.json`, JSON.stringify(buildEinvoiceJson(x, { shopName: s.shopName, gstin: s.gstin, address: s.address }, { name: x.customerName || "Buyer", gstin: (x as any).gstin, address: (x as any).customerAddress }, s.taxInclusive), null, 2), 'application/json')}>e-Inv JSON</button>
                      {gspOn && !x.irn && <button className="btn-ghost px-2 py-1 text-[11px] text-brand" title={tt('GSP se IRN banao')}
                        onClick={async () => { const r = await gspGenerateIrn(buildEinvoiceJson(x, { shopName: s.shopName, gstin: s.gstin, address: s.address }, { name: x.customerName || "Buyer", gstin: (x as any).gstin, address: (x as any).customerAddress }, s.taxInclusive)); if (r.ok && r.irn) { await db.sales.update(x.id, { irn: r.irn }); toast(tf('IRN ban gaya: {irn}…', { irn: r.irn.slice(0, 18) })); } else toast(r.message, 'err'); }}>{tt('IRN banao')}</button>}
                      {x.irn && <Badge tone="ok">IRN ✓</Badge>}
                    </span>
                  )}
                </div>
              ))}
            </Card>
          )}

          {tab === 'hsn' && (
            <Card pad={false}>
              <div className="flex items-center justify-between p-3">
                <SectionTitle title={tt('HSN-wise summary')} sub={tt('Table 12 of GSTR-1')} />
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV(`gst-hsn-${month}.csv`, hsnRows.map((r) => ({
                  hsn: r.hsn, description: r.desc, qty: +r.qty.toFixed(2), rate: r.rate, taxable: +r.taxable.toFixed(2), tax: +r.tax.toFixed(2),
                })))}><Download size={13} /> CSV</button>
              </div>
              {hsnRows.slice(0, 300).map((r, i) => (
                <div key={i} className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs last:border-0">
                  <span className={`w-20 shrink-0 font-mono ${r.hsn === 'NA' ? 'text-bad' : 'text-ink3'}`}>{r.hsn}</span>
                  <span className="min-w-0 flex-1 truncate text-ink2">{r.desc}</span>
                  <span className="w-16 text-right font-mono text-ink3">{r.qty.toFixed(1)}</span>
                  <span className="w-12 text-right text-ink3">{r.rate}%</span>
                  <span className="w-24 text-right font-mono text-ink">{money(r.taxable, s.currency)}</span>
                  <span className="w-20 text-right font-mono text-warn">{money(r.tax, s.currency)}</span>
                </div>
              ))}
            </Card>
          )}
        </>
      )}

      <Card>
        <SectionTitle title={tt('Filing checklist')} />
        <ul className="space-y-1 text-[11px] text-ink3">
          <li>• {tt('GSTIN in Settings → Store:')} <b className="text-ink">{s.gstin || tt('not set')}</b></li>
          <li>• {tt('Prices are treated as')} <b className="text-ink">{s.taxInclusive ? tt('tax-inclusive') : tt('tax-exclusive')}</b> {tt('(Settings → Billing)')}</li>
          <li>• {tt('Intra-state supplies split CGST/SGST equally; change state code in Settings for IGST cases')}</li>
          <li>• {tt('Always cross-check the generated JSON with your accountant before uploading to the GST portal')}</li>
        </ul>
      </Card>
    </div>
  );
}
