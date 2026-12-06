import type { Sale, CustomTemplate } from '@/db/types';
import type { Settings, UpiAccount } from '@/store/settings';
import { db } from '@/db/db';
import { money, dt } from './format';
import { TEMPLATES, renderTemplate, buildContext, type TemplateDef } from './templates';
import { upiLink, qrDataUrl } from './upi';
import { getSystem } from './systems';
import { useSettings } from '@/store/settings';
import { khataLinesForSale } from './khata';
import { sectionLang, billLabels, waGreeting, voidLine } from './billLang';
import { isDesktopApp, nativePrintHTML } from './nativeBridge';

export { TEMPLATES } from './templates';

export async function allTemplates(): Promise<TemplateDef[]> {
  const custom = await db.templates.toArray().catch(() => [] as CustomTemplate[]);
  return [
    ...TEMPLATES,
    ...custom.map((c) => ({ id: c.id, name: c.name, paper: c.paper, group: 'Custom' as any, desc: c.desc ?? 'Uploaded template', html: c.html, custom: true })),
  ];
}

export async function getTemplate(id: string): Promise<TemplateDef> {
  const found = TEMPLATES.find((t) => t.id === id);
  if (found) return found;
  const c = await db.templates.get(id);
  if (c) return { id: c.id, name: c.name, paper: c.paper, group: 'Custom' as any, desc: c.desc ?? '', html: c.html, custom: true };
  return TEMPLATES[0];
}

/** Void sale ki dobara print par bada VOID stamp — template chahe
 *  koi bhi ho, stamp hamesha dikhega (body ke bilkul upar ghusaya
 *  jata hai, template HTML ko chheda nahi jata). */
export function withVoidStamp(html: string, sale: Sale, s?: Settings): string {
  if (sale.status !== 'void') return html;
  const word = s ? billLabels(sectionLang(s, 'items')).i_void : 'VOID';
  const stamp = `<div style="border:4px solid #b91c1c;color:#b91c1c;font-weight:900;text-align:center;font-size:30px;letter-spacing:6px;padding:8px 4px;margin:8px 0;font-family:Arial,sans-serif">✕ ${word} ✕</div>`;
  return /<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, (m) => m + stamp) : stamp + html;
}

/** Khata/Balance lines (Hissa-1) har receipt par — VOID stamp wali hi
 *  vidhi: template chahe koi bhi ho (custom bhi), lines body ke aakhir
 *  me ghusai jati hain, bill ki KHATA section wali bhasha me. Koi khata
 *  asar na ho to kuch nahi chhapta. */
export function withKhataBlock(html: string, sale: Sale, s: Settings): string {
  const lines = khataLinesForSale(sale, (n) => money(n, s.currency), sectionLang(s, 'khata'));
  if (!lines.length) return html;
  const block = `<div style="border:1.5px dashed #000;padding:5px 6px;margin:7px 0;text-align:center;font-weight:700;font-size:12px;line-height:1.5">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, block + '</body>') : html + block;
}

/** Render a sale into printable HTML using a template id. */
export function metaText(sale: Sale): string {
  if (!sale.meta) return '';
  const sys = getSystem((useSettings.getState() as any).systemId);
  return sys.capture
    .filter((f) => f.printOnBill && f.scope === 'bill' && sale.meta![f.key])
    .map((f) => `${f.label}: ${sale.meta![f.key]}`)
    .join(' · ');
}

export async function renderReceipt(sale: Sale, s: Settings, templateId?: string, opts: { copyLabel?: string; upi?: UpiAccount | null } = {}) {
  const mt = metaText(sale);
  if (mt) sale = { ...sale, note: [sale.note, mt].filter(Boolean).join(' · ') };
  const tpl = await getTemplate(templateId ?? s.defaultTemplate);
  const upi = opts.upi ?? s.upiAccounts.find((u) => u.isDefault && u.active) ?? s.upiAccounts.find((u) => u.active) ?? null;
  let upiQr = '';
  if (upi && s.showUpiQrOnBill) {
    try { upiQr = await qrDataUrl(upiLink(upi, sale.total, sale.invoiceNo, sale.invoiceNo), 260); } catch { upiQr = ''; }
  }
  const ctx = buildContext(sale, s, { upiQr, upiId: upi?.vpa ?? '', copyLabel: opts.copyLabel, logo: s.logoDataUrl });
  let html = renderTemplate(tpl.html, { ...ctx, margin: s.printMargin });
  const scale = s.printFontScale ?? 1;
  if (scale !== 1) html = html.replace('</style>', `body{font-size:calc(1em * ${scale}) !important;zoom:${scale}}</style>`);
  return withKhataBlock(withVoidStamp(html, sale, s), sale, s);
}

/** Legacy helper kept for quick prints. */
export function receiptHTML(sale: Sale, s: Settings, size: '58mm' | '80mm' | 'a4' = '80mm') {
  const tpl = size === 'a4' ? TEMPLATES.find((t) => t.id === s.a4Template) ?? TEMPLATES[12]
    : size === '58mm' ? TEMPLATES.find((t) => t.paper === '58mm')!
    : TEMPLATES.find((t) => t.id === s.defaultTemplate) ?? TEMPLATES[0];
  return withKhataBlock(withVoidStamp(renderTemplate(tpl.html, { ...buildContext(sale, s, { logo: s.logoDataUrl }), margin: s.printMargin }), sale, s), sale, s);
}

export function printHTML(html: string, copies = 1) {
  const doc = copies > 1
    ? html.replace('</body>', Array.from({ length: copies - 1 }, () => '<div style="page-break-before:always"></div>').join('') + '</body>')
    : html;
  if (isDesktopApp()) {
    nativePrintHTML(doc, true).then((ok) => {
      if (!ok) fallbackBrowserPrint(doc);
    });
    return;
  }
  fallbackBrowserPrint(doc);
}

function fallbackBrowserPrint(doc: string) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentDocument!;
  d.open(); d.write(doc); d.close();
  setTimeout(() => { f.contentWindow?.focus(); f.contentWindow?.print(); setTimeout(() => f.remove(), 1500); }, 300);
}

export async function printSale(sale: Sale, s: Settings, templateId?: string, copyLabel?: string) {
  printHTML(await renderReceipt(sale, s, templateId, { copyLabel }), s.printCopies);
}

/** Settings ka shipped default greeting — user ne khud ka likha ho to
 *  wahi chalega; default ho to bill ki bhasha wala greeting lagega. */
export const WA_DEFAULT_TEMPLATE = 'Hi {customer}, thanks for shopping at {shop}! Your bill {invoice} of {total} is attached. {footer}';

export function saleText(sale: Sale, s: Settings) {
  const itemsLang = sectionLang(s, 'items');
  const lbl = billLabels(itemsLang);
  const line = (l: Sale['lines'][number]) => `• ${l.name} x${l.qty} = ${money(l.price * l.qty, s.currency)}`;
  const svcs = sale.lines.filter((l) => l.kind === 'service');
  const prods = sale.lines.filter((l) => l.kind !== 'service');
  const items = svcs.length && prods.length
    ? [`${lbl.i_products}:`, ...prods.map(line), `${lbl.i_services}:`, ...svcs.map(line)].join('\n')
    : sale.lines.map(line).join('\n');
  const upi = s.upiAccounts.find((u) => u.isDefault && u.active);
  const custom = s.waBillTemplate && s.waBillTemplate !== WA_DEFAULT_TEMPLATE;
  const greeting = custom ? s.waBillTemplate : waGreeting(itemsLang);
  const khata = khataLinesForSale(sale, (n) => money(n, s.currency), sectionLang(s, 'khata'));
  // GST ka hisaab WhatsApp bill par bhi aankh se mile: Taxable +
  // CGST + SGST (totals section ki bhasha me); inclusive par chhoti
  // "(GST sahit)" line; Round off sirf tab jab rakam 0 na ho.
  const tl = billLabels(sectionLang(s, 'totals'));
  const gstLines: string[] = [];
  if ((sale.gstAmount ?? 0) > 0) {
    const cg = +((sale.gstAmount / 2)).toFixed(2);
    const sg = +(sale.gstAmount - cg).toFixed(2);
    gstLines.push(`${tl.t_taxable_value}: ${money(sale.taxable, s.currency)}`);
    gstLines.push(`${tl.t_cgst}: ${money(cg, s.currency)} · ${tl.t_sgst}: ${money(sg, s.currency)}`);
    if (s.taxInclusive !== false) gstLines.push(tl.t_gst_incl_note);
  }
  if ((sale.roundOff ?? 0) !== 0) {
    gstLines.push(`${tl.t_round_off}: ${sale.roundOff > 0 ? '+' : ''}${money(sale.roundOff, s.currency)}`);
  }
  return (sale.status === 'void' ? voidLine(itemsLang) + '\n' : '')
    + greeting
    .replace('{customer}', sale.customerName ?? 'there')
    .replace('{shop}', s.shopName)
    .replace('{invoice}', sale.invoiceNo)
    .replace('{total}', money(sale.total, s.currency))
    .replace('{footer}', s.footerNote)
    + `\n\n${items}${gstLines.length ? `\n\n${gstLines.join('\n')}` : ''}${khata.length ? `\n\n${khata.join('\n')}` : ''}\n\n${dt(sale.ts)}${upi ? `\nUPI: ${upi.vpa}` : ''}`;
}

/**
 * WhatsApp number ki safai — wa.me ko hamesha country-code wala
 * number chahiye, bina code ke link khulta hi nahi:
 *   '98765 43210' / '+91 98765 43210' / '09876543210' → '919876543210'
 * Number pehchana na jaye (bahut chhota, galat) to null — caller
 * purane raste (bina number wala chat picker) par jata hai.
 */
export function normalizeWaPhone(raw?: string | null): string | null {
  if (!raw) return null;
  const d = String(raw).replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10) return /^[6-9]/.test(d) ? `91${d}` : null;
  if (d.length === 12 && d.startsWith('91')) return /^[6-9]/.test(d.slice(2)) ? d : null;
  if (d.length >= 11 && d.length <= 15) return d; // pehle se koi country code wala number
  return null;
}

/** Valid number ho to seedha usi graahak ki chat, warna chat picker. */
export const waLink = (phone: string, text: string) => {
  const n = normalizeWaPhone(phone);
  const q = `?text=${encodeURIComponent(text)}`;
  return n ? `https://wa.me/${n}${q}` : `https://wa.me/${q}`;
};
