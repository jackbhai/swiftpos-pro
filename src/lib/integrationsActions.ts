/**
 * Phase G — integration ACTIONS: jo kaam unlock hone par asal me hota hai.
 * Har function pehle gate check karta hai (connected hai ya nahi) — bina
 * connection ke ye kuch nahi karte. Payload builders pure hain (tested).
 */
import { cfgOf, unlockedNow, saveIntegration, publishNtfy, sendLaafficSms, type Cfg } from '@/lib/integrations';

const err = (e: any) => (e?.message || String(e)).slice(0, 200);
const basic = (u: string, p: string) => 'Basic ' + btoa(`${u}:${p}`);
export interface ActionResult { ok: boolean; message: string; url?: string; id?: string }
const noConn = (name: string): ActionResult => ({ ok: false, message: `${name} connected nahi hai — Settings → Integrations se jodiye` });

/* ============================================================ PAYMENT LINKS */
export function buildRazorpayLinkPayload(amountRs: number, opts: { description: string; referenceId: string; customerName?: string; customerPhone?: string; customerEmail?: string }) {
  return {
    amount: Math.round(amountRs * 100), currency: 'INR',
    description: opts.description, reference_id: opts.referenceId.slice(0, 40),
    customer: { name: opts.customerName || 'Customer', contact: opts.customerPhone || undefined, email: opts.customerEmail || undefined },
    notify: { sms: !!opts.customerPhone, email: !!opts.customerEmail },
    reminder_enable: true,
  };
}
export async function razorpayCreateLink(amountRs: number, opts: { description: string; referenceId: string; customerName?: string; customerPhone?: string; customerEmail?: string }): Promise<ActionResult> {
  if (!unlockedNow('razorpay')) return noConn('Razorpay');
  const cfg = cfgOf('razorpay');
  try {
    const r = await fetch('https://api.razorpay.com/v1/payment_links', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: basic(cfg.keyId, cfg.keySecret) }, body: JSON.stringify(buildRazorpayLinkPayload(amountRs, opts)) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.short_url) return { ok: true, message: 'Payment link ban gaya', url: j.short_url, id: j.id };
    return { ok: false, message: j?.error?.description || `Razorpay HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export function parseRazorpayStatus(j: any): 'paid' | 'pending' | 'expired' | 'unknown' {
  const s = String(j?.status || '').toLowerCase();
  if (s === 'paid') return 'paid';
  if (s === 'expired' || s === 'cancelled') return 'expired';
  if (s === 'created' || s === 'partially_paid') return 'pending';
  return 'unknown';
}
export async function razorpayCheckLink(id: string): Promise<ActionResult & { status?: string }> {
  if (!unlockedNow('razorpay')) return noConn('Razorpay');
  const cfg = cfgOf('razorpay');
  try {
    const r = await fetch(`https://api.razorpay.com/v1/payment_links/${id}`, { headers: { Authorization: basic(cfg.keyId, cfg.keySecret) } });
    const j = await r.json().catch(() => ({}));
    const status = parseRazorpayStatus(j);
    return { ok: r.ok, status, message: status === 'paid' ? 'Paisa aa gaya ' : status === 'expired' ? 'Link expire/cancel ho gaya' : 'Abhi payment nahi aaya' };
  } catch (e) { return { ok: false, message: err(e) }; }
}

export function buildStripeLinkRequests(amountRs: number, currency: string, description: string) {
  return {
    priceBody: new URLSearchParams({ currency: currency.toLowerCase(), 'unit_amount': String(Math.round(amountRs * 100)), 'product_data[name]': description }).toString(),
    linkBody: (priceId: string) => new URLSearchParams({ 'line_items[0][price]': priceId, 'line_items[0][quantity]': '1' }).toString(),
  };
}
export async function stripeCreateLink(amountRs: number, description: string): Promise<ActionResult> {
  if (!unlockedNow('stripe')) return noConn('Stripe');
  const cfg = cfgOf('stripe');
  const headers = { Authorization: `Bearer ${cfg.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' };
  try {
    const req = buildStripeLinkRequests(amountRs, 'inr', description);
    const pr = await fetch('https://api.stripe.com/v1/prices', { method: 'POST', headers, body: req.priceBody });
    const pj = await pr.json().catch(() => ({}));
    if (!pr.ok || !pj.id) return { ok: false, message: pj?.error?.message || `Stripe HTTP ${pr.status}` };
    const lr = await fetch('https://api.stripe.com/v1/payment_links', { method: 'POST', headers, body: req.linkBody(pj.id) });
    const lj = await lr.json().catch(() => ({}));
    if (lr.ok && lj.url) return { ok: true, message: 'Stripe link ban gaya', url: lj.url, id: lj.id };
    return { ok: false, message: lj?.error?.message || `Stripe HTTP ${lr.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export function parseStripeStatus(j: any): 'paid' | 'pending' | 'unknown' {
  // Payment Links API me direct "paid" status nahi milta; checkout sessions se pata chalta hai.
  if (j?.payment_status === 'paid' || j?.status === 'complete') return 'paid';
  if (j?.status === 'open' || j?.active === false) return 'pending';
  return 'unknown';
}
export async function stripeCheckLink(id: string): Promise<ActionResult & { status?: string }> {
  if (!unlockedNow('stripe')) return noConn('Stripe');
  const cfg = cfgOf('stripe');
  try {
    const r = await fetch(`https://api.stripe.com/v1/checkout/sessions?payment_link=${id}&limit=5`, { headers: { Authorization: `Bearer ${cfg.secretKey}` } });
    const j = await r.json().catch(() => ({}));
    const paid = (j.data || []).find((x: any) => parseStripeStatus(x) === 'paid');
    return { ok: r.ok, status: paid ? 'paid' : 'pending', message: paid ? 'Paisa aa gaya ' : 'Abhi payment nahi aaya' };
  } catch (e) { return { ok: false, message: err(e) }; }
}

export function buildCashfreeLinkPayload(amountRs: number, opts: { description: string; referenceId: string; customerName?: string; customerPhone?: string }) {
  return {
    link_id: `sp_${opts.referenceId.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 30)}_${Date.now().toString(36)}`,
    link_amount: Math.round(amountRs * 100) / 100, link_currency: 'INR', link_purpose: opts.description.slice(0, 100),
    customer_details: { customer_name: opts.customerName || 'Customer', customer_phone: (opts.customerPhone || '').replace(/\D/g, '').slice(-10) || '9999999999' },
    link_notify: { send_sms: !!opts.customerPhone, send_email: false },
  };
}
export async function cashfreeCreateLink(amountRs: number, opts: { description: string; referenceId: string; customerName?: string; customerPhone?: string }): Promise<ActionResult> {
  if (!unlockedNow('cashfree')) return noConn('Cashfree');
  const cfg = cfgOf('cashfree');
  const host = cfg.env === 'production' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com';
  try {
    const r = await fetch(`${host}/pg/links`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-client-id': cfg.appId, 'x-client-secret': cfg.secretKey, 'x-api-version': '2023-08-01' }, body: JSON.stringify(buildCashfreeLinkPayload(amountRs, opts)) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.link_url) return { ok: true, message: 'Cashfree link ban gaya', url: j.link_url, id: j.link_id };
    return { ok: false, message: j?.message || `Cashfree HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export function parseCashfreeStatus(j: any): 'paid' | 'pending' | 'expired' | 'unknown' {
  const s = String(j?.link_status || '').toUpperCase();
  if (s === 'PAID') return 'paid';
  if (s === 'EXPIRED' || s === 'CANCELLED') return 'expired';
  if (s === 'ACTIVE' || s === 'PARTIALLY_PAID') return 'pending';
  return 'unknown';
}
export async function cashfreeCheckLink(id: string): Promise<ActionResult & { status?: string }> {
  if (!unlockedNow('cashfree')) return noConn('Cashfree');
  const cfg = cfgOf('cashfree');
  const host = cfg.env === 'production' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com';
  try {
    const r = await fetch(`${host}/pg/links/${id}`, { headers: { 'x-client-id': cfg.appId, 'x-client-secret': cfg.secretKey, 'x-api-version': '2023-08-01' } });
    const j = await r.json().catch(() => ({}));
    const status = parseCashfreeStatus(j);
    return { ok: r.ok, status, message: status === 'paid' ? 'Paisa aa gaya ' : 'Abhi payment nahi aaya' };
  } catch (e) { return { ok: false, message: err(e) }; }
}

/** PayPal: OAuth token → order banao → approve link. */
export async function paypalCreateLink(amountRs: number, description: string, referenceId: string): Promise<ActionResult> {
  if (!unlockedNow('paypal')) return noConn('PayPal');
  const cfg = cfgOf('paypal');
  const host = cfg.env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  const currency = (cfg.currency || 'USD').toUpperCase();
  try {
    const tr = await fetch(`${host}/v1/oauth2/token`, { method: 'POST', headers: { Authorization: basic(cfg.clientId, cfg.secret), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
    const tj = await tr.json().catch(() => ({}));
    if (!tr.ok || !tj.access_token) return { ok: false, message: 'PayPal login (token) fail — keys check kijiye' };
    const r = await fetch(`${host}/v2/checkout/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tj.access_token}` },
      body: JSON.stringify({ intent: 'CAPTURE', purchase_units: [{ reference_id: referenceId.slice(0, 120), description: description.slice(0, 127), amount: { currency_code: currency, value: amountRs.toFixed(2) } }] }),
    });
    const j = await r.json().catch(() => ({}));
    const link = (j.links || []).find((l: any) => l.rel === 'approve')?.href;
    if (r.ok && link) return { ok: true, message: 'PayPal link ban gaya', url: link, id: j.id };
    return { ok: false, message: j?.details?.[0]?.description || `PayPal HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}

/** Bridge gateways (PayU/PhonePe/Paytm): bridge POST /pay/{id}/link */
export function buildBridgePayPayload(provider: string, amountRs: number, opts: { description: string; referenceId: string; customerName?: string; customerPhone?: string; creds: Cfg }) {
  return { provider, amount: amountRs, description: opts.description, referenceId: opts.referenceId, customer: { name: opts.customerName || '', phone: opts.customerPhone || '' }, creds: opts.creds };
}
export async function bridgeCreateLink(provider: 'payu' | 'phonepe' | 'paytm', amountRs: number, opts: { description: string; referenceId: string; customerName?: string; customerPhone?: string }): Promise<ActionResult> {
  if (!unlockedNow(provider)) return noConn(provider);
  const cfg = cfgOf(provider);
  const { bridgeUrl, bridgeToken, ...creds } = cfg;
  try {
    const r = await fetch(`${bridgeUrl.replace(/\/$/, '')}/pay/${provider}/link`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(bridgeToken ? { Authorization: `Bearer ${bridgeToken}` } : {}) }, body: JSON.stringify(buildBridgePayPayload(provider, amountRs, { ...opts, creds })) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && (j.link || j.url)) return { ok: true, message: 'Payment link ban gaya (bridge se)', url: j.link || j.url, id: j.id || j.txnId };
    return { ok: false, message: j?.error || `Bridge HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export async function bridgeCheckLink(provider: 'payu' | 'phonepe' | 'paytm', id: string): Promise<ActionResult & { status?: string }> {
  if (!unlockedNow(provider)) return noConn(provider);
  const cfg = cfgOf(provider);
  try {
    const r = await fetch(`${cfg.bridgeUrl.replace(/\/$/, '')}/pay/${provider}/status/${encodeURIComponent(id)}`, { headers: cfg.bridgeToken ? { Authorization: `Bearer ${cfg.bridgeToken}` } : {} });
    const j = await r.json().catch(() => ({}));
    const status = j?.paid ? 'paid' : 'pending';
    return { ok: r.ok, status, message: j?.paid ? 'Paisa aa gaya ' : 'Abhi payment nahi aaya' };
  } catch (e) { return { ok: false, message: err(e) }; }
}

export function buildCustomPayPayload(amountRs: number, opts: { description: string; referenceId: string; customerName?: string; customerPhone?: string }) {
  return { amount: amountRs, currency: 'INR', description: opts.description, reference: opts.referenceId, customer: { name: opts.customerName || '', phone: opts.customerPhone || '' } };
}
export async function customPayCreateLink(amountRs: number, opts: { description: string; referenceId: string; customerName?: string; customerPhone?: string }): Promise<ActionResult> {
  if (!unlockedNow('custompay')) return noConn('Custom provider');
  const cfg = cfgOf('custompay');
  try {
    const r = await fetch(cfg.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}) }, body: JSON.stringify(buildCustomPayPayload(amountRs, opts)) });
    const j = await r.json().catch(() => ({}));
    const url = j.link || j.url || j.short_url;
    if (r.ok && url) return { ok: true, message: 'Payment link ban gaya', url, id: j.id || j.link_id };
    return { ok: false, message: j?.error || j?.message || `Provider HTTP ${r.status} (jawab me link/url nahi mila)` };
  } catch (e) { return { ok: false, message: err(e) }; }
}

/* ================================================================ MESSAGING */
export const intlPhone = (p: string) => { const d = (p || '').replace(/\D/g, '').replace(/^0+/, ''); return d.length === 10 ? `91${d}` : d; };
export function buildWaTextPayload(to: string, text: string) {
  return { messaging_product: 'whatsapp', recipient_type: 'individual', to: intlPhone(to), type: 'text', text: { body: text, preview_url: false } };
}
export function buildWaTemplatePayload(to: string, template: string, params: string[], lang = 'en') {
  return { messaging_product: 'whatsapp', to: intlPhone(to), type: 'template', template: { name: template, language: { code: lang }, components: params.length ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] : [] } };
}
export async function waSendText(to: string, text: string, templateParams?: string[]): Promise<ActionResult> {
  if (!unlockedNow('whatsapp')) return noConn('WhatsApp');
  const cfg = cfgOf('whatsapp');
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.token}` };
  const url = `https://graph.facebook.com/v21.0/${cfg.phoneNumberId}/messages`;
  try {
    let r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(buildWaTextPayload(to, text)) });
    if (!r.ok && cfg.templateBill) {
      // 24h window band ho to template se bhejo (Meta ka niyam).
      r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(buildWaTemplatePayload(to, cfg.templateBill, templateParams || [text.slice(0, 100)])) });
    }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, message: 'WhatsApp bhej diya ', id: j?.messages?.[0]?.id };
    return { ok: false, message: j?.error?.message || `WhatsApp HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}

export function buildMsg91Url(cfg: Cfg, mobile: string, message: string) {
  const p = new URLSearchParams({ authkey: cfg.authkey, mobiles: intlPhone(mobile), message, sender: cfg.senderId, route: cfg.route || '4', country: '91' });
  return `https://api.msg91.com/api/sendhttp.php?${p.toString()}`;
}
export async function laafficSmsSend(to: string, message: string): Promise<ActionResult> {
  if (!unlockedNow('laaffic')) return noConn('SMS (Laaffic)');
  const r = await sendLaafficSms(cfgOf('laaffic'), intlPhone(to), message);
  return { ok: r.ok, message: r.ok ? 'SMS bhej diya (Laaffic)' : r.message, id: r.msgId };
}
export async function smsSend(to: string, message: string): Promise<ActionResult> {
  if (!unlockedNow('sms')) {
    if (unlockedNow('laaffic')) return laafficSmsSend(to, message);
    return noConn('SMS (MSG91)');
  }
  const cfg = cfgOf('sms');
  try {
    const r = await fetch(buildMsg91Url(cfg, to, message));
    const t = await r.text();
    if (r.ok && !/error/i.test(t.slice(0, 60))) return { ok: true, message: 'SMS bhej diya ' };
    return { ok: false, message: `MSG91: ${t.slice(0, 140)}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}

export function buildResendPayload(cfg: Cfg, to: string, subject: string, text: string) {
  return { from: cfg.from || 'SwiftPOS <onboarding@resend.dev>', to: [to], subject, text };
}
export async function emailSend(to: string, subject: string, text: string): Promise<ActionResult> {
  if (!unlockedNow('email')) return noConn('Email');
  const cfg = cfgOf('email');
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` }, body: JSON.stringify(buildResendPayload(cfg, to, subject, text)) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, message: 'Email bhej diya ', id: j.id };
    return { ok: false, message: j?.message || `Resend HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}

/* ================================================================== ALERTS */
export async function telegramSend(text: string): Promise<ActionResult> {
  if (!unlockedNow('telegram')) return noConn('Telegram');
  const cfg = cfgOf('telegram');
  try {
    const r = await fetch(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: cfg.chatId, text }) });
    return r.ok ? { ok: true, message: 'Telegram alert gaya ' } : { ok: false, message: `Telegram HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export async function ntfySend(text: string, title = 'SwiftPOS'): Promise<ActionResult> {
  if (!unlockedNow('ntfy')) return noConn('ntfy');
  const r = await publishNtfy(cfgOf('ntfy'), text, title);
  return { ok: r.ok, message: r.ok ? 'ntfy alert gaya' : r.message };
}
export async function discordSend(text: string): Promise<ActionResult> {
  if (!unlockedNow('discord')) return noConn('Discord');
  const cfg = cfgOf('discord');
  try {
    const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text.slice(0, 1900) }) });
    return r.ok || r.status === 204 ? { ok: true, message: 'Discord alert gaya ' } : { ok: false, message: `Discord HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export async function slackSend(text: string): Promise<ActionResult> {
  if (!unlockedNow('slack')) return noConn('Slack');
  const cfg = cfgOf('slack');
  try {
    const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    return r.ok ? { ok: true, message: 'Slack alert gaya ' } : { ok: false, message: `Slack HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export function buildWebhookEvent(event: string, data: any) {
  return { event: `swiftpos.${event}`, ts: Date.now(), data };
}
export async function webhookSend(event: string, data: any): Promise<ActionResult> {
  if (!unlockedNow('webhook')) return noConn('Webhook');
  const cfg = cfgOf('webhook');
  try {
    const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cfg.secret ? { 'X-SwiftPOS-Secret': cfg.secret } : {}) }, body: JSON.stringify(buildWebhookEvent(event, data)) });
    return r.ok ? { ok: true, message: 'Webhook event gaya ' } : { ok: false, message: `Webhook HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}

/** Owner alert fan-out: jo channels jude + toggle on hain, sab par bhejo. */
export async function sendOwnerAlert(kind: 'bigSale' | 'dayClose' | 'lowStock', text: string): Promise<string[]> {
  const { toggleOn } = await import('@/lib/integrations');
  const done: string[] = [];
  const key = kind === 'bigSale' ? 'alertBigSale' : kind === 'dayClose' ? 'alertDayClose' : 'alertLowStock';
  if (toggleOn('telegram', key)) { const r = await telegramSend(text); if (r.ok) done.push('Telegram'); }
  if (toggleOn('ntfy', key)) { const r = await ntfySend(text, 'SwiftPOS Alert'); if (r.ok) done.push('ntfy'); }
  if (toggleOn('discord', key)) { const r = await discordSend(text); if (r.ok) done.push('Discord'); }
  if (toggleOn('slack', key)) { const r = await slackSend(text); if (r.ok) done.push('Slack'); }
  const evKey = kind === 'bigSale' ? 'evBigSale' : kind === 'dayClose' ? 'evDayClose' : 'evLowStock';
  if (toggleOn('webhook', evKey)) { const r = await webhookSend(kind, { text }); if (r.ok) done.push('Webhook'); }
  return done;
}

/* ============================================================== DATA & AI */
export async function sheetsPush(sheet: string, rows: any[][]): Promise<ActionResult> {
  if (!unlockedNow('sheets')) return noConn('Google Sheets');
  const cfg = cfgOf('sheets');
  try {
    const r = await fetch(cfg.scriptUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'append', sheet, rows }) });
    const j = await r.json().catch(() => ({}));
    return r.ok && j.ok ? { ok: true, message: `Sheet "${sheet}" me ${rows.length} rows gayi ` } : { ok: false, message: 'Sheet ne sahi jawab nahi diya — script deploy check kijiye' };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export function buildCalendarEvent(title: string, startTs: number, endTs: number, description: string) {
  return { action: 'event', title, start: new Date(startTs).toISOString(), end: new Date(endTs).toISOString(), description };
}
export async function gcalPushEvent(title: string, startTs: number, endTs: number, description: string): Promise<ActionResult> {
  if (!unlockedNow('gcal')) return noConn('Google Calendar');
  const cfg = cfgOf('gcal');
  try {
    const r = await fetch(cfg.scriptUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(buildCalendarEvent(title, startTs, endTs, description)) });
    const j = await r.json().catch(() => ({}));
    return r.ok && j.ok ? { ok: true, message: 'Calendar event ban gaya ', id: j.id } : { ok: false, message: 'Calendar script ne jawab nahi diya' };
  } catch (e) { return { ok: false, message: err(e) }; }
}

/** AI provider chuno: Gemini pehle, phir OpenAI. Dono band to null. */
export function aiProvider(): 'gemini' | 'openai' | null {
  if (unlockedNow('gemini')) return 'gemini';
  if (unlockedNow('openai')) return 'openai';
  return null;
}
export async function aiText(prompt: string): Promise<ActionResult> {
  const p = aiProvider();
  if (!p) return noConn('AI (Gemini/OpenAI)');
  try {
    if (p === 'gemini') {
      const cfg = cfgOf('gemini');
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(cfg.apiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }) });
      const j = await r.json().catch(() => ({}));
      const text = j?.candidates?.[0]?.content?.parts?.map((x: any) => x.text || '').join('') || '';
      return r.ok && text ? { ok: true, message: text } : { ok: false, message: j?.error?.message || `Gemini HTTP ${r.status} (quota/key check kijiye)` };
    }
    const cfg = cfgOf('openai');
    const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` }, body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }] }) });
    const j = await r.json().catch(() => ({}));
    const text = j?.choices?.[0]?.message?.content || '';
    return r.ok && text ? { ok: true, message: text } : { ok: false, message: j?.error?.message || `OpenAI HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export async function aiVisionJson(imageDataUrl: string, prompt: string): Promise<ActionResult & { json?: any }> {
  const p = aiProvider();
  if (!p) return noConn('AI (Gemini/OpenAI)');
  const m = imageDataUrl.match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
  if (!m) return { ok: false, message: 'Photo ka format samajh nahi aaya' };
  try {
    if (p === 'gemini') {
      const cfg = cfgOf('gemini');
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(cfg.apiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: m[1], data: m[2] } }] }] }) });
      const j = await r.json().catch(() => ({}));
      const text = j?.candidates?.[0]?.content?.parts?.map((x: any) => x.text || '').join('') || '';
      const json = parseAiJson(text);
      return r.ok && json ? { ok: true, message: 'AI ne photo padh liya', json } : { ok: false, message: j?.error?.message || 'AI se saaf jawab nahi mila' };
    }
    const cfg = cfgOf('openai');
    const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` }, body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: imageDataUrl } }] }] }) });
    const j = await r.json().catch(() => ({}));
    const json = parseAiJson(j?.choices?.[0]?.message?.content || '');
    return r.ok && json ? { ok: true, message: 'AI ne photo padh liya', json } : { ok: false, message: j?.error?.message || 'AI se saaf jawab nahi mila' };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export function parseAiJson(text: string): any | null {
  if (!text) return null;
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/* ================================================================= PRINT */
export async function printNodePrint(title: string, content: string): Promise<ActionResult> {
  if (!unlockedNow('printnode')) return noConn('PrintNode');
  const cfg = cfgOf('printnode');
  try {
    let printerId = cfg.printerId ? Number(cfg.printerId) : NaN;
    if (!printerId) {
      const pr = await fetch('https://api.printnode.com/printers', { headers: { Authorization: basic(cfg.apiKey, '') } });
      const pj = await pr.json().catch(() => []);
      printerId = Array.isArray(pj) ? pj[0]?.id : NaN;
      if (!printerId) return { ok: false, message: 'PrintNode par koi printer nahi mila — pehle computer app jodiye' };
    }
    const r = await fetch('https://api.printnode.com/printjobs', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: basic(cfg.apiKey, '') }, body: JSON.stringify({ printerId, title, contentType: 'raw_base64', content: btoa(unescape(encodeURIComponent(content))), source: 'SwiftPOS Pro' }) });
    return r.ok ? { ok: true, message: 'Cloud print bhej diya ' } : { ok: false, message: `PrintNode HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}

/* ============================================================= SHIPROCKET */
export async function shiprocketPushOrder(order: any): Promise<ActionResult> {
  if (!unlockedNow('shiprocket')) return noConn('Shiprocket');
  const cfg = cfgOf('shiprocket');
  let token = cfg._token;
  const login = async () => {
    const r = await fetch('https://apiv2.shiprocket.in/v1/external/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: cfg.email, password: cfg.password }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j.token as string : null;
  };
  try {
    if (!token) { token = await login(); if (!token) return { ok: false, message: 'Shiprocket login fail — email/password check kijiye' }; saveIntegration('shiprocket', { cfg: { ...cfg, _token: token } }); }
    const r = await fetch('https://apiv2.shiprocket.in/v1/external/orders/create/adhoc', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(order) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && (j.order_id || j.shipment_id)) return { ok: true, message: `Shiprocket order ban gaya (ID ${j.order_id || j.shipment_id}) `, id: String(j.order_id || j.shipment_id) };
    return { ok: false, message: j?.message || `Shiprocket HTTP ${r.status}` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
export function buildShiprocketOrder(sale: any, customer: any, _shop: { name: string; phone: string; address: string; pincode?: string }) {
  const lines = (sale.lines || []).map((l: any) => ({ name: l.name, sku: l.sku || l.productId || 'ITEM', units: l.qty, selling_price: l.price, discount: l.discount || 0, tax: l.gst || 0 }));
  return {
    order_id: sale.invoiceNo, order_date: new Date(sale.ts).toISOString().slice(0, 10),
    pickup_location: 'Primary', channel_id: '', comment: 'SwiftPOS Pro',
    billing_customer_name: customer?.name || sale.customerName || 'Customer',
    billing_last_name: '', billing_address: customer?.address || '', billing_city: customer?.city || '',
    billing_pincode: customer?.pincode || '', billing_state: customer?.state || '', billing_country: 'India',
    billing_email: customer?.email || '', billing_phone: (customer?.phone || '').replace(/\D/g, '').slice(-10),
    shipping_is_billing: true,
    order_items: lines, payment_method: sale.payMode === 'credit' ? 'COD' : 'Prepaid',
    sub_total: Math.round(sale.total), length: 10, breadth: 10, height: 10, weight: 0.5,
  };
}

/* ==================================================================== GSP */
export async function gspGenerateIrn(einvoice: any): Promise<ActionResult & { irn?: string; ackNo?: string }> {
  if (!unlockedNow('gsp')) return noConn('E-Invoice (GSP)');
  const cfg = cfgOf('gsp');
  try {
    const r = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/einvoice/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: cfg.username, password: cfg.password, gstin: cfg.gstin, invoice: einvoice }) });
    const j = await r.json().catch(() => ({}));
    const irn = j.irn || j.Irn || j.data?.Irn;
    if (r.ok && irn) return { ok: true, message: 'IRN ban gaya ', irn, ackNo: j.ackNo || j.data?.AckNo };
    return { ok: false, message: j?.message || j?.error || `GSP HTTP ${r.status} — provider ka format alag ho to docs dekhiye` };
  } catch (e) { return { ok: false, message: err(e) }; }
}
