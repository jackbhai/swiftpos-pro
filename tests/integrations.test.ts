import { describe, it, expect } from 'vitest';
import { INTEGRATIONS, isUnlockedFrom, stripSecrets, integrationById } from '../src/lib/integrations';
import {
  buildRazorpayLinkPayload, parseRazorpayStatus, parseStripeStatus, parseCashfreeStatus,
  buildCashfreeLinkPayload, buildWaTextPayload, buildWaTemplatePayload, buildMsg91Url,
  buildResendPayload, buildWebhookEvent, buildCalendarEvent, buildShiprocketOrder, parseAiJson,
} from '../src/lib/integrationsActions';
import { computeGstr3b, buildEinvoiceJson } from '../src/lib/gst';
import { buildTallyXml } from '../src/lib/tally';
import { permsFor, roleCanRoute } from '../src/lib/roles';
import { resolveGuideLang } from '../src/lib/guideLang';
import { PROVIDER_GUIDES, guideText } from '../src/lib/cloud/guide';
import { PROVIDER_INFO } from '../src/lib/cloud/providers';

const LANGS = ['hi', 'hinglish', 'en'] as const;
const ok3 = (t: any) => !!t && LANGS.every((l) => typeof t[l] === 'string' && t[l].trim().length > 0);

describe('registry completeness — har connector, 3 bhaashaen', () => {
  it('saare integrations ke tagline/steps/unlocks/field-help teeno bhaashaon me hain', () => {
    expect(INTEGRATIONS.length).toBeGreaterThanOrEqual(35);
    for (const d of INTEGRATIONS) {
      expect(ok3(d.tagline), `${d.id} tagline`).toBe(true);
      expect(d.setupSteps.length, `${d.id} steps`).toBeGreaterThan(0);
      d.setupSteps.forEach((s, i) => expect(ok3(s), `${d.id} step ${i}`).toBe(true));
      expect(d.unlocks.length, `${d.id} unlocks`).toBeGreaterThan(0);
      d.unlocks.forEach((u, i) => expect(ok3(u), `${d.id} unlock ${i}`).toBe(true));
      d.fields.forEach((f) => {
        expect(f.help, `${d.id}.${f.key} help hona chahiye`).toBeTruthy();
        expect(ok3(f.help), `${d.id}.${f.key} help 3-lang`).toBe(true);
      });
      (d.toggles || []).forEach((t) => expect(ok3(t.label), `${d.id} toggle ${t.key}`).toBe(true));
    }
  });
  it('har mode ka kam se kam ek connector hai aur bridge wale sach me bridge hain', () => {
    const modes = new Set(INTEGRATIONS.map((d) => d.mode));
    expect(modes.has('full')).toBe(true);
    expect(modes.has('bridge')).toBe(true);
    expect(modes.has('webhook')).toBe(true);
    for (const id of ['payu', 'phonepe', 'paytm']) expect(integrationById(id)?.mode).toBe('bridge');
    expect(integrationById('razorpay')?.mode).toBe('full');
  });
  it('DB provider guides bhi teeno bhaashaon me hain', () => {
    for (const g of PROVIDER_GUIDES) {
      for (const lang of LANGS) {
        const t = guideText(g, lang);
        expect(t.title.length, `${g.id}/${lang} title`).toBeGreaterThan(3);
        expect(t.steps.length).toBeGreaterThan(3);
        t.steps.forEach((s) => expect(s.trim().length).toBeGreaterThan(10));
        expect(t.after.trim().length).toBeGreaterThan(5);
      }
    }
    // Har provider ka PROVIDER_INFO entry hai
    for (const g of PROVIDER_GUIDES) expect(PROVIDER_INFO.some((p) => p.id === g.id)).toBe(true);
  });
});

describe('gating — bina connect kiye kuch unlock nahi', () => {
  it('empty state par sab band', () => {
    for (const d of INTEGRATIONS) expect(isUnlockedFrom({}, d.id)).toBe(false);
    expect(isUnlockedFrom(undefined, 'razorpay')).toBe(false);
  });
  it('connected flag hi unlock karta hai', () => {
    const st = { razorpay: { cfg: { keyId: 'rzp_live_x' }, connected: true, testedAt: 1, lastMsg: '', toggles: {} } };
    expect(isUnlockedFrom(st, 'razorpay')).toBe(true);
    expect(isUnlockedFrom(st, 'stripe')).toBe(false);
    const failed = { razorpay: { cfg: { keyId: 'rzp_live_x' }, connected: false, testedAt: 1, lastMsg: 'err', toggles: {} } };
    expect(isUnlockedFrom(failed, 'razorpay')).toBe(false);
  });
});

describe('stripSecrets — backup me raaz nahi', () => {
  it('secret fields hat te hain, aam fields rehte hain', () => {
    const st = {
      razorpay: { cfg: { keyId: 'rzp_live_1', keySecret: 'TOPSECRET' }, connected: true, testedAt: 5, lastMsg: '', toggles: {} },
      telegram: { cfg: { botToken: '123:ABC', chatId: '42' }, connected: true, testedAt: 5, lastMsg: '', toggles: {} },
    };
    const out = stripSecrets(INTEGRATIONS, st as any);
    expect(out.razorpay.cfg.keyId).toBe('rzp_live_1');
    expect(out.razorpay.cfg.keySecret).toBeFalsy(); // blank ho jata hai — value nahi rehti
    expect(out.telegram.cfg.botToken).toBeFalsy();
    expect(out.telegram.cfg.chatId).toBe('42');
    expect(JSON.stringify(out)).not.toContain('TOPSECRET');
    expect(JSON.stringify(out)).not.toContain('123:ABC');
  });
});

describe('payment payloads + status parsers', () => {
  it('razorpay payload — paise me amount, reference kata hua', () => {
    const p = buildRazorpayLinkPayload(499.5, { description: 'Bill INV-1', referenceId: 'x'.repeat(60), customerPhone: '9810098100' });
    expect(p.amount).toBe(49950);
    expect(p.currency).toBe('INR');
    expect(p.reference_id.length).toBe(40);
    expect(p.notify.sms).toBe(true);
  });
  it('status parsers', () => {
    expect(parseRazorpayStatus({ status: 'paid' })).toBe('paid');
    expect(parseRazorpayStatus({ status: 'created' })).toBe('pending');
    expect(parseRazorpayStatus({ status: 'expired' })).toBe('expired');
    expect(parseRazorpayStatus({})).toBe('unknown');
    expect(parseStripeStatus({ status: 'complete', payment_status: 'paid' })).toBe('paid');
    expect(parseStripeStatus({ status: 'open' })).toBe('pending');
    expect(parseCashfreeStatus({ link_status: 'PAID' })).toBe('paid');
    expect(parseCashfreeStatus({ link_status: 'ACTIVE' })).toBe('pending');
  });
  it('cashfree payload — 10-ank phone', () => {
    const p = buildCashfreeLinkPayload(100, { description: 'Bill', referenceId: 'INV-9', customerPhone: '+91 98100 98100' });
    expect(p.link_amount).toBe(100);
    expect(p.customer_details.customer_phone).toBe('9810098100');
  });
});

describe('messaging payload builders', () => {
  it('whatsapp text payload — 91 wala number', () => {
    const p = buildWaTextPayload('9810098100', 'Namaste');
    expect(p.to).toBe('919810098100');
    expect(p.text.body).toBe('Namaste');
    const t = buildWaTemplatePayload('919810098100', 'bill_ready', ['INV-1', '₹500']);
    expect(t.template.name).toBe('bill_ready');
    expect((t.template.components[0] as any).parameters).toHaveLength(2);
  });
  it('msg91 url + resend payload + webhook event + calendar event', () => {
    const u = buildMsg91Url({ authkey: 'K', senderId: 'SWFTPS', route: '4' }, '9810098100', 'Bill ₹500');
    expect(u).toContain('api.msg91.com');
    expect(u).toContain('authkey=K');
    expect(u).toContain('919810098100');
    const r = buildResendPayload({}, 'a@b.com', 'Bill', 'text');
    expect(r.to).toEqual(['a@b.com']);
    expect(r.from).toContain('resend.dev');
    const w = buildWebhookEvent('sale.created', { total: 10 });
    expect(w.event).toBe('swiftpos.sale.created');
    const c = buildCalendarEvent('Haircut — Ram', 1700000000000, 1700001800000, 'note');
    expect(c.action).toBe('event');
    expect(c.start).toBe(new Date(1700000000000).toISOString());
  });
  it('shiprocket order — COD/Prepaid sahi', () => {
    const o = buildShiprocketOrder(
      { invoiceNo: 'INV-7', ts: 1700000000000, total: 999.6, payMode: 'credit', lines: [{ name: 'Kurti', qty: 2, price: 499 }] },
      { name: 'Seema', phone: '9810098100', address: 'Delhi' },
      { name: 'Shop', phone: '9810098100', address: 'Delhi' });
    expect(o.payment_method).toBe('COD');
    expect(o.sub_total).toBe(1000);
    expect(o.order_items[0].units).toBe(2);
  });
  it('parseAiJson — gande text se bhi JSON nikalta hai', () => {
    expect(parseAiJson('```json\n{"name":"Chai"}\n```')).toEqual({ name: 'Chai' });
    expect(parseAiJson('koi json nahi')).toBeNull();
  });
});

const sale = (over: any = {}): any => ({
  id: 's1', invoiceNo: 'INV-1', ts: Date.now(), status: 'paid', payMode: 'cash', total: 1180,
  lines: [{ name: 'Item', qty: 1, price: 1180, gst: 18, discount: 0 }],
  payments: [{ mode: 'cash', amount: 1180 }], ...over,
});

describe('GSTR-3B math', () => {
  it('tax-inclusive line se taxable + tax alag hota hai, ITC kat ta hai', () => {
    const g = computeGstr3b([sale()], [{ status: 'received', lines: [{ price: 590, qty: 1, gst: 18, discount: 0 }] }] as any);
    expect(g.outwardTaxable).toBe(1000);
    expect(g.outwardTax).toBe(180);
    expect(g.itc).toBe(90);
    expect(g.netPayable).toBe(90);
    expect(g.byRate).toEqual([{ rate: 18, taxable: 1000, tax: 180 }]);
  });
  it('void/refunded sale gin ti nahi', () => {
    const g = computeGstr3b([sale({ status: 'void' })], []);
    expect(g.outwardTax).toBe(0);
    expect(g.salesCount).toBe(0);
  });
  it('e-invoice JSON IRP shape', () => {
    const j: any = buildEinvoiceJson(sale(), { shopName: 'Shop', gstin: '07ABCDE1234F1Z5', address: 'Delhi' }, { name: 'Buyer', gstin: '07PQRSX9876K1Z2' });
    expect(j.Version).toBe('1.1');
    expect(j.SellerDtls.Gstin).toBe('07ABCDE1234F1Z5');
    expect(j.BuyerDtls.Gstin).toBe('07PQRSX9876K1Z2');
    expect(j.ItemList[0].AssAmt).toBe(1000);
    expect(j.ValDtls.TotInvVal).toBe(1180);
  });
});

describe('Tally XML', () => {
  it('well-formed banein — envelope, voucher, ledger entries', () => {
    const xml = buildTallyXml([sale()], [{ id: 'p1', poNo: 'PO-1', ts: Date.now(), status: 'received', total: 590, vendorName: 'Vendor', lines: [{ name: 'Raw', qty: 1, price: 590, gst: 18 }] }] as any, { shopName: 'Shop', gstin: '07ABCDE1234F1Z5' });
    expect(xml).toContain('<ENVELOPE>');
    expect(xml).toContain('</ENVELOPE>');
    expect(xml).toContain('<VOUCHER');
    expect(xml).toContain('Sales');
    expect(xml).toContain('Purchase');
    // har khula tag band bhi ho (rough well-formedness)
    for (const tag of ['ENVELOPE', 'BODY', 'IMPORTDATA', 'REQUESTDATA', 'TALLYMESSAGE', 'VOUCHER', 'ALLLEDGERENTRIES.LIST']) {
      const open = (xml.match(new RegExp(`<${tag}[ >]`, 'g')) || []).length;
      const close = (xml.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      expect(close, tag).toBeGreaterThanOrEqual(Math.min(open, 1));
    }
    expect(xml).not.toContain('&amp;amp;');
  });
  it('khaali data par bhi valid envelope', () => {
    const xml = buildTallyXml([], [], { shopName: 'S', gstin: '' });
    expect(xml).toContain('<ENVELOPE>');
  });
});

describe('roles matrix', () => {
  it('owner sab, manager beech, cashier seemit', () => {
    expect(permsFor('owner').integrations).toBe(true);
    expect(permsFor('manager').integrations).toBe(false);
    expect(permsFor('manager').maxDiscountPct).toBe(50);
    expect(permsFor('cashier').refund).toBe(false);
    expect(permsFor('cashier').maxDiscountPct).toBe(10);
    expect(roleCanRoute('cashier', '/pos')).toBe(true);
    expect(roleCanRoute('cashier', '/')).toBe(true);
    expect(roleCanRoute('cashier', '/insights')).toBe(false); // '/' entry har page nahi kholti (bug fix)
    expect(roleCanRoute('cashier', '/cloud')).toBe(false);
    expect(roleCanRoute('cashier', '/reports')).toBe(false);
    expect(roleCanRoute('manager', '/insights')).toBe(true);
    expect(roleCanRoute('owner', '/anything')).toBe(true);
    expect(roleCanRoute(null, '/settings')).toBe(true); // login nahi = owner vyavhaar
  });
});

describe('guide language — default English (user ka correction)', () => {
  it('bina choice ke English; Settings ki choice hi lagu', () => {
    expect(resolveGuideLang(null, 'en')).toBe('en'); // app ka default English hai — yahi aam haalat hai
    // Neeche wale tab bante hain jab user ne Settings → Appearance me KHUD
    // Hindi/Hinglish chuna ho — wahi explicit choice guidance me lagu hoti hai.
    expect(resolveGuideLang(null, 'hinglish')).toBe('hinglish');
    expect(resolveGuideLang(null, 'hi')).toBe('hi');
    expect(resolveGuideLang('hinglish', 'en')).toBe('hinglish'); // wizard ki local choice sabse upar
    expect(resolveGuideLang('en', 'hi')).toBe('en');
  });
});
