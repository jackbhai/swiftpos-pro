/* ── Receipt / invoice template engine ──────────────────────────────
   21 built-in templates + user-uploaded custom templates.
   Templates are HTML with {{tokens}}, {{#items}}…{{/items}} loops and
   {{#if token}}…{{/if}} blocks — no framework, printable anywhere. */

import type { Sale } from '@/db/types';
import type { Settings } from '@/store/settings';
import { code128DataUri } from './barcode';
import { billContextLabels, sectionLang, payModeLabel, channelLabel, totalInWords, youSavedToday } from './billLang';

export interface TemplateDef {
  id: string; name: string; paper: '58mm' | '80mm' | 'A4'; group: 'Thermal' | 'A4 / Invoice' | 'Specialised';
  desc: string; html: string; custom?: boolean;
}

/* ── rendering context ─────────────────────────────────────────── */

export interface RenderExtras { upiQr?: string; upiId?: string; copyLabel?: string; logo?: string }

/** 3-decimal quantity for weighed goods (mithai / namkeen) — 0.250, 1.500, 2.000. */
export const fmtQty3 = (q: number) => (Number.isFinite(q) ? q : 0).toFixed(3);

/** Token / queue number: captured meta first, else the numeric tail of the bill no. (INV-00042 → 42). */
export function tokenNo(sale: Sale): string {
  const m: any = sale.meta ?? {};
  const raw = m.token ?? m.tokenNo ?? m.token_no ?? m.tableNo ?? '';
  if (raw !== '' && raw !== undefined && raw !== null) return String(raw);
  const tail = String(sale.invoiceNo ?? '').match(/(\d+)\D*$/);
  return tail ? String(parseInt(tail[1], 10)) : '';
}

export interface GstSummaryRow { rate: number; taxable: number; cgst: number; sgst: number }

/** Rate-wise GST split (5% / 12% / 18% …) with bill-level discounts spread proportionally — the
 *  "GST SUMMARY" block halwai bills print under the total. */
export function gstSummary(sale: Sale, taxInclusive = true): { rows: GstSummaryRow[]; lines: (GstSummaryRow & { idx: number })[] } {
  const gross = sale.lines.reduce((t, l) => t + l.price * l.qty, 0);
  const itemDisc = sale.lines.reduce((t, l) => t + (l.discount || 0), 0);
  const afterItem = Math.max(0, gross - itemDisc);
  const net = Math.max(0, afterItem - (sale.billDiscount || 0) - (sale.couponValue || 0));
  const ratio = afterItem > 0 ? net / afterItem : 0;
  const byRate = new Map<number, GstSummaryRow>();
  const lines: (GstSummaryRow & { idx: number })[] = [];
  sale.lines.forEach((l, idx) => {
    const lineNet = (l.price * l.qty - (l.discount || 0)) * ratio;
    const rate = l.gst || 0;
    const tax = taxInclusive ? (lineNet * rate) / (100 + rate) : (lineNet * rate) / 100;
    const taxable = taxInclusive ? lineNet - tax : lineNet;
    const row = { idx, rate, taxable: r2(taxable), cgst: r2(tax / 2), sgst: r2(tax / 2) };
    lines.push(row);
    const acc = byRate.get(rate) ?? { rate, taxable: 0, cgst: 0, sgst: 0 };
    acc.taxable += taxable; acc.cgst += tax / 2; acc.sgst += tax / 2;
    byRate.set(rate, acc);
  });
  const rows = [...byRate.values()]
    .map((r) => ({ ...r, taxable: r2(r.taxable), cgst: r2(r.cgst), sgst: r2(r.sgst) }))
    .sort((a, b) => a.rate - b.rate);
  return { rows, lines };
}
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Bill par CGST/SGST ka bantwara — calc.ts wala hi niyam: pehla
 *  aadha CGST, bacha hua (odd paisa samet) SGST, taaki bill par
 *  CGST + SGST = kul GST hamesha aankh se mile. */
export const cgstOf = (sale: Pick<Sale, 'gstAmount'>): number => +((sale.gstAmount ?? 0) / 2).toFixed(2);
export const sgstOf = (sale: Pick<Sale, 'gstAmount'>): number => +((sale.gstAmount ?? 0) - cgstOf(sale)).toFixed(2);

export function buildContext(sale: Sale, s: Settings, x: RenderExtras = {}) {
  const cur = s.currency;
  const fx = (n: number) => (s.currencyPosition === 'after'
    ? `${(n ?? 0).toFixed(s.decimals)}${cur}` : `${cur}${(n ?? 0).toFixed(s.decimals)}`);
  const d = new Date(sale.ts);
  const items = sale.lines.map((l, i) => ({
    sr: i + 1, name: l.name, qty: l.qty, unit: l.unit, hsn: (l as any).hsn ?? '',
    rate: fx(l.price), mrp: fx(l.basePrice), gst: l.gst + '%',
    disc: l.discount ? fx(l.discount) : '',
    amount: fx(l.price * l.qty - (l.discount || 0)),
    kind: l.kind ?? 'product',
    duration: l.durationMin ? `${l.durationMin} min` : '',
    worker: l.workerName ?? '',
    // Per-line capture (batch, expiry, stylist…) + the performing worker
    // ("Haircut — by Rahul") print under the item name.
    note: [l.note, ...(l.workerName && s.workerNameOnBill !== false ? [`${billContextLabels(s).i_by} ${l.workerName}`] : []),
      ...(l.meta ? Object.entries(l.meta).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`) : [])]
      .filter(Boolean).join(' · '),
  }));
  const savings = (sale.itemDiscount || 0) + (sale.billDiscount || 0) + (sale.couponValue || 0);
  const anySale: any = sale;
  const gstRows = gstSummary(sale, s.taxInclusive !== false);
  const lineTax = new Map(gstRows.lines.map((l) => [l.idx, l]));
  const items3raw = items.map((it, i) => {
    const lt = lineTax.get(i);
    return {
      ...it, qty3: fmtQty3(it.qty), group_head: '',
      taxable: fx(lt?.taxable ?? 0), cgst_amt: fx(lt?.cgst ?? 0), sgst_amt: fx(lt?.sgst ?? 0),
    };
  });
  // Dual-catalogue bills: when a bill mixes services and products, print the
  // two groups separately (products first, then services) with a group head
  // on the first row of each group. Single-kind bills keep billing order.
  const hasServices = items3raw.some((it) => it.kind === 'service');
  const hasProducts = items3raw.some((it) => it.kind !== 'service');
  const hasBothKinds = hasServices && hasProducts;
  let items3 = items3raw;
  if (hasBothKinds) {
    const prods = items3raw.filter((it) => it.kind !== 'service');
    const svcs = items3raw.filter((it) => it.kind === 'service');
    const lbl0 = billContextLabels(s);
    if (prods[0]) prods[0] = { ...prods[0], group_head: lbl0.i_products };
    if (svcs[0]) svcs[0] = { ...svcs[0], group_head: lbl0.i_services };
    items3 = [...prods, ...svcs].map((it, i) => ({ ...it, sr: i + 1 }));
  }
  const qtyTotal = sale.lines.reduce((t, l) => t + l.qty, 0);
  return {
    shop_name: s.shopName, tagline: s.tagline, address: s.address, phone: s.phone, phone2: s.phone2,
    email: s.email, website: s.website, gstin: s.gstin, fssai: s.fssai, drug_license: s.drugLicense, pan: s.panNo,
    cin: (s as any).cinNo ?? '', token_no: tokenNo(sale),
    logo: x.logo ?? s.logoDataUrl, logo_emoji: s.logoEmoji, signature: s.signatureDataUrl,
    invoice_no: sale.invoiceNo, date: d.toLocaleDateString('en-IN'), time: d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    datetime: d.toLocaleString('en-IN'), copy_label: x.copyLabel ?? '',
    customer_name: sale.customerName ?? billContextLabels(s).i_walk_in, customer_phone: (anySale.customerPhone ?? ''),
    staff: sale.staffName ?? '', channel: channelLabel(sale.channel ?? 'counter', sectionLang(s, 'items')), table: anySale.tableName ?? '',
    note: sale.note ?? '', terms: s.termsText, footer: s.footerNote,
    items: items3, item_count: sale.lines.length, qty_total: qtyTotal, qty_total3: fmtQty3(qtyTotal),
    has_both_kinds: hasBothKinds, has_services: hasServices,
    service_count: items3raw.filter((it) => it.kind === 'service').length,
    product_count: items3raw.filter((it) => it.kind !== 'service').length,
    gst_summary: gstRows.rows.map((r) => ({
      rate: r.rate + '%', half_rate: (r.rate / 2) + '%', taxable: fx(r.taxable),
      cgst: fx(r.cgst), sgst: fx(r.sgst), tax: fx(r.cgst + r.sgst), gross: fx(r.taxable + r.cgst + r.sgst),
    })),
    has_gst_summary: gstRows.rows.length > 0,
    gst_sum_taxable: fx(gstRows.rows.reduce((t, r) => t + r.taxable, 0)),
    gst_sum_cgst: fx(gstRows.rows.reduce((t, r) => t + r.cgst, 0)),
    gst_sum_sgst: fx(gstRows.rows.reduce((t, r) => t + r.sgst, 0)),
    gst_sum_tax: fx(gstRows.rows.reduce((t, r) => t + r.cgst + r.sgst, 0)),
    subtotal: fx(sale.subTotal), item_discount: fx(sale.itemDiscount), bill_discount: fx(sale.billDiscount),
    coupon: sale.couponCode ?? '', coupon_value: fx(sale.couponValue),
    service_charge: fx(anySale.serviceCharge ?? 0), delivery_charge: fx(anySale.deliveryCharge ?? 0),
    packaging_charge: fx(anySale.packagingCharge ?? 0), tip: fx(anySale.tip ?? 0),
    taxable: fx(sale.taxable), cgst: fx(cgstOf(sale)), sgst: fx(sgstOf(sale)), gst_total: fx(sale.gstAmount),
    // GST saaf-dikhawat ke tokens: Taxable line + "(GST sahit)" note
    // sirf GST wale bill par; Round off ki line sirf tab jab rakam
    // asal me 0 na ho (₹0.00 wali faltu line gayab); Change ki line
    // sirf tab jab change asal me wapas hua ho.
    tax_inclusive: s.taxInclusive !== false,
    has_gst: (sale.gstAmount ?? 0) > 0,
    has_round_off: (sale.roundOff ?? 0) !== 0,
    has_change: (sale.change ?? 0) !== 0,
    has_service_charge: (sale.serviceCharge ?? 0) > 0,
    has_delivery_charge: (sale.deliveryCharge ?? 0) > 0,
    has_packaging_charge: (sale.packagingCharge ?? 0) > 0,
    has_tip: (sale.tip ?? 0) > 0,
    round_off: (sale.roundOff ?? 0) > 0 ? `+${fx(sale.roundOff)}` : fx(sale.roundOff ?? 0), total: fx(sale.total), total_plain: sale.total.toFixed(2),
    total_words: totalInWords(sale.total, sectionLang(s, 'totals')),
    savings: fx(savings), has_savings: savings > 0,
    pay_mode: payModeLabel(sale.payMode, sectionLang(s, 'totals')), tendered: sale.tendered ? fx(sale.tendered) : '', change: sale.change ? fx(sale.change) : '',
    points_earned: sale.pointsEarned ?? 0, points_redeemed: sale.pointsRedeemed ?? 0,
    upi_qr: x.upiQr ?? '', upi_id: x.upiId ?? '',
    barcode: code128DataUri(sale.invoiceNo, { height: 34, scale: 1.3 }),
    currency: cur, year: String(d.getFullYear()),
    // Bill ki bhasha: har label apne section ki bhasha se (items /
    // totals / footer) — dukaan ke naam jaise DATA fields upar waisi
    // hi hain, wo translate nahi hoti.
    ...billContextLabels(s),
    you_saved_today: youSavedToday(fx(savings), sectionLang(s, 'totals')),
    for_shop: sectionLang(s, 'footer') === 'hi' ? `${s.shopName} के लिए` : `For ${s.shopName}`,
  };
}

/* ── tiny mustache-ish renderer ─────────────────────────────────── */

export function renderTemplate(html: string, ctx: Record<string, any>): string {
  // loops {{#items}} … {{/items}}
  let out = html.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_m, key, block) => {
    const val = ctx[key];
    if (Array.isArray(val)) return val.map((row) => renderTemplate(block, { ...ctx, ...row })).join('');
    return val ? renderTemplate(block, ctx) : '';
  });
  // negations {{^key}} … {{/key}}
  out = out.replace(/\{\{\^(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_m, key, block) => (ctx[key] ? '' : renderTemplate(block, ctx)));
  // simple tokens
  out = out.replace(/\{\{(\w+)\}\}/g, (_m, key) => {
    const v = ctx[key];
    return v === undefined || v === null ? '' : String(v);
  });
  return out;
}

/* ── shared css helpers ─────────────────────────────────────────── */

const thermal = (w: string, extra = '') => `
@page{size:${w} auto;margin:{{margin}}mm}
*{box-sizing:border-box}
body{width:${w};margin:0 auto;padding:2mm;color:#000;background:#fff;font-family:ui-monospace,'Courier New',monospace;font-size:11.5px;line-height:1.35}
.c{text-align:center}.r{text-align:right}.b{font-weight:700}.sm{font-size:10px}.xs{font-size:9px}
h1{font-size:15px;margin:0}
table{width:100%;border-collapse:collapse}
td,th{padding:1.5px 0;vertical-align:top}
.hr{border-top:1px dashed #000;margin:4px 0}
.hr2{border-top:1px solid #000;margin:4px 0}
.tot{font-size:15px;font-weight:800}
img.qr{width:96px;height:96px}
${extra}`;

const a4 = (extra = '') => `
@page{size:A4;margin:12mm}
*{box-sizing:border-box}
body{margin:0;color:#111;background:#fff;font-family:'Segoe UI',system-ui,sans-serif;font-size:12.5px}
h1{margin:0;font-size:23px}
table{width:100%;border-collapse:collapse}
th{background:#f2f4f8;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;padding:7px}
td{padding:7px;border-bottom:1px solid #e6e9ef}
.r{text-align:right}.c{text-align:center}.b{font-weight:700}.muted{color:#667}
.box{border:1px solid #dfe3ea;border-radius:8px;padding:10px}
.tot{font-size:19px;font-weight:800}
img.qr{width:110px;height:110px}
${extra}`;

const HEAD = (title: string, css: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head><body>`;
const FOOT = `</body></html>`;

const ITEMS_THERMAL = `
<table>
<tr class="b"><td>{{i_item}}</td><td class="r">{{i_qty}}</td><td class="r">{{i_rate}}</td><td class="r">{{i_amt}}</td></tr>
{{#items}}{{#group_head}}<tr><td colspan="4" class="b" style="padding-top:5px">— {{group_head}} —</td></tr>{{/group_head}}<tr><td colspan="4">{{name}}{{#duration}} <span class="xs">({{duration}})</span>{{/duration}}</td></tr>
<tr><td></td><td class="r">{{qty}}</td><td class="r">{{rate}}</td><td class="r">{{amount}}</td></tr>
{{#note}}<tr><td colspan="4" class="xs">↳ {{note}}</td></tr>{{/note}}{{/items}}
</table>`;

const TOTALS_THERMAL = `
<table class="sm">
<tr><td>{{t_subtotal}}</td><td class="r">{{subtotal}}</td></tr>
{{#has_savings}}<tr><td>{{t_you_saved}}</td><td class="r">-{{savings}}</td></tr>{{/has_savings}}
{{#has_gst}}<tr><td>{{t_taxable_value}}</td><td class="r">{{taxable}}</td></tr>{{/has_gst}}
<tr><td>{{t_cgst}}</td><td class="r">{{cgst}}</td></tr>
<tr><td>{{t_sgst}}</td><td class="r">{{sgst}}</td></tr>
{{#has_service_charge}}<tr><td>{{t_service_charge}}</td><td class="r">{{service_charge}}</td></tr>{{/has_service_charge}}
{{#has_delivery_charge}}<tr><td>{{t_delivery_charge}}</td><td class="r">{{delivery_charge}}</td></tr>{{/has_delivery_charge}}
{{#has_packaging_charge}}<tr><td>{{t_packaging}}</td><td class="r">{{packaging_charge}}</td></tr>{{/has_packaging_charge}}
{{#has_tip}}<tr><td>{{t_tip}}</td><td class="r">{{tip}}</td></tr>{{/has_tip}}
{{#has_round_off}}<tr><td>{{t_round_off}}</td><td class="r">{{round_off}}</td></tr>{{/has_round_off}}
</table>
{{#tax_inclusive}}{{#has_gst}}<div class="c xs">{{t_gst_incl_note}}</div>{{/has_gst}}{{/tax_inclusive}}
<div class="hr"></div>
<table><tr class="tot"><td>{{t_total_caps}}</td><td class="r">{{total}}</td></tr></table>
<table class="sm"><tr><td>{{t_paid_via}}</td><td class="r">{{pay_mode}}</td></tr>
{{#tendered}}<tr><td>{{t_tendered}}</td><td class="r">{{tendered}}</td></tr>{{/tendered}}{{#has_change}}<tr><td>{{t_change}}</td><td class="r">{{change}}</td></tr>{{/has_change}}
{{#points_earned}}<tr><td>{{t_points_earned}}</td><td class="r">{{points_earned}}</td></tr>{{/points_earned}}</table>`;

const UPI_BLOCK = `{{#upi_qr}}<div class="hr"></div><div class="c"><div class="b sm">{{t_scan_to_pay}}</div><img class="qr" src="{{upi_qr}}"/><div class="xs">{{upi_id}}</div></div>{{/upi_qr}}`;

/* ── 21 built-in templates ──────────────────────────────────────── */

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'thermal-classic', name: 'Classic Thermal', paper: '80mm', group: 'Thermal',
    desc: 'The everyday 80mm receipt — clean, dense, fast to read.',
    html: HEAD('{{invoice_no}}', thermal('80mm')) + `
<div class="c"><h1>{{shop_name}}</h1><div class="xs">{{address}}</div><div class="xs">{{phone}}{{#gstin}} · GSTIN {{gstin}}{{/gstin}}</div></div>
<div class="hr"></div>
<table class="sm"><tr><td class="b">{{invoice_no}}</td><td class="r">{{datetime}}</td></tr>
<tr><td>{{customer_name}}</td><td class="r">{{staff}}</td></tr></table>
<div class="hr"></div>` + ITEMS_THERMAL + `<div class="hr"></div>` + TOTALS_THERMAL + UPI_BLOCK + `
<div class="hr"></div><div class="c xs">{{footer}}</div>
{{#barcode}}<div class="c"><img src="{{barcode}}" style="height:40px"/></div>{{/barcode}}
<div class="c xs">Powered by SwiftPOS Pro</div>` + FOOT,
  },
  {
    id: 'thermal-compact', name: 'Compact 58mm', paper: '58mm', group: 'Thermal',
    desc: 'Tiny 58mm roll — only the essentials, saves paper.',
    html: HEAD('{{invoice_no}}', thermal('58mm', 'body{font-size:10px}h1{font-size:13px}')) + `
<div class="c b">{{shop_name}}</div><div class="c xs">{{phone}}</div>
<div class="hr"></div><div class="xs">{{invoice_no}} · {{datetime}}</div><div class="hr"></div>
{{#items}}<table class="xs"><tr><td>{{name}}</td></tr><tr><td>{{qty}} x {{rate}}</td><td class="r">{{amount}}</td></tr></table>{{/items}}
<div class="hr"></div><table><tr class="tot"><td>{{t_total_caps}}</td><td class="r">{{total}}</td></tr></table>
<div class="xs">{{pay_mode}}{{#change}} · {{t_change}} {{change}}{{/change}}</div>` + UPI_BLOCK + `
<div class="hr"></div><div class="c xs">{{footer}}</div>` + FOOT,
  },
  {
    id: 'thermal-detailed', name: 'Detailed Tax Thermal', paper: '80mm', group: 'Thermal',
    desc: 'Per-item HSN, GST% and taxable value — audit friendly.',
    html: HEAD('{{invoice_no}}', thermal('80mm')) + `
<div class="c"><h1>{{shop_name}}</h1><div class="xs">{{address}}</div>
<div class="xs">GSTIN {{gstin}}{{#fssai}} · FSSAI {{fssai}}{{/fssai}}</div></div>
<div class="hr2"></div><div class="b c sm">{{i_tax_invoice}}</div><div class="hr"></div>
<table class="xs"><tr><td>{{i_bill}}</td><td class="r b">{{invoice_no}}</td></tr>
<tr><td>{{i_date}}</td><td class="r">{{datetime}}</td></tr><tr><td>{{i_customer}}</td><td class="r">{{customer_name}}</td></tr></table>
<div class="hr"></div>
<table class="xs"><tr class="b"><td>#</td><td>{{i_item_hsn}}</td><td class="r">Qty</td><td class="r">Rate</td><td class="r">{{t_gst}}</td><td class="r">Amt</td></tr>
{{#items}}<tr><td>{{sr}}</td><td>{{name}}<br><span class="xs">{{hsn}}</span></td><td class="r">{{qty}}</td><td class="r">{{rate}}</td><td class="r">{{gst}}</td><td class="r">{{amount}}</td></tr>{{/items}}
</table><div class="hr"></div>
<table class="sm"><tr><td>{{t_taxable_value}}</td><td class="r">{{taxable}}</td></tr>
<tr><td>{{t_cgst}}</td><td class="r">{{cgst}}</td></tr><tr><td>{{t_sgst}}</td><td class="r">{{sgst}}</td></tr>
{{#has_round_off}}<tr><td>{{t_round_off}}</td><td class="r">{{round_off}}</td></tr>{{/has_round_off}}</table>
{{#tax_inclusive}}{{#has_gst}}<div class="c xs">{{t_gst_incl_note}}</div>{{/has_gst}}{{/tax_inclusive}}
<div class="hr2"></div><table><tr class="tot"><td>{{t_total_caps}}</td><td class="r">{{total}}</td></tr></table>
<div class="xs">{{total_words}}</div>` + UPI_BLOCK + `<div class="hr"></div><div class="c xs">{{terms}}</div>` + FOOT,
  },
  {
    id: 'thermal-minimal', name: 'Minimal Mono', paper: '80mm', group: 'Thermal',
    desc: 'Ultra-clean, no borders, lots of whitespace.',
    html: HEAD('{{invoice_no}}', thermal('80mm', 'body{font-family:system-ui,sans-serif;font-size:12px}.hr{border:0;height:8px}')) + `
<div class="b" style="font-size:17px">{{shop_name}}</div><div class="xs">{{datetime}} · {{invoice_no}}</div>
<div class="hr"></div>
{{#items}}<table><tr><td>{{name}} <span class="xs">x{{qty}}</span></td><td class="r">{{amount}}</td></tr></table>{{/items}}
<div class="hr"></div>
<table><tr><td class="sm">{{t_tax_incl}}</td><td class="r sm">{{gst_total}}</td></tr>
<tr class="tot"><td>{{t_total}}</td><td class="r">{{total}}</td></tr></table>
<div class="sm">{{pay_mode}}</div>` + UPI_BLOCK + `<div class="hr"></div><div class="xs">{{footer}}</div>` + FOOT,
  },
  {
    id: 'thermal-bold', name: 'Bold Header', paper: '80mm', group: 'Thermal',
    desc: 'Big inverted shop banner — stands out in a wallet.',
    html: HEAD('{{invoice_no}}', thermal('80mm', '.banner{background:#000;color:#fff;padding:6px;text-align:center;font-weight:800;font-size:17px;letter-spacing:.05em}')) + `
<div class="banner">{{shop_name}}</div>
<div class="c xs" style="margin-top:3px">{{address}} · {{phone}}</div>
<div class="hr"></div><table class="sm"><tr><td class="b">{{invoice_no}}</td><td class="r">{{date}} {{time}}</td></tr></table>
<div class="hr"></div>` + ITEMS_THERMAL + `<div class="hr"></div>` + TOTALS_THERMAL + UPI_BLOCK + `
<div class="hr"></div><div class="c b">{{footer}}</div>` + FOOT,
  },
  {
    id: 'thermal-restaurant', name: 'Restaurant Bill', paper: '80mm', group: 'Thermal',
    desc: 'Table, covers, service charge and tip line for dine-in.',
    html: HEAD('{{invoice_no}}', thermal('80mm')) + `
<div class="c"><h1>{{shop_name}}</h1><div class="xs">{{address}}</div><div class="xs">{{phone}}</div></div>
<div class="hr"></div>
<table class="sm"><tr><td>{{i_bill}}</td><td class="r b">{{invoice_no}}</td></tr>
<tr><td>{{i_type}}</td><td class="r">{{channel}}{{#table}} · Table {{table}}{{/table}}</td></tr>
<tr><td>{{i_time}}</td><td class="r">{{datetime}}</td></tr><tr><td>{{i_steward}}</td><td class="r">{{staff}}</td></tr></table>
<div class="hr"></div>` + ITEMS_THERMAL + `<div class="hr"></div>
<table class="sm"><tr><td>{{t_subtotal}}</td><td class="r">{{subtotal}}</td></tr>
{{#has_service_charge}}<tr><td>{{t_service_charge}}</td><td class="r">{{service_charge}}</td></tr>{{/has_service_charge}}
{{#has_packaging_charge}}<tr><td>{{t_packaging}}</td><td class="r">{{packaging_charge}}</td></tr>{{/has_packaging_charge}}
{{#has_delivery_charge}}<tr><td>{{t_delivery_charge}}</td><td class="r">{{delivery_charge}}</td></tr>{{/has_delivery_charge}}
{{#has_gst}}<tr><td>{{t_taxable_value}}</td><td class="r">{{taxable}}</td></tr>{{/has_gst}}
<tr><td>{{t_gst}}</td><td class="r">{{gst_total}}</td></tr></table>
{{#tax_inclusive}}{{#has_gst}}<div class="c xs">{{t_gst_incl_note}}</div>{{/has_gst}}{{/tax_inclusive}}
<div class="hr2"></div><table><tr class="tot"><td>{{t_total_caps}}</td><td class="r">{{total}}</td></tr></table>
<div class="sm">{{t_tip}}: ______________</div>` + UPI_BLOCK + `
<div class="hr"></div><div class="c xs">{{footer}} · {{f_do_visit_again}}</div>` + FOOT,
  },
  {
    id: 'thermal-pharmacy', name: 'Pharmacy Rx Bill', paper: '80mm', group: 'Thermal',
    desc: 'Batch, expiry and drug-licence details for medical stores.',
    html: HEAD('{{invoice_no}}', thermal('80mm')) + `
<div class="c"><h1>{{shop_name}}</h1><div class="xs">{{address}}</div>
<div class="xs">{{i_dl_no}}: {{drug_license}} · GSTIN {{gstin}}</div></div>
<div class="hr2"></div><div class="c b sm">{{i_retail_drug_invoice}}</div><div class="hr"></div>
<table class="xs"><tr><td>{{i_bill}}</td><td class="r b">{{invoice_no}}</td></tr>
<tr><td>{{i_patient}}</td><td class="r">{{customer_name}}</td></tr>
<tr><td>{{i_date}}</td><td class="r">{{datetime}}</td></tr></table>
<div class="hr"></div>
<table class="xs"><tr class="b"><td>{{i_medicine}}</td><td class="r">Qty</td><td class="r">Rate</td><td class="r">Amt</td></tr>
{{#items}}<tr><td>{{name}}</td><td class="r">{{qty}}</td><td class="r">{{rate}}</td><td class="r">{{amount}}</td></tr>{{/items}}</table>
<div class="hr"></div>` + TOTALS_THERMAL + UPI_BLOCK + `
<div class="hr"></div><div class="xs">{{f_rx_note}} {{terms}}</div>
<div class="c xs" style="margin-top:8px">{{f_pharmacist_sign}}: ____________</div>` + FOOT,
  },
  {
    id: 'thermal-mithai', name: 'Mithai / Halwai 80mm', paper: '80mm', group: 'Thermal',
    desc: 'Kali Ghata-style sweets bill — CIN / FSSAI header, 3-decimal qty, HSN per item, rate-wise GST summary, tender & balance, big Token No.',
    html: HEAD('{{invoice_no}}', thermal('80mm', `
body{font-size:11.5px}
h1{font-size:15px;letter-spacing:.04em;text-transform:uppercase}
.kv td{padding:.5px 0}.kv td:nth-child(2){text-align:right}
.it td{padding:1px 0}.it .nm{font-weight:700}
.gs td,.gs th{font-size:9.5px;padding:1px 0}.gs th{text-align:right;border-bottom:1px solid #000;font-weight:700}.gs th:first-child{text-align:left}
.pay{font-size:14px;font-weight:900}
.tok{border:2px solid #000;padding:3px 8px;margin:5px auto 3px;display:table;text-align:center}
.tok .l{font-size:9px;letter-spacing:.2em}.tok .n{font-size:32px;font-weight:900;line-height:1.05}
.lbl{font-size:10px;letter-spacing:.2em;text-align:center;font-weight:700}
`)) + `
<div class="c">{{#logo}}<img src="{{logo}}" style="max-height:44px;max-width:60mm;margin-bottom:2px"/>{{/logo}}
<h1>{{shop_name}}</h1>{{#tagline}}<div class="sm b">{{tagline}}</div>{{/tagline}}
<div class="xs">{{address}}</div>
{{#cin}}<div class="xs">CIN: {{cin}}</div>{{/cin}}
<div class="xs">{{phone}}{{#phone2}} / {{phone2}}{{/phone2}}</div>
{{#gstin}}<div class="xs b">GSTIN: {{gstin}}</div>{{/gstin}}
{{#fssai}}<div class="xs">FSSAI: {{fssai}}</div>{{/fssai}}</div>
<div class="hr2"></div><div class="lbl">{{i_invoice_word}}{{#copy_label}} · {{copy_label}}{{/copy_label}}</div><div class="hr2"></div>
<table class="xs kv"><tr><td>{{i_bill_no}} : <b>{{invoice_no}}</b></td><td>{{i_bill_date}}: {{date}}</td></tr>
<tr><td>{{i_bill_type}}: {{channel}}</td><td>{{i_cashier}}: {{staff}}</td></tr>
<tr><td>{{i_no_of_items}} : {{item_count}}</td><td>{{i_time}} : {{time}}</td></tr>
<tr><td colspan="2">{{i_customer}}: {{customer_name}}{{#customer_phone}} · {{customer_phone}}{{/customer_phone}}</td></tr></table>
<div class="hr"></div>
<table class="it">
<tr class="b xs"><td>{{i_description}}</td><td class="r">{{i_qty}}</td><td class="r">{{i_rate}}</td><td class="r">{{i_amount}}</td></tr>
{{#items}}<tr><td class="nm">*{{name}}</td><td class="r">{{qty3}}</td><td class="r">{{rate}}</td><td class="r">{{amount}}</td></tr>
<tr><td colspan="4" class="xs">{{#hsn}}HSN : {{hsn}} · {{/hsn}}GST {{gst}} · {{unit}}{{#note}} · {{note}}{{/note}}</td></tr>{{/items}}
</table>
<div class="hr"></div>
<table class="sm kv"><tr><td>{{t_net_qty}} : {{qty_total3}}</td><td>{{t_bill_total}} : {{subtotal}}</td></tr>
{{#has_savings}}<tr><td>{{t_discount}}</td><td>-{{savings}}</td></tr>{{/has_savings}}
{{#has_packaging_charge}}<tr><td>{{t_packing_box}}</td><td>{{packaging_charge}}</td></tr>{{/has_packaging_charge}}
{{#has_round_off}}<tr><td>{{t_round_off}}</td><td>{{round_off}}</td></tr>{{/has_round_off}}</table>
<div class="hr2"></div>
<table><tr class="pay"><td>{{t_payable_amt}}</td><td class="r">{{total}}</td></tr></table>
{{#tax_inclusive}}{{#has_gst}}<div class="c xs">{{t_gst_incl_note}}</div>{{/has_gst}}{{/tax_inclusive}}
<div class="xs">{{total_words}}</div>
<div class="hr"></div>
<table class="sm kv"><tr><td>{{t_payment_mode}}- {{pay_mode}}</td><td>{{total}}</td></tr>
{{#has_gst}}<tr><td>{{t_taxable_value}}</td><td>{{taxable}}</td></tr>{{/has_gst}}
<tr><td>{{t_tax_detail}}</td><td>{{gst_total}}</td></tr>
{{#tendered}}<tr><td>{{t_tender_amount}}</td><td>{{tendered}}</td></tr>{{/tendered}}{{#has_change}}<tr><td>{{t_balance_amount}}</td><td>{{change}}</td></tr>{{/has_change}}
{{#points_earned}}<tr><td>{{t_points_earned}}</td><td>{{points_earned}}</td></tr>{{/points_earned}}</table>
{{#has_gst_summary}}<div class="hr"></div><div class="lbl">{{t_gst_summary}}</div>
<table class="gs"><tr><th>{{t_gst}}%</th><th>{{t_taxable_word}}</th><th>{{t_cgst}}</th><th>{{t_sgst}}</th><th>{{t_tax}}</th></tr>
{{#gst_summary}}<tr><td>OUT @{{rate}}</td><td class="r">{{taxable}}</td><td class="r">{{cgst}}</td><td class="r">{{sgst}}</td><td class="r">{{tax}}</td></tr>{{/gst_summary}}
<tr class="b"><td>{{t_total}}</td><td class="r">{{gst_sum_taxable}}</td><td class="r">{{gst_sum_cgst}}</td><td class="r">{{gst_sum_sgst}}</td><td class="r">{{gst_sum_tax}}</td></tr></table>{{/has_gst_summary}}
{{#token_no}}<div class="tok"><div class="l">{{f_token_no}}</div><div class="n">{{token_no}}</div></div>
<div class="c xs">{{f_token_collect}}</div>{{/token_no}}` + UPI_BLOCK + `
<div class="hr"></div>
<div class="c b sm">**{{f_thanks_visit}}**</div><div class="c sm">***{{f_have_a_nice_day}}***</div>
{{#website}}<div class="c xs">{{website}}</div>{{/website}}
<div class="c xs" style="margin-top:2px">{{footer}}</div>
{{#barcode}}<div class="c"><img src="{{barcode}}" style="height:38px"/></div>{{/barcode}}
<div class="c xs">Powered by SwiftPOS Pro</div>` + FOOT,
  },
  {
    id: 'thermal-token', name: 'Token / Queue Slip', paper: '58mm', group: 'Thermal',
    desc: 'Giant order number for counters and takeaway pickup.',
    html: HEAD('{{invoice_no}}', thermal('58mm', '.tok{font-size:56px;font-weight:900;text-align:center;line-height:1}')) + `
<div class="c b">{{shop_name}}</div><div class="hr"></div>
<div class="c xs">{{f_your_token}}</div><div class="tok">{{invoice_no}}</div>
<div class="hr"></div><div class="c sm">{{item_count}} {{i_items_word}} · {{total}}</div>
<div class="c xs">{{datetime}}</div><div class="hr"></div>
<div class="c xs">{{f_keep_slip}}</div>` + FOOT,
  },
  {
    id: 'thermal-gift', name: 'Gift Receipt', paper: '80mm', group: 'Thermal',
    desc: 'Items without prices — perfect for gifting and exchanges.',
    html: HEAD('{{invoice_no}}', thermal('80mm')) + `
<div class="c"><h1>{{shop_name}}</h1><div class="xs">{{address}}</div></div>
<div class="hr"></div><div class="c b">{{i_gift_receipt}}</div><div class="hr"></div>
{{#items}}<div>• {{name}} <span class="xs">x{{qty}}</span></div>{{/items}}
<div class="hr"></div>
<table class="sm"><tr><td>{{i_bill}}</td><td class="r">{{invoice_no}}</td></tr><tr><td>{{i_date}}</td><td class="r">{{date}}</td></tr></table>
<div class="hr"></div><div class="c xs">{{f_exchange_note}} {{footer}}</div>` + FOOT,
  },
  {
    id: 'thermal-duplicate', name: 'Duplicate Copy', paper: '80mm', group: 'Thermal',
    desc: 'Marked CUSTOMER / MERCHANT copy with a watermark strip.',
    html: HEAD('{{invoice_no}}', thermal('80mm', '.wm{border:2px solid #000;text-align:center;font-weight:800;padding:3px;letter-spacing:.15em}')) + `
<div class="wm">{{copy_label}}</div>
<div class="c" style="margin-top:4px"><h1>{{shop_name}}</h1><div class="xs">GSTIN {{gstin}}</div></div>
<div class="hr"></div><table class="sm"><tr><td class="b">{{invoice_no}}</td><td class="r">{{datetime}}</td></tr></table>
<div class="hr"></div>` + ITEMS_THERMAL + `<div class="hr"></div>` + TOTALS_THERMAL + `
<div class="hr"></div><div class="c xs">{{footer}}</div>` + FOOT,
  },
  {
    id: 'thermal-upi', name: 'UPI Pay-First', paper: '80mm', group: 'Thermal',
    desc: 'Huge scan-to-pay QR at the top for pay-after-order flows.',
    html: HEAD('{{invoice_no}}', thermal('80mm', 'img.qr{width:150px;height:150px}')) + `
<div class="c"><h1>{{shop_name}}</h1></div>
<div class="c b" style="font-size:19px">{{t_pay}} {{total}}</div>
{{#upi_qr}}<div class="c"><img class="qr" src="{{upi_qr}}"/><div class="sm b">{{upi_id}}</div>
<div class="xs">{{t_scan_upi_apps}}</div></div>{{/upi_qr}}
<div class="hr"></div><table class="sm"><tr><td class="b">{{invoice_no}}</td><td class="r">{{datetime}}</td></tr></table>
<div class="hr"></div>` + ITEMS_THERMAL + `<div class="hr"></div>
<table><tr class="tot"><td>{{t_total_caps}}</td><td class="r">{{total}}</td></tr></table>
<div class="hr"></div><div class="c xs">{{footer}}</div>` + FOOT,
  },
  {
    id: 'thermal-loyalty', name: 'Loyalty Focus', paper: '80mm', group: 'Thermal',
    desc: 'Highlights points earned, savings and the member panel.',
    html: HEAD('{{invoice_no}}', thermal('80mm', '.pts{border:1px dashed #000;padding:5px;text-align:center;margin-top:4px}')) + `
<div class="c"><h1>{{shop_name}}</h1><div class="xs">{{tagline}}</div></div>
<div class="hr"></div><table class="sm"><tr><td>{{customer_name}}</td><td class="r">{{invoice_no}}</td></tr></table>
<div class="hr"></div>` + ITEMS_THERMAL + `<div class="hr"></div>` + TOTALS_THERMAL + `
<div class="pts"><div class="b">★ {{points_earned}} {{t_points_earned_caps}} ★</div>
{{#has_savings}}<div class="sm">{{you_saved_today}}</div>{{/has_savings}}</div>` + UPI_BLOCK + `
<div class="hr"></div><div class="c xs">{{footer}}</div>` + FOOT,
  },
  {
    id: 'a4-tax-invoice', name: 'A4 GST Tax Invoice', paper: 'A4', group: 'A4 / Invoice',
    desc: 'Formal GST invoice with party block, HSN table and signature.',
    html: HEAD('{{invoice_no}}', a4()) + `
<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #111;padding-bottom:10px">
  <div>{{#logo}}<img src="{{logo}}" style="height:46px"/>{{/logo}}<h1>{{shop_name}}</h1>
    <div class="muted">{{address}}<br>{{phone}} · {{email}}</div>
    <div class="muted">GSTIN: <b>{{gstin}}</b>{{#pan}} · PAN: {{pan}}{{/pan}}</div></div>
  <div class="r"><div class="b" style="font-size:19px">{{i_tax_invoice}}</div>
    <div class="muted">{{invoice_no}}<br>{{datetime}}</div>{{#copy_label}}<div class="b">{{copy_label}}</div>{{/copy_label}}</div>
</div>
<div style="display:flex;gap:12px;margin:12px 0">
  <div class="box" style="flex:1"><div class="muted b">{{i_bill_to}}</div><div class="b">{{customer_name}}</div><div class="muted">{{customer_phone}}</div></div>
  <div class="box" style="flex:1"><div class="muted b">{{i_details}}</div><div>{{i_channel_word}}: {{channel}}</div><div>{{i_served_by}}: {{staff}}</div></div>
</div>
<table><thead><tr><th>#</th><th>{{i_description}}</th><th>HSN</th><th class="r">{{i_qty}}</th><th class="r">{{i_rate}}</th><th class="r">{{t_gst}}</th><th class="r">{{i_amount}}</th></tr></thead>
<tbody>{{#items}}{{#group_head}}<tr><td colspan="7" class="b" style="background:#f2f4f8">{{group_head}}</td></tr>{{/group_head}}<tr><td>{{sr}}</td><td>{{name}}{{#duration}} <span class="muted">({{duration}})</span>{{/duration}}</td><td>{{hsn}}</td><td class="r">{{qty}} {{unit}}</td><td class="r">{{rate}}</td><td class="r">{{gst}}</td><td class="r b">{{amount}}</td></tr>{{/items}}</tbody></table>
<div style="display:flex;justify-content:space-between;margin-top:14px;gap:16px">
  <div style="flex:1">
    <div class="box"><div class="b">{{t_amount_in_words}}</div><div class="muted">{{total_words}}</div></div>
    {{#upi_qr}}<div class="box" style="margin-top:8px;display:flex;gap:10px;align-items:center"><img class="qr" src="{{upi_qr}}"/><div><div class="b">{{t_scan_and_pay}}</div><div class="muted">{{upi_id}}</div></div></div>{{/upi_qr}}
  </div>
  <div style="width:270px">
    <table>
      <tr><td>{{t_subtotal}}</td><td class="r">{{subtotal}}</td></tr>
      {{#has_savings}}<tr><td>{{t_discount}}</td><td class="r">-{{savings}}</td></tr>{{/has_savings}}
      <tr><td>{{t_taxable_value}}</td><td class="r">{{taxable}}</td></tr>
      <tr><td>{{t_cgst}}</td><td class="r">{{cgst}}</td></tr>
      <tr><td>{{t_sgst}}</td><td class="r">{{sgst}}</td></tr>
      {{#tax_inclusive}}{{#has_gst}}<tr><td colspan="2" class="muted">{{t_gst_incl_note}}</td></tr>{{/has_gst}}{{/tax_inclusive}}
      {{#has_round_off}}<tr><td>{{t_round_off}}</td><td class="r">{{round_off}}</td></tr>{{/has_round_off}}
      <tr><td class="tot">{{t_total_caps}}</td><td class="r tot">{{total}}</td></tr>
      <tr><td>{{t_paid_via}}</td><td class="r">{{pay_mode}}</td></tr>
    </table>
    <div style="margin-top:38px;text-align:center">{{#signature}}<img src="{{signature}}" style="height:40px"/>{{/signature}}
      <div style="border-top:1px solid #333;padding-top:4px" class="muted">{{f_authorised_signatory}}</div></div>
  </div>
</div>
<div class="muted" style="margin-top:14px;border-top:1px solid #e6e9ef;padding-top:8px">{{terms}}<br>{{footer}}</div>` + FOOT,
  },
  {
    id: 'a4-modern', name: 'A4 Modern Accent', paper: 'A4', group: 'A4 / Invoice',
    desc: 'Colour-blocked modern invoice with a clean summary card.',
    html: HEAD('{{invoice_no}}', a4('.hdr{background:#0f172a;color:#fff;padding:20px;border-radius:12px}.hdr .muted{color:#9fb0c8}th{background:#eef6ff}')) + `
<div class="hdr" style="display:flex;justify-content:space-between">
  <div><div style="font-size:24px;font-weight:800">{{shop_name}}</div><div class="muted">{{tagline}}</div>
  <div class="muted" style="margin-top:6px">{{address}}<br>{{phone}} · GSTIN {{gstin}}</div></div>
  <div class="r"><div style="font-size:13px;letter-spacing:.2em">{{i_invoice_word}}</div>
  <div style="font-size:20px;font-weight:800">{{invoice_no}}</div><div class="muted">{{datetime}}</div></div>
</div>
<div style="display:flex;gap:12px;margin:14px 0"><div class="box" style="flex:1"><div class="muted">{{i_billed_to}}</div><div class="b">{{customer_name}}</div><div class="muted">{{customer_phone}}</div></div>
<div class="box" style="flex:1"><div class="muted">{{t_payment}}</div><div class="b">{{pay_mode}}</div><div class="muted">{{channel}}</div></div>
<div class="box" style="flex:1"><div class="muted">{{t_total_due}}</div><div class="tot">{{total}}</div></div></div>
<table><thead><tr><th>{{i_item}}</th><th class="r">{{i_qty}}</th><th class="r">{{i_rate}}</th><th class="r">{{i_amount}}</th></tr></thead>
<tbody>{{#items}}<tr><td>{{name}}</td><td class="r">{{qty}}</td><td class="r">{{rate}}</td><td class="r">{{amount}}</td></tr>{{/items}}</tbody></table>
<div style="display:flex;justify-content:flex-end;margin-top:12px"><table style="width:280px">
<tr><td>{{t_subtotal}}</td><td class="r">{{subtotal}}</td></tr>
{{#has_gst}}<tr><td>{{t_taxable_value}}</td><td class="r">{{taxable}}</td></tr>{{/has_gst}}
<tr><td>{{t_gst}}</td><td class="r">{{gst_total}}</td></tr>
{{#tax_inclusive}}{{#has_gst}}<tr><td colspan="2" class="muted">{{t_gst_incl_note}}</td></tr>{{/has_gst}}{{/tax_inclusive}}
{{#has_round_off}}<tr><td>{{t_round_off}}</td><td class="r">{{round_off}}</td></tr>{{/has_round_off}}<tr><td class="tot">{{t_total}}</td><td class="r tot">{{total}}</td></tr></table></div>
{{#upi_qr}}<div style="margin-top:14px;display:flex;gap:10px;align-items:center"><img class="qr" src="{{upi_qr}}"/><div><div class="b">{{t_scan_to_pay_instantly}}</div><div class="muted">{{upi_id}}</div></div></div>{{/upi_qr}}
<div class="muted" style="margin-top:16px">{{footer}}</div>` + FOOT,
  },
  {
    id: 'a4-minimal', name: 'A4 Minimal', paper: 'A4', group: 'A4 / Invoice',
    desc: 'Typography-first, no boxes — elegant and printer friendly.',
    html: HEAD('{{invoice_no}}', a4('th{background:none;border-bottom:2px solid #111}')) + `
<div style="display:flex;justify-content:space-between;align-items:baseline">
  <h1 style="letter-spacing:-.02em">{{shop_name}}</h1><div class="muted">{{invoice_no}} · {{date}}</div></div>
<div class="muted" style="margin-bottom:18px">{{address}} · {{phone}}</div>
<div class="muted">{{i_billed_to}}</div><div class="b" style="font-size:15px;margin-bottom:12px">{{customer_name}}</div>
<table><thead><tr><th>{{i_description}}</th><th class="r">{{i_qty}}</th><th class="r">{{i_rate}}</th><th class="r">{{i_amount}}</th></tr></thead>
<tbody>{{#items}}<tr><td>{{name}}</td><td class="r">{{qty}}</td><td class="r">{{rate}}</td><td class="r">{{amount}}</td></tr>{{/items}}</tbody></table>
<div style="display:flex;justify-content:flex-end;margin-top:16px"><div style="width:240px">
<div style="display:flex;justify-content:space-between"><span class="muted">{{t_subtotal}}</span><span>{{subtotal}}</span></div>
{{#has_gst}}<div style="display:flex;justify-content:space-between"><span class="muted">{{t_taxable_value}}</span><span>{{taxable}}</span></div>{{/has_gst}}
<div style="display:flex;justify-content:space-between"><span class="muted">{{t_tax}}</span><span>{{gst_total}}</span></div>
{{#tax_inclusive}}{{#has_gst}}<div class="muted">{{t_gst_incl_note}}</div>{{/has_gst}}{{/tax_inclusive}}
<div style="display:flex;justify-content:space-between;border-top:2px solid #111;margin-top:6px;padding-top:6px" class="tot"><span>{{t_total}}</span><span>{{total}}</span></div>
</div></div>
<div class="muted" style="margin-top:26px">{{total_words}}</div>
<div class="muted" style="margin-top:26px">{{terms}}</div>` + FOOT,
  },
  {
    id: 'a4-estimate', name: 'A4 Quotation / Estimate', paper: 'A4', group: 'A4 / Invoice',
    desc: 'Non-tax estimate with validity note — great before a sale.',
    html: HEAD('Estimate {{invoice_no}}', a4()) + `
<div style="display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:8px">
<div><h1>{{shop_name}}</h1><div class="muted">{{address}}<br>{{phone}}</div></div>
<div class="r"><div class="b" style="font-size:18px">{{i_estimate}}</div><div class="muted">{{invoice_no}}<br>{{date}}</div></div></div>
<div class="box" style="margin:12px 0"><div class="muted">{{i_prepared_for}}</div><div class="b">{{customer_name}}</div></div>
<table><thead><tr><th>#</th><th>{{i_item}}</th><th class="r">{{i_qty}}</th><th class="r">{{i_rate}}</th><th class="r">{{i_amount}}</th></tr></thead>
<tbody>{{#items}}<tr><td>{{sr}}</td><td>{{name}}</td><td class="r">{{qty}}</td><td class="r">{{rate}}</td><td class="r">{{amount}}</td></tr>{{/items}}</tbody></table>
<div style="display:flex;justify-content:flex-end;margin-top:12px"><table style="width:260px">
<tr><td class="tot">{{t_estimated_total}}</td><td class="r tot">{{total}}</td></tr></table></div>
<div class="box muted" style="margin-top:16px">{{f_estimate_note}}<br>{{terms}}</div>` + FOOT,
  },
  {
    id: 'a4-delivery', name: 'A4 Delivery Challan', paper: 'A4', group: 'Specialised',
    desc: 'Dispatch note with address block, no tax summary.',
    html: HEAD('Challan {{invoice_no}}', a4()) + `
<div style="display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:8px">
<div><h1>{{shop_name}}</h1><div class="muted">{{phone}} · {{gstin}}</div></div>
<div class="r"><div class="b" style="font-size:18px">{{i_delivery_challan}}</div><div class="muted">{{invoice_no}} · {{datetime}}</div></div></div>
<div style="display:flex;gap:12px;margin:12px 0">
<div class="box" style="flex:1"><div class="muted b">{{i_deliver_to}}</div><div class="b">{{customer_name}}</div><div>{{customer_phone}}</div><div class="muted">{{note}}</div></div>
<div class="box" style="flex:1"><div class="muted b">{{i_dispatch}}</div><div>{{i_channel_word}}: {{channel}}</div><div>{{i_packed_by}}: {{staff}}</div><div>{{i_items_word}}: {{item_count}} · {{i_qty}}: {{qty_total}}</div></div></div>
<table><thead><tr><th>#</th><th>{{i_item}}</th><th class="r">{{i_qty}}</th></tr></thead>
<tbody>{{#items}}<tr><td>{{sr}}</td><td>{{name}}</td><td class="r">{{qty}} {{unit}}</td></tr>{{/items}}</tbody></table>
<div style="display:flex;justify-content:space-between;margin-top:50px" class="muted">
<div style="border-top:1px solid #333;padding-top:4px;width:200px;text-align:center">{{f_receiver_sign}}</div>
<div style="border-top:1px solid #333;padding-top:4px;width:200px;text-align:center">{{for_shop}}</div></div>` + FOOT,
  },
  {
    id: 'kot-kitchen', name: 'Kitchen KOT', paper: '80mm', group: 'Specialised',
    desc: 'Kitchen order ticket — big item names, no prices.',
    html: HEAD('KOT {{invoice_no}}', thermal('80mm', 'body{font-size:14px}.it{font-size:16px;font-weight:800;margin:3px 0}')) + `
<div class="c sm">{{shop_name}}</div>
<div class="c b" style="font-size:18px">KOT · {{invoice_no}}</div>
<div class="c sm">{{channel}}{{#table}} · TABLE {{table}}{{/table}}</div>
<div class="c xs">{{datetime}} · {{staff}}</div>
<div class="hr2"></div>
{{#items}}<div class="it">{{qty}} × {{name}}</div>{{#note}}<div class="sm">↳ {{note}}</div>{{/note}}{{/items}}
<div class="hr2"></div><div class="c sm">{{item_count}} {{i_items_word}} · {{qty_total}} {{i_qty}}</div>
{{#note}}<div class="sm">{{f_order_note}}: {{note}}</div>{{/note}}` + FOOT,
  },
  {
    id: 'label-shelf', name: 'Shelf / Price Label', paper: '58mm', group: 'Specialised',
    desc: 'Per-item price tag strip with barcode, printed from a bill.',
    html: HEAD('Labels', thermal('58mm', '.lb{border:1px solid #000;padding:4px;margin-bottom:4px;text-align:center}.pr{font-size:20px;font-weight:900}')) + `
{{#items}}<div class="lb"><div class="sm b">{{name}}</div><div class="pr">{{rate}}</div>
<div class="xs">{{shop_name}}</div></div>{{/items}}` + FOOT,
  },
  {
    id: 'thermal-eod', name: 'Day Close (Z-Report)', paper: '80mm', group: 'Specialised',
    desc: 'End-of-day summary layout for the cash drawer reconciliation.',
    html: HEAD('Z-Report', thermal('80mm')) + `
<div class="c"><h1>{{shop_name}}</h1><div class="b">{{i_day_close}}</div><div class="xs">{{datetime}}</div></div>
<div class="hr2"></div>
<table class="sm"><tr><td>{{i_reference_bill}}</td><td class="r">{{invoice_no}}</td></tr>
<tr><td>{{i_cashier}}</td><td class="r">{{staff}}</td></tr></table>
<div class="hr"></div>
{{#items}}<table class="sm"><tr><td>{{name}}</td><td class="r">{{qty}}</td><td class="r">{{amount}}</td></tr></table>{{/items}}
<div class="hr"></div>
<table class="sm"><tr><td>{{t_gross_sales}}</td><td class="r">{{subtotal}}</td></tr>
{{#has_savings}}<tr><td>{{t_discounts}}</td><td class="r">-{{savings}}</td></tr>{{/has_savings}}<tr><td>{{t_tax_collected}}</td><td class="r">{{gst_total}}</td></tr></table>
<div class="hr2"></div><table><tr class="tot"><td>{{t_net}}</td><td class="r">{{total}}</td></tr></table>
<div class="hr"></div><div class="c xs">{{f_signature}}: ________________</div>` + FOOT,
  },
];

export const TEMPLATE_TOKENS: { token: string; desc: string }[] = [
  { token: '{{shop_name}}', desc: 'Store name' }, { token: '{{tagline}}', desc: 'Store tagline' },
  { token: '{{address}}', desc: 'Full address' }, { token: '{{phone}}', desc: 'Primary phone' },
  { token: '{{email}}', desc: 'Email' }, { token: '{{website}}', desc: 'Website' },
  { token: '{{gstin}}', desc: 'GSTIN' }, { token: '{{fssai}}', desc: 'FSSAI licence' },
  { token: '{{drug_license}}', desc: 'Drug licence no.' }, { token: '{{pan}}', desc: 'PAN' },
  { token: '{{cin}}', desc: 'CIN (company registration no.)' },
  { token: '{{token_no}}', desc: 'Token / queue no. (captured on bill, else bill-no tail)' },
  { token: '{{logo}}', desc: 'Uploaded logo (data URL)' }, { token: '{{signature}}', desc: 'Signature image' },
  { token: '{{invoice_no}}', desc: 'Bill number' }, { token: '{{date}} {{time}} {{datetime}}', desc: 'Date & time' },
  { token: '{{customer_name}}', desc: 'Customer name' }, { token: '{{customer_phone}}', desc: 'Customer phone' },
  { token: '{{staff}}', desc: 'Cashier name' }, { token: '{{channel}}', desc: 'Counter / delivery / takeaway' },
  { token: '{{table}}', desc: 'Table name (restaurants)' }, { token: '{{copy_label}}', desc: 'CUSTOMER / MERCHANT copy' },
  { token: '{{#items}} … {{/items}}', desc: 'Loop over line items' },
  { token: '{{sr}} {{name}} {{qty}} {{unit}} {{rate}} {{mrp}} {{gst}} {{hsn}} {{disc}} {{amount}} {{note}}', desc: 'Available inside the items loop' },
  { token: '{{qty3}} {{taxable}} {{cgst_amt}} {{sgst_amt}}', desc: 'Items loop: 3-decimal kg qty + per-line tax split' },
  { token: '{{item_count}} {{qty_total}} {{qty_total3}}', desc: 'Counts (qty_total3 = 3-decimal)' },
  { token: '{{#gst_summary}} {{rate}} {{half_rate}} {{taxable}} {{cgst}} {{sgst}} {{tax}} {{gross}} {{/gst_summary}}', desc: 'Rate-wise GST summary rows (5% / 12% / 18%)' },
  { token: '{{gst_sum_taxable}} {{gst_sum_cgst}} {{gst_sum_sgst}} {{gst_sum_tax}}', desc: 'GST summary total row' },
  { token: '{{subtotal}} {{item_discount}} {{bill_discount}} {{coupon}} {{coupon_value}}', desc: 'Discount block' },
  { token: '{{service_charge}} {{delivery_charge}} {{packaging_charge}} {{tip}}', desc: 'Extra charges' },
  { token: '{{taxable}} {{cgst}} {{sgst}} {{gst_total}} {{round_off}}', desc: 'Tax block' },
  { token: '{{total}} {{total_plain}} {{total_words}}', desc: 'Grand total' },
  { token: '{{savings}} {{#has_savings}}…{{/has_savings}}', desc: 'Savings, shown only when > 0' },
  { token: '{{pay_mode}} {{tendered}} {{change}}', desc: 'Payment info' },
  { token: '{{points_earned}} {{points_redeemed}}', desc: 'Loyalty' },
  { token: '{{upi_qr}} {{upi_id}}', desc: 'UPI QR image + VPA' },
  { token: '{{barcode}}', desc: 'Invoice barcode image' },
  { token: '{{footer}} {{terms}} {{note}}', desc: 'Footer, terms, bill note' },
];

/* sample sale used for template previews */
export function sampleSale(kind: 'grocery' | 'sweets' = 'grocery'): Sale {
  const line = (name: string, qty: number, price: number, gst: number, unit = 'pc', hsn = '') => ({
    id: Math.random().toString(36).slice(2), productId: 'x', name, qty, price, basePrice: price,
    cost: price * 0.7, gst, unit, discount: 0, ...(hsn ? { hsn } : {}),
  });
  const lines = kind === 'sweets'
    ? [line('Kaju Katli', 0.5, 960, 5, 'kg', '2106'), line('Motichoor Laddu', 1.25, 440, 5, 'kg', '2106'),
       line('Aloo Bhujia Namkeen', 0.25, 360, 12, 'kg', '2106'), line('Gift Box (Large)', 1, 40, 18, 'pc', '4819')]
    : [line('Basmati Rice 1kg', 2, 115, 5), line('Sunflower Oil 1L', 1, 149, 5), line('Tea Powder 500g', 1, 260, 5)];
  const sub = lines.reduce((t, l) => t + l.price * l.qty, 0);
  const ratio = (sub - 20) / sub;
  const gstAmt = lines.reduce((t, l) => t + (l.price * l.qty * ratio * l.gst) / (100 + l.gst), 0);
  const total = Math.round(sub - 20);
  const tendered = Math.ceil(total / 100) * 100 + (kind === 'sweets' ? 100 : 0);
  return {
    id: 'sample', invoiceNo: 'INV-00042', ts: Date.now(), lines, subTotal: sub, itemDiscount: 0,
    billDiscount: 20, couponValue: 0, taxable: sub - 20 - gstAmt, gstAmount: +gstAmt.toFixed(2),
    roundOff: +(total - (sub - 20)).toFixed(2), total, profit: 120, payMode: kind === 'sweets' ? 'cash' : 'upi', tendered,
    change: tendered - total, customerName: 'Aarav Sharma', staffName: 'Cashier 1',
    status: 'completed', pointsEarned: 6, channel: 'counter',
    ...(kind === 'sweets' ? { packagingCharge: 0, meta: { token: 42, boxType: 'Gift box' } } : {}),
  } as Sale;
}
