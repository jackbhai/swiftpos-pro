/**
 * Phase G — Integrations registry.
 *
 * USER RULE (sabse upar): har integration OPTIONAL hai aur GATED hai.
 * Jab tak user keys bhar kar "Test Connection" pass nahi karta, us
 * integration ka koi feature app me kahin NAHI dikhta — sirf Settings →
 * Integrations hub me uska connect card dikhta hai. Connect hote hi
 * features apni asal jagah (bill, reminders, reports…) par khul jate hain.
 *
 * Saari guidance (steps, madad wale note, unlock list) teen bhashao me hai:
 * हिंदी / Hinglish / English — src/lib/guideLang.ts dekho.
 * Secrets sirf is device par rehte hain; backup me by-default NAHI jate.
 */
import { useSettings, type IntegrationState } from '@/store/settings';
import { useCloud } from '@/store/cloud';
import { getAdapter, type CloudConfig, type ProviderId } from '@/lib/cloud/providers';
import { L, type LText } from '@/lib/guideLang';

export type { LText };
export { L };
export type IntegrationMode = 'full' | 'bridge' | 'webhook' | 'db';
export type Cfg = Record<string, string>;

export interface FieldDef {
  key: string; label: string; secret?: boolean; help?: LText; placeholder?: string;
  /** Khana khaali ho to ye asal value mani jayegi (placeholder sirf dikhawa hai, ye sach me bharti hai). */
  defaultValue?: string;
  options?: { value: string; label: string }[];
  validate?: (v: string) => string | null;
}
export interface ToggleDef { key: string; label: LText; hint?: LText; def: boolean }
export interface TestResult { ok: boolean; message: string; code?: 'AUTH' | 'NETWORK' | 'NOTFOUND' | 'CONFIG' | 'SERVER' | 'SETUP' | 'WRITE_BLOCKED' | 'SCHEMA'; extraCfg?: Cfg }

export interface IntegrationDef {
  id: string; name: string; brand: string; tagline: LText;
  category: 'Payments' | 'Messaging' | 'Alerts' | 'Database' | 'Data & AI' | 'Business';
  mode: IntegrationMode;
  costLabel: 'Free hai' | 'Free + Paid' | 'Paid hai';
  timeLabel: string;
  dashboardUrl?: string; dashboardLabel?: string;
  fields: FieldDef[];
  setupSteps: LText[];
  unlocks: LText[];
  toggles?: ToggleDef[];
  test: (cfg: Cfg) => Promise<TestResult>;
  apply?: (cfg: Cfg) => string;
  /** Test se pehle config ki safai/normalize (jaise ntfy ka server/topic). */
  normalize?: (cfg: Cfg) => Cfg;
}

const err = (e: any) => (e?.message || String(e)).slice(0, 200);
const need = (cfg: Cfg, ...keys: string[]) => keys.filter((k) => !String(cfg[k] || '').trim());
const urlV = (v: string) => (/^https?:\/\//.test(v.trim()) ? null : 'Ye web address (URL) nahi lag raha — https:// se shuru hona chahiye');
const lenV = (n: number, msg: string) => (v: string) => (v.trim().length >= n ? null : msg);

/* ------------------------------------------------------------ state helpers */
export const emptyIntegrationState = (): IntegrationState => ({ cfg: {}, connected: false, testedAt: 0, lastOk: false, lastCode: undefined, lastMsg: '', toggles: {} });
export function integrationState(integrations: Record<string, IntegrationState> | undefined, id: string): IntegrationState {
  return integrations?.[id] ?? emptyIntegrationState();
}
/** THE GATE — har jagah sirf yehi check hoga. */
export function isUnlockedFrom(integrations: Record<string, IntegrationState> | undefined, id: string): boolean {
  return !!integrations?.[id]?.connected;
}
export function useUnlocked(id: string): boolean {
  return useSettings((s) => !!s.integrations?.[id]?.connected);
}
export function useIntegration(id: string): IntegrationState {
  return useSettings((s) => s.integrations?.[id]) ?? emptyIntegrationState();
}
export function cfgOf(id: string): Cfg { return useSettings.getState().integrations?.[id]?.cfg ?? {}; }
export function unlockedNow(id: string): boolean { return isUnlockedFrom(useSettings.getState().integrations, id); }
export function saveIntegration(id: string, patch: Partial<IntegrationState>) {
  const s = useSettings.getState();
  const cur = integrationState(s.integrations, id);
  s.set({ integrations: { ...s.integrations, [id]: { ...cur, ...patch, cfg: patch.cfg ?? cur.cfg, toggles: patch.toggles ?? cur.toggles } } });
}
export function disconnectIntegration(id: string) {
  saveIntegration(id, { connected: false, lastMsg: 'Disconnect kar diya gaya', cfg: {}, testedAt: 0, lastOk: false, lastCode: undefined });
}
/** Ek test ka nateeja state me ek hi tareeke se likho — Connected sirf asal pass par. */
export function recordIntegrationTest(id: string, cfg: Cfg, r: TestResult) {
  saveIntegration(id, { cfg, connected: r.ok, testedAt: Date.now(), lastOk: r.ok, lastCode: r.ok ? undefined : (r.code || 'SERVER'), lastMsg: r.message });
}

/** Jin fields ka khaali rehna chal sakta hai — baaki sab REQUIRED hain. */
const OPTIONAL_FIELDS = new Set([
  'razorpay:vpa', 'payu:bridgeToken', 'phonepe:bridgeToken', 'paytm:bridgeToken',
  'db-neon:bridgeToken', 'db-planetscale:bridgeToken', 'custompay:token', 'custompay:statusUrl',
  'whatsapp:templateBill', 'email:from', 'webhook:secret', 'printnode:printerId', 'laaffic:senderId',
  'db-rest:token', 'db-pocketbase:token',
]);
export function isFieldRequired(def: IntegrationDef, f: FieldDef): boolean {
  return !OPTIONAL_FIELDS.has(`${def.id}:${f.key}`);
}
export function integrationDefaults(def: IntegrationDef): Cfg {
  const out: Cfg = {};
  for (const f of def.fields) {
    if (f.defaultValue !== undefined) out[f.key] = f.defaultValue;
    else if (f.options?.length) out[f.key] = f.options[0].value;
  }
  return out;
}
/** Har config ko test/save se pehle ek saaf roop do: kinare ke space hate,
 * defaults bhare, select ki pehli value pakki, phir def ka apna normalize. */
export function prepareIntegrationConfig(def: IntegrationDef, raw: Cfg): Cfg {
  const out: Cfg = { ...integrationDefaults(def) };
  for (const [k, v] of Object.entries(raw || {})) out[k] = typeof v === 'string' ? v.trim() : v;
  for (const f of def.fields) if (out[f.key] === undefined || out[f.key] === '') {
    if (f.defaultValue !== undefined) out[f.key] = f.defaultValue;
    else if (f.options?.length && out[f.key] === undefined) out[f.key] = f.options[0].value;
  }
  return def.normalize ? def.normalize(out) : out;
}
export interface IntegrationValidation { missing: string[]; errors: Record<string, string>; }
export function validateIntegrationConfig(def: IntegrationDef, cfg: Cfg): IntegrationValidation {
  const missing: string[] = [];
  const errors: Record<string, string> = {};
  for (const f of def.fields) {
    const v = String(cfg[f.key] || '').trim();
    if (!v && isFieldRequired(def, f)) missing.push(f.label);
    else if (v && f.validate) { const e = f.validate(v); if (e) errors[f.key] = e; }
  }
  return { missing, errors };
}

export function setIntegrationToggle(id: string, key: string, v: boolean) {
  const cur = integrationState(useSettings.getState().integrations, id);
  saveIntegration(id, { toggles: { ...cur.toggles, [key]: v } });
}
export function toggleOn(id: string, key: string, def = false): boolean {
  const st = useSettings.getState().integrations?.[id];
  if (!st?.connected) return false;
  return st.toggles?.[key] ?? def;
}
/** Backup ke liye: secret fields khali kardo (default suraksha). */
export function stripSecrets(defs: IntegrationDef[], integrations: Record<string, IntegrationState>): Record<string, IntegrationState> {
  const out: Record<string, IntegrationState> = {};
  for (const [id, st] of Object.entries(integrations || {})) {
    const def = defs.find((d) => d.id === id);
    const cfg: Cfg = { ...st.cfg };
    if (def) for (const f of def.fields) if (f.secret) cfg[f.key] = '';
    if (cfg._token) cfg._token = '';
    if (cfg.accessToken) cfg.accessToken = '';
    out[id] = { ...st, cfg, connected: false, testedAt: 0, lastOk: false, lastCode: undefined, lastMsg: '' };
  }
  return out;
}

/* ------------------------------------------------------------- test helpers */
const basic = (u: string, p: string) => 'Basic ' + btoa(`${u}:${p}`);
async function httpTest(url: string, init: RequestInit, okMsg: string): Promise<TestResult> {
  try {
    const r = await fetch(url, init);
    if (r.ok) return { ok: true, message: okMsg };
    if (r.status === 401 || r.status === 403) return { ok: false, message: `Server ne mana kiya (HTTP ${r.status})`, code: 'AUTH' };
    if (r.status === 404) return { ok: false, message: 'Server par ye address nahi mila (404)', code: 'NOTFOUND' };
    const t = await r.text().catch(() => '');
    return { ok: false, message: `Server ka jawab: HTTP ${r.status} ${t.slice(0, 120)}`, code: 'SERVER' };
  } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
}
const bridgeTest = async (cfg: Cfg): Promise<TestResult> => {
  if (need(cfg, 'bridgeUrl').length) return { ok: false, message: 'Pehle Bridge ka URL daliye', code: 'CONFIG' };
  try {
    const r = await fetch(`${cfg.bridgeUrl.replace(/\/$/, '')}/ping`, { headers: cfg.bridgeToken ? { Authorization: `Bearer ${cfg.bridgeToken}` } : {} });
    if (r.ok) return { ok: true, message: 'Bridge mil gaya — ab ye service isi bridge se chalegi' };
    return { ok: false, message: `Bridge ne jawab diya HTTP ${r.status} — bridge chalu hai na? docs/INTEGRATIONS.md ke steps check kijiye`, code: 'SERVER' };
  } catch (e) { return { ok: false, message: `Bridge tak pahuncha nahi: ${err(e)}`, code: 'NETWORK' }; }
};
const bridgeFields: FieldDef[] = [
  { key: 'bridgeUrl', label: 'Bridge URL', placeholder: 'https://mera-server.com/swiftpos-bridge', help: L('वह छोटा server जो sign/hash बनाता है — docs में तैयार code है', 'Wo chhota server jo sign/hash banata hai — docs me ready code hai', 'The small server that creates the sign/hash — ready code is in the docs'), validate: urlV },
  { key: 'bridgeToken', label: 'Bridge Token', secret: true, help: L('Bridge बनाते समय जो token रखा था', 'Bridge banate samay jo token rakha tha', 'The token you set when creating the bridge') },
];


/* --------------------------------------------------------------- ntfy core */
/** Topic ke roop ki pakki jaanch — ntfy ke niyam: sirf A-Z, a-z, 0-9, _ aur -; zyada se zyada 64. */
const NTFY_RESERVED = new Set(['json', 'sse', 'ws', 'v1', 'static', 'file', 'auth', 'account', 'publish', 'docs']);
export function validateNtfyTopic(v: string): string | null {
  const t = String(v || '').trim();
  if (!t) return 'Topic khaali hai — pehle topic daliye';
  if (t.length > 64) return 'Topic 64 aksharon se lamba hai — chhota rakho';
  if (!/^[A-Za-z0-9_-]+$/.test(t)) return 'Topic me sirf angrezi akshar, number, _ aur - chalega — space, dot ya pura link nahi';
  if (NTFY_RESERVED.has(t.toLowerCase())) return 'Ye shabd ntfy ka apna rakha hua hai — topic ka naam badal do';
  return null;
}
function ntfyTopicFromInput(raw: string): string {
  let v = String(raw || '').trim();
  if (/^https?:\/\//i.test(v)) {
    try { const parts = new URL(v).pathname.split('/').filter(Boolean); if (parts.length) v = parts[parts.length - 1]; } catch { /* neeche safai hogi */ }
  } else if (v.includes('/')) {
    const parts = v.split('/').filter(Boolean); if (parts.length) v = parts[parts.length - 1];
  }
  v = v.split(/[?#]/)[0].trim();
  try { v = decodeURIComponent(v); } catch { /* jaisa hai waisa */ }
  return v.trim();
}
function ntfyServerRoot(raw: string): string {
  let v = String(raw || '').trim();
  if (!v) return 'https://ntfy.sh';
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try { const u = new URL(v); return `${u.protocol}//${u.host}`; } catch { return v.replace(/\/+$/, ''); }
}
/** Owner aksar server khane me placeholder ko asal value samajh leta tha, ya
 * topic me pura https://ntfy.sh/topic paste kar deta tha — dono yahan theek hote hain. */
export function normalizeNtfyConfig(cfg: Cfg): Cfg {
  const out: Cfg = { ...cfg };
  let topic = ntfyTopicFromInput(String(cfg.topic || ''));
  const rawServer = String(cfg.server || '').trim();
  if (!topic && /^https?:\/\//i.test(rawServer)) {
    try { const parts = new URL(rawServer).pathname.split('/').filter(Boolean); if (parts.length === 1) topic = ntfyTopicFromInput(parts[0]); } catch { /* ignore */ }
  }
  out.server = ntfyServerRoot(rawServer);
  out.topic = topic;
  return out;
}
export function buildNtfyPublishUrl(cfg: Cfg, title: string): string {
  const n = normalizeNtfyConfig(cfg);
  const q = new URLSearchParams({ title, tags: 'white_check_mark' });
  return `${n.server}/${encodeURIComponent(n.topic)}?${q.toString()}`;
}
export function ntfyErrorResult(status: number, serverText = ''): TestResult {
  let detail = '';
  try { const j = JSON.parse(serverText); detail = String(j?.error || ''); } catch { /* shabdon me neeche samjhaya hai */ }
  if (status === 401 || status === 403) return { ok: false, code: 'AUTH', message: 'Server ya topic ke liye ijazat/login chahiye. Public ntfy.sh par topic aam taur par khula hota hai — server ka address aur topic dobara milao; apna server hai to uski access setting check karo.' };
  if (status === 404) return { ok: false, code: 'NOTFOUND', message: 'Is address par ntfy server/topic nahi mila. Server wale khane me sirf root address rakho, jaise https://ntfy.sh — uske aage topic alag khane me dalo.' };
  if (status === 400) return { ok: false, code: 'CONFIG', message: 'ntfy ne topic ya message ka format mana kar diya. Topic me sirf angrezi akshar, number, _ aur - rakho.' };
  if (status === 429) return { ok: false, code: 'SERVER', message: 'ntfy ne bahut zyada koshishon ki wajah se kuch der ke liye rok diya hai. Thodi der baad phir Test dabao.' };
  if (status >= 500) return { ok: false, code: 'SERVER', message: 'ntfy server ke andar gadbad hai. Thodi der baad phir try karo; apna server hai to use chalu hai ya nahi dekho.' };
  return { ok: false, code: 'SERVER', message: `ntfy server ne mana kar diya (HTTP ${status})${detail ? '' : ''}. Server aur topic dobara check karo.` };
}
/** Asal publish — test aur roz ke alert dono yahi ek rasta istemal karte hain.
 * Safalta tabhi jab ntfy khud JSON me message ki ID aur wahi topic wapas kare. */
export async function publishNtfy(cfg: Cfg, message: string, title = 'SwiftPOS'): Promise<TestResult & { id?: string }> {
  const n = normalizeNtfyConfig(cfg);
  if (!n.topic) return { ok: false, message: 'Pehle topic daliye', code: 'CONFIG' };
  const topicError = validateNtfyTopic(n.topic);
  if (topicError) return { ok: false, message: topicError, code: 'CONFIG' };
  try {
    const r = await fetch(buildNtfyPublishUrl(n, title), { method: 'POST', body: message });
    const text = await r.text().catch(() => '');
    if (!r.ok) return ntfyErrorResult(r.status, text);
    let j: any = null; try { j = JSON.parse(text); } catch { /* pushti nahi mili */ }
    if (j?.event === 'message' && j?.id && j?.topic === n.topic) {
      return { ok: true, id: String(j.id), message: `ntfy ko test alert mil gaya (message ID ${String(j.id).slice(0, 12)}…). Phone ke ntfy app me bilkul yahi topic kholkar dekho.` };
    }
    return { ok: false, code: 'SERVER', message: 'Server ne jawab to diya, par ye ntfy message ki pushti nahi mili — server wale khane me sahi ntfy server ka root address hai na, dobara check karo.' };
  } catch {
    return { ok: false, code: 'NETWORK', message: 'Internet ya ntfy server tak pahuncha hi nahi. Net chalu hai na, aur server ka address sahi hai na — phir Test dabao.' };
  }
}

/* ================================================================ PAYMENTS */
const razorpay: IntegrationDef = {
  id: 'razorpay', name: 'Razorpay', brand: 'razorpay', category: 'Payments', mode: 'full',
  tagline: L('बिल का payment link customer को भेजो — पैसा सीधे खाते में', 'Bill ka payment link customer ko bhejo — paisa seedha khate me', 'Send a payment link for the bill — money lands straight in your account'),
  costLabel: 'Free + Paid', timeLabel: '~2 minute', dashboardUrl: 'https://dashboard.razorpay.com/app/keys', dashboardLabel: 'Razorpay Dashboard',
  fields: [
    { key: 'keyId', label: 'Key ID', placeholder: 'rzp_test_… / rzp_live_…', help: L('Dashboard → Settings → API Keys में मिलेगी', 'Dashboard → Settings → API Keys me milegi', 'Find it in Dashboard → Settings → API Keys'), validate: (v) => (/^rzp_(test|live)_/.test(v.trim()) ? null : "Ye Key ID nahi lag rahi — Razorpay ki Key ID 'rzp_' se shuru hoti hai") },
    { key: 'keySecret', label: 'Key Secret', secret: true, help: L('उसी page पर Generate करने से मिलती है', 'Usi page par Generate karne se milti hai', 'Generated on the same page'), validate: lenV(10, 'Key Secret bahut chhoti lag rahi hai — poori copy kijiye') },
    { key: 'vpa', label: 'UPI ID / VPA (optional)', placeholder: 'dukaan@okhdfc', help: L('दोगे तो bill पर dynamic UPI QR भी इसी से बनेगा', 'Doge to bill par dynamic UPI QR bhi isi se banega', 'If given, the bill’s dynamic UPI QR uses this too') },
  ],
  setupSteps: [
    L('नीचे वाला button दबाकर Razorpay Dashboard खोलो। Account नहीं है तो पहले free signup कर लो।', 'Neeche wala button dabakar Razorpay Dashboard kholo. Account nahi hai to pehle free signup kar lo.', 'Open the Razorpay Dashboard from the button below. If you have no account, sign up free first.'),
    L('Left menu में "Settings" → "API Keys" दबाओ, फिर "Generate Live Key" दबाओ।', 'Left menu me "Settings" → "API Keys" dabao, phir "Generate Live Key" dabao.', 'In the left menu open "Settings" → "API Keys", then click "Generate Live Key".'),
    L('Screen पर Key ID (rzp_…) और Key Secret दिखेंगे — दोनों यहाँ paste कर दो।', 'Screen par Key ID (rzp_…) aur Key Secret dikhenge — dono yahan paste kar do.', 'The Key ID (rzp_…) and Key Secret appear on screen — paste both here.'),
  ],
  unlocks: [
    L('हर bill पर "Payment Link भेजो" button', 'Har bill par "Payment Link bhejo" button', 'A "Send Payment Link" button on every bill'),
    L('Payment आते ही bill खुद Paid mark होगा', 'Payment aate hi bill khud Paid mark hoga', 'The bill marks itself Paid when payment arrives'),
    L('Bill पर dynamic UPI QR', 'Bill par dynamic UPI QR', 'Dynamic UPI QR on bills'),
  ],
  test: async (cfg) => {
    if (need(cfg, 'keyId', 'keySecret').length) return { ok: false, message: 'Key ID aur Key Secret dono daliye', code: 'CONFIG' };
    return httpTest('https://api.razorpay.com/v1/payment_links?count=1', { headers: { Authorization: basic(cfg.keyId, cfg.keySecret) } }, 'Razorpay jud gaya — ab bill par payment link banega');
  },
};

const stripe: IntegrationDef = {
  id: 'stripe', name: 'Stripe', brand: 'stripe', category: 'Payments', mode: 'full',
  tagline: L('विदेशी customers के लिए card payment link', 'Bahar ke customers ke liye card payment link', 'Card payment links for international customers'),
  costLabel: 'Free + Paid', timeLabel: '~2 minute', dashboardUrl: 'https://dashboard.stripe.com/apikeys', dashboardLabel: 'Stripe Dashboard',
  fields: [
    { key: 'secretKey', label: 'Secret Key', secret: true, placeholder: 'sk_test_… / sk_live_…', help: L('Dashboard → Developers → API keys', 'Dashboard → Developers → API keys', 'Dashboard → Developers → API keys'), validate: (v) => (/^sk_(test|live)_/.test(v.trim()) ? null : "Ye Stripe key nahi lag rahi — 'sk_' se shuru hoti hai") },
  ],
  setupSteps: [
    L('नीचे वाले button से Stripe Dashboard खोलो।', 'Neeche wale button se Stripe Dashboard kholo.', 'Open the Stripe Dashboard from the button below.'),
    L('"Developers" → "API keys" में जाओ।', '"Developers" → "API keys" me jao.', 'Go to "Developers" → "API keys".'),
    L('"Secret key" के आगे "Reveal" दबाकर पूरी key यहाँ paste कर दो।', '"Secret key" ke aage "Reveal" dabakar poori key yahan paste kar do.', 'Click "Reveal" next to "Secret key" and paste the full key here.'),
  ],
  unlocks: [L('Bill पर Stripe payment link', 'Bill par Stripe payment link', 'Stripe payment link on bills'), L('Payment पर bill Paid mark', 'Payment par bill Paid mark', 'Bill marked Paid on payment')],
  test: async (cfg) => {
    if (need(cfg, 'secretKey').length) return { ok: false, message: 'Secret key daliye', code: 'CONFIG' };
    return httpTest('https://api.stripe.com/v1/payment_links?limit=1', { headers: { Authorization: `Bearer ${cfg.secretKey}` } }, 'Stripe jud gaya ');
  },
};

const cashfree: IntegrationDef = {
  id: 'cashfree', name: 'Cashfree', brand: 'cashfree', category: 'Payments', mode: 'full',
  tagline: L('Payment link + UPI — भारत का लोकप्रिय gateway', 'Payment link + UPI — Bharat ka popular gateway', 'Payment links + UPI — a popular Indian gateway'),
  costLabel: 'Free + Paid', timeLabel: '~3 minute', dashboardUrl: 'https://merchant.cashfree.com/merchants/pg-dashboard/apikeys', dashboardLabel: 'Cashfree Dashboard',
  fields: [
    { key: 'appId', label: 'App ID (Client ID)', help: L('Dashboard → Payment Gateway → API Keys', 'Dashboard → Payment Gateway → API Keys', 'Dashboard → Payment Gateway → API Keys'), validate: lenV(8, 'App ID chhota lag raha hai — poora copy kijiye') },
    { key: 'secretKey', label: 'Secret Key', secret: true, validate: lenV(10, 'Secret key poori copy kijiye') , help: L('गुप्त key — किसी के साथ share मत करना', 'Gupt key — kisi ke saath share mat karna', 'A secret key — never share it with anyone')},
    { key: 'env', label: 'Mode', options: [{ value: 'sandbox', label: 'Test (Sandbox)' }, { value: 'production', label: 'Live (Production)' }], help: L('पहले Test पर try करो, फिर Live', 'Pehle Test par try karo, phir Live', 'Try Test first, then switch to Live') },
  ],
  setupSteps: [
    L('Cashfree merchant dashboard खोलो (account न हो तो free signup)।', 'Cashfree merchant dashboard kholo (account na ho to free signup).', 'Open the Cashfree merchant dashboard (sign up free if needed).'),
    L('"Payment Gateway" → "API Keys" में जाओ।', '"Payment Gateway" → "API Keys" me jao.', 'Go to "Payment Gateway" → "API Keys".'),
    L('App ID और Secret Key यहाँ paste कर दो। Mode "Test" रखो जब तक try कर रहे हो।', 'App ID aur Secret Key yahan paste kar do. Mode "Test" rakho jab tak try kar rahe ho.', 'Paste the App ID and Secret Key here. Keep Mode on "Test" while trying.'),
  ],
  unlocks: [L('Bill पर Cashfree payment link', 'Bill par Cashfree payment link', 'Cashfree payment link on bills'), L('Payment check — पैसा आते ही bill Paid', 'Payment check — paisa aate hi bill Paid', 'Payment check — bill marked Paid on arrival')],
  test: async (cfg) => {
    if (need(cfg, 'appId', 'secretKey').length) return { ok: false, message: 'App ID aur Secret Key dono daliye', code: 'CONFIG' };
    const host = cfg.env === 'production' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com';
    return httpTest(`${host}/pg/links?limit=1`, { headers: { 'x-client-id': cfg.appId, 'x-client-secret': cfg.secretKey, 'x-api-version': '2023-08-01' } }, 'Cashfree jud gaya ');
  },
};

const paypal: IntegrationDef = {
  id: 'paypal', name: 'PayPal', brand: 'paypal', category: 'Payments', mode: 'full',
  tagline: L('दुनिया भर के customers से PayPal payment', 'Duniya bhar ke customers se PayPal payment', 'PayPal payments from customers worldwide'),
  costLabel: 'Free + Paid', timeLabel: '~3 minute', dashboardUrl: 'https://developer.paypal.com/dashboard/applications', dashboardLabel: 'PayPal Developer',
  fields: [
    { key: 'clientId', label: 'Client ID', validate: lenV(10, 'Client ID poora copy kijiye') , help: L('ऊपर के steps में बताया है कि Client ID कहाँ मिलेगा', 'Upar ke steps me bataya hai ki Client ID kahan milega', 'The steps above show where to find the Client ID')},
    { key: 'secret', label: 'Client Secret', secret: true, validate: lenV(10, 'Secret poora copy kijiye') , help: L('गुप्त secret — किसी के साथ share मत करना', 'Gupt secret — kisi ke saath share mat karna', 'A secret — never share it with anyone')},
    { key: 'env', label: 'Mode', options: [{ value: 'sandbox', label: 'Test (Sandbox)' }, { value: 'live', label: 'Live' }], help: L('पहले Test/Sandbox से जाँचो, फिर Live', 'Pehle Test/Sandbox se jaancho, phir Live', 'Test with Sandbox first, then switch to Live') },
    { key: 'currency', label: 'Currency', placeholder: 'USD', help: L('PayPal भारत के अंदर INR नहीं लेता — USD/EUR रखो', 'PayPal Bharat ke andar INR nahi leta — USD/EUR rakho', 'PayPal does not take domestic INR — use USD/EUR') },
  ],
  setupSteps: [
    L('PayPal Developer dashboard खोलो, "Apps & Credentials" में जाओ।', 'PayPal Developer dashboard kholo, "Apps & Credentials" me jao.', 'Open the PayPal Developer dashboard, go to "Apps & Credentials".'),
    L('"Create App" दबाकर app बनाओ — Client ID और Secret मिलेंगे।', '"Create App" dabakar app banao — Client ID aur Secret milenge.', 'Click "Create App" — you will get a Client ID and Secret.'),
    L('दोनों यहाँ paste कर दो। Currency USD रखो।', 'Dono yahan paste kar do. Currency USD rakho.', 'Paste both here. Keep the currency as USD.'),
  ],
  unlocks: [L('Bill पर PayPal payment link', 'Bill par PayPal payment link', 'PayPal payment link on bills'), L('Payment पर bill Paid mark', 'Payment par bill Paid mark', 'Bill marked Paid on payment')],
  test: async (cfg) => {
    if (need(cfg, 'clientId', 'secret').length) return { ok: false, message: 'Client ID aur Secret dono daliye', code: 'CONFIG' };
    const host = cfg.env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
    return httpTest(`${host}/v1/oauth2/token`, { method: 'POST', headers: { Authorization: basic(cfg.clientId, cfg.secret), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' }, 'PayPal jud gaya ');
  },
};

const bridgeGateway = (id: string, name: string, brand: string, tagline: LText, extra: FieldDef[], steps: LText[]): IntegrationDef => ({
  id, name, brand, category: 'Payments', mode: 'bridge', tagline, costLabel: 'Free + Paid', timeLabel: '~10 minute (bridge ke saath)',
  fields: [...extra, ...bridgeFields], setupSteps: steps,
  unlocks: [L('Bill पर payment link (bridge से)', 'Bill par payment link (bridge se)', 'Payment link on bills (via bridge)'), L('Payment check — bill Paid mark', 'Payment check — bill Paid mark', 'Payment check — bill marked Paid')],
  test: bridgeTest,
});
const payu = bridgeGateway('payu', 'PayU', 'payu',
  L('PayU payment link — सुरक्षा के लिए छोटा bridge server चाहिए', 'PayU payment link — suraksha ke liye chhota bridge server chahiye', 'PayU payment links — a small bridge server is needed for safety'),
  [
    { key: 'merchantKey', label: 'Merchant Key', help: L('PayU dashboard से — यह सिर्फ़ bridge को जाएगी', 'PayU dashboard se — ye sirf bridge ko jayegi', 'From the PayU dashboard — this goes only to your bridge') },
    { key: 'salt', label: 'Salt', secret: true , help: L('Salt सिर्फ़ bridge server पर रहता है', 'Salt sirf bridge server par rehta hai', 'The salt stays only on the bridge server')},
  ],
  [
    L('PayU हर payment से पहले एक "hash" (सुरक्षा code) माँगता है जो browser में सुरक्षित नहीं बन सकता — इसलिए एक छोटा bridge server लगेगा।', 'PayU har payment se pehle ek "hash" (suraksha code) maangta hai jo browser me surakshit nahi ban sakta — isliye ek chhota bridge server lagega.', 'PayU needs a "hash" (security code) before every payment, which cannot be made safely in a browser — so a small bridge server is required.'),
    L('docs/INTEGRATIONS.md में bridge का तैयार code है — उसे अपने server पर चला दो।', 'docs/INTEGRATIONS.md me bridge ka ready code hai — use apne server par chala do.', 'Ready bridge code is in docs/INTEGRATIONS.md — run it on your server.'),
    L('Bridge का URL और PayU की Key/Salt यहाँ भरकर Test दबाओ।', 'Bridge ka URL aur PayU ki Key/Salt yahan bharkar Test dabao.', 'Fill the Bridge URL and PayU Key/Salt here, then press Test.'),
  ]);
const phonepe = bridgeGateway('phonepe', 'PhonePe PG', 'phonepe',
  L('PhonePe payment — signing के लिए bridge server चाहिए', 'PhonePe payment — signing ke liye bridge server chahiye', 'PhonePe payments — a bridge server is needed for signing'),
  [
    { key: 'merchantId', label: 'Merchant ID' , help: L('ऊपर के steps में बताया है कि Merchant ID कहाँ मिलेगा', 'Upar ke steps me bataya hai ki Merchant ID kahan milega', 'The steps above show where to find the Merchant ID')},
    { key: 'saltKey', label: 'Salt Key', secret: true , help: L('Salt key सिर्फ़ bridge server पर रहती है', 'Salt key sirf bridge server par rehti hai', 'The salt key stays only on the bridge server')},
    { key: 'saltIndex', label: 'Salt Index', defaultValue: '1', placeholder: '1' , help: L('आमतौर पर 1 होता है', 'Aam taur par 1 hota hai', 'Usually 1')},
  ],
  [
    L('PhonePe हर request को salt key से sign करवाता है — वह key browser में रखना सुरक्षित नहीं, इसलिए bridge लगेगा।', 'PhonePe har request ko salt key se sign karwata hai — wo key browser me rakhna surakshit nahi, isliye bridge lagega.', 'PhonePe signs every request with a salt key — keeping that key in a browser is unsafe, so a bridge is required.'),
    L('docs/INTEGRATIONS.md में bridge का तैयार code और steps हैं।', 'docs/INTEGRATIONS.md me bridge ka ready code aur steps hain.', 'Ready bridge code and steps are in docs/INTEGRATIONS.md.'),
    L('Bridge URL और Merchant ID/Salt यहाँ भरकर Test दबाओ।', 'Bridge URL aur Merchant ID/Salt yahan bharkar Test dabao.', 'Fill the Bridge URL and Merchant ID/Salt here, then press Test.'),
  ]);
const paytm = bridgeGateway('paytm', 'Paytm PG', 'paytm',
  L('Paytm payment — checksum के लिए bridge server चाहिए', 'Paytm payment — checksum ke liye bridge server chahiye', 'Paytm payments — a bridge server is needed for the checksum'),
  [
    { key: 'mid', label: 'Merchant ID (MID)' , help: L('ऊपर के steps में बताया है कि MID कहाँ मिलेगा', 'Upar ke steps me bataya hai ki MID kahan milega', 'The steps above show where to find the MID')},
    { key: 'merchantKey', label: 'Merchant Key', secret: true , help: L('Merchant key सिर्फ़ तुम्हारे bridge server पर रहती है — app सिर्फ़ bridge से बात करती है', 'Merchant key sirf tumhare bridge server par rehti hai — app sirf bridge se baat karti hai', 'The merchant key stays only on your bridge server — the app talks only to the bridge')},
  ],
  [
    L('Paytm का checksum (सुरक्षा code) server पर ही बनता है — bridge लगेगा।', 'Paytm ka checksum (suraksha code) server par hi banta hai — bridge lagega.', 'Paytm’s checksum (security code) can only be made on a server — a bridge is required.'),
    L('docs/INTEGRATIONS.md में bridge का तैयार code और steps हैं।', 'docs/INTEGRATIONS.md me bridge ka ready code aur steps hain.', 'Ready bridge code and steps are in docs/INTEGRATIONS.md.'),
    L('Bridge URL और MID/Key यहाँ भरकर Test दबाओ।', 'Bridge URL aur MID/Key yahan bharkar Test dabao.', 'Fill the Bridge URL and MID/Key here, then press Test.'),
  ]);

const custompay: IntegrationDef = {
  id: 'custompay', name: 'Apna Payment Provider', brand: 'custompay', category: 'Payments', mode: 'full',
  tagline: L('कोई भी provider जो REST से payment link बनाता हो', 'Koi bhi provider jo REST se payment link banata ho', 'Any provider that creates payment links over REST'),
  costLabel: 'Free hai', timeLabel: '~5 minute',
  fields: [
    { key: 'endpoint', label: 'Link banane ka URL (POST)', placeholder: 'https://provider.com/api/payment-links', help: L('App यहाँ {amount, currency, reference, customer} भेजेगा; जवाब में {link} या {url} चाहिए', 'App yahan {amount, currency, reference, customer} bhejega; jawab me {link} ya {url} chahiye', 'The app POSTs {amount, currency, reference, customer} here; the reply must contain {link} or {url}'), validate: urlV },
    { key: 'token', label: 'API Token (optional)', secret: true , help: L('गुप्त token — किसी के साथ share मत करना', 'Gupt token — kisi ke saath share mat karna', 'A secret token — never share it with anyone')},
    { key: 'statusUrl', label: 'Status URL (GET, optional)', placeholder: 'https://provider.com/api/payment-links/{id}', help: L('{id} की जगह link की id जाएगी', '{id} ki jagah link ki id jayegi', '{id} is replaced with the link id') },
  ],
  setupSteps: [
    L('अपने provider के API docs में "payment link बनाने" वाला POST address देखो।', 'Apne provider ke API docs me "payment link banane" wala POST address dekho.', 'In your provider’s API docs, find the POST address that creates a payment link.'),
    L('वह URL यहाँ paste करो; token है तो वह भी डाल दो।', 'Wo URL yahan paste karo; token hai to wo bhi dal do.', 'Paste that URL here; add the token too if there is one.'),
    L('Test दबाओ — app छोटा test भेजकर देखेगी कि server जवाब देता है या नहीं।', 'Test dabao — app chhota test bhejkar dekhegi ki server jawab deta hai ya nahi.', 'Press Test — the app sends a small test to see if the server replies.'),
  ],
  unlocks: [L('Bill पर custom payment link', 'Bill par custom payment link', 'Custom payment link on bills')],
  test: async (cfg) => {
    if (need(cfg, 'endpoint').length) return { ok: false, message: 'Pehle URL daliye', code: 'CONFIG' };
    try {
      const r = await fetch(cfg.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}) }, body: JSON.stringify({ amount: 1, currency: 'INR', description: 'SwiftPOS connection test', reference: 'swiftpos-test', customer: { name: 'SwiftPOS Test', phone: '' } }) });
      const j = await r.json().catch(() => ({}));
      const link = j?.link || j?.url || j?.short_url || j?.payment_url;
      if (r.ok && link) return { ok: true, message: 'Provider ne asal test payment link banakar diya — connection pakka hai' };
      if (r.status === 401 || r.status === 403) return { ok: false, message: 'Provider ne token/key mana kar diya. Token dobara copy karke daliye.', code: 'AUTH' };
      if (r.status === 404) return { ok: false, message: 'Is URL par payment-link banane wala rasta nahi mila. Provider ke docs wala sahi POST address daliye.', code: 'NOTFOUND' };
      if (r.ok) return { ok: false, message: 'Server ne jawab to diya, par jawab me payment link (link/url) nahi mila — isliye Connected nahi mana gaya. Provider ka API format docs se milao.', code: 'SERVER' };
      return { ok: false, message: `Provider server ne mana kar diya (HTTP ${r.status}) — URL aur token check kijiye`, code: 'SERVER' };
    } catch { return { ok: false, message: 'Provider ke server tak pahuncha hi nahi. Internet aur URL check karke phir try kijiye.', code: 'NETWORK' }; }
  },
};

/* =============================================================== MESSAGING */
const whatsapp: IntegrationDef = {
  id: 'whatsapp', name: 'WhatsApp (Auto)', brand: 'whatsapp', category: 'Messaging', mode: 'full',
  tagline: L('Bill, उधार reminder, order status — बिना दबाए खुद जाए (Meta Cloud API)', 'Bill, udhaar reminder, order status — bina dabaye khud jaye (Meta Cloud API)', 'Bills, due reminders, order status — sent automatically (Meta Cloud API)'),
  costLabel: 'Free + Paid', timeLabel: '~10 minute', dashboardUrl: 'https://developers.facebook.com/apps', dashboardLabel: 'Meta Developers',
  fields: [
    { key: 'phoneNumberId', label: 'Phone Number ID', help: L('Meta app → WhatsApp → API Setup में मिलेगा (यह number नहीं, ID है)', 'Meta app → WhatsApp → API Setup me milega (ye number nahi, ID hai)', 'Meta app → WhatsApp → API Setup (this is an ID, not the number)'), validate: (v) => (/^\d{5,}$/.test(v.trim()) ? null : 'Phone Number ID sirf number (digits) hoti hai — WhatsApp number mat dalna') },
    { key: 'token', label: 'Access Token', secret: true, help: L('उसी page पर मिलेगा; permanent token के लिए System User बनाओ (tutorial)', 'Usi page par milega; permanent token ke liye System User banao (tutorial)', 'On the same page; create a System User for a permanent token'), validate: lenV(20, 'Token bahut chhota lag raha hai — poora copy kijiye') },
    { key: 'templateBill', label: 'Bill Template का नाम (optional)', help: L('24 घंटे से पुराने customer को पहला message template से ही जाता है — Meta में approved template का नाम', '24 ghante se purane customer ko pehla message template se hi jata hai — Meta me approved template ka naam', 'The first message to a customer after 24 hours must use a template — name of your approved Meta template') },
  ],
  setupSteps: [
    L('Meta Developers में app बनाओ → "WhatsApp" product जोड़ो → "API Setup" खोलो।', 'Meta Developers me app banao → "WhatsApp" product jodo → "API Setup" kholo.', 'Create an app in Meta Developers → add the "WhatsApp" product → open "API Setup".'),
    L('वहाँ Phone Number ID और Access Token दिखेंगे — दोनों यहाँ paste कर दो।', 'Wahan Phone Number ID aur Access Token dikhenge — dono yahan paste kar do.', 'You will see the Phone Number ID and Access Token there — paste both here.'),
    L('ध्यान दो: 24 घंटे से पुराने chat पर पहला message सिर्फ़ approved template से जाता है — template बनाकर उसका नाम ऊपर वाले खाने में डाल दो।', 'Dhyan do: 24 ghante se purane chat par pehla message sirf approved template se jata hai — template banakar uska naam upar wale khane me dal do.', 'Note: the first message after 24 hours can only be an approved template — create one and put its name in the field above.'),
  ],
  unlocks: [
    L('Bill बनते ही customer को auto-WhatsApp (toggle से)', 'Bill bante hi customer ko auto-WhatsApp (toggle se)', 'Auto-WhatsApp to the customer when a bill is made (toggle)'),
    L('Reminders page से एक दबाने पर सबको auto reminder', 'Reminders page se ek dabane par sabko auto reminder', 'One-tap auto reminders from the Reminders page'),
    L('Order status (तैयार/डिलीवर) auto message', 'Order status (taiyaar/delivered) auto message', 'Auto order-status messages (ready/delivered)'),
  ],
  toggles: [
    { key: 'autoBill', label: L('Bill पर auto-WhatsApp', 'Bill par auto-WhatsApp', 'Auto-WhatsApp on bills'), def: false },
    { key: 'autoStatus', label: L('Order status auto भेजो', 'Order status auto bhejo', 'Auto-send order status'), def: true },
  ],
  test: async (cfg) => {
    if (need(cfg, 'phoneNumberId', 'token').length) return { ok: false, message: 'Phone Number ID aur Token dono daliye', code: 'CONFIG' };
    return httpTest(`https://graph.facebook.com/v21.0/${cfg.phoneNumberId}`, { headers: { Authorization: `Bearer ${cfg.token}` } }, 'WhatsApp jud gaya — ab message khud jayenge');
  },
};


/* ------------------------------------------------------------- Laaffic core */
/** Laaffic (laaffic.com) ke OFFICIAL API docs ke hisaab se:
 * POST https://api.laaffic.com/v3/sendSms — HTTP Basic Auth (username = API Key,
 * password = API Secret), body me appId/numbers/content[/senderId].
 * Jawab: { status: "0" = safal, reason, success, fail, array: [{ msgId, number }] }.
 * Status codes docs se: -1 auth, -2 IP band, -3 content me sensitive shabd,
 * -6 template se match nahi, -9 number galat, -10 balance khatm, -13 account lock,
 * -16 timestamp, -19 pehle pricing pakka karo. */
export const LAAFFIC_STATUS: Record<string, { code: 'AUTH' | 'CONFIG' | 'SERVER'; message: string }> = {
  '-1': { code: 'AUTH', message: 'Laaffic ne API Key/Secret ya App ID mana kar di. Panel se teeno dobara copy karke daliye.' },
  '-2': { code: 'AUTH', message: 'Laaffic ne is internet (IP) ko roka hai. Panel me IP whitelist band karo ya is net ko allow karo.' },
  '-3': { code: 'CONFIG', message: 'SMS ke shabdon me Laaffic ko kuch aapattijanak laga — sandesh badal kar dekho.' },
  '-4': { code: 'CONFIG', message: 'SMS khaali tha.' },
  '-5': { code: 'CONFIG', message: 'SMS bahut lamba hai (1024 akshar se zyada).' },
  '-6': { code: 'CONFIG', message: 'Ye SMS Laaffic par bane template se match nahi hua. Pehle panel me template banao/approve karao.' },
  '-7': { code: 'CONFIG', message: 'Ek baar me number ki seema paar ho gayi.' },
  '-8': { code: 'CONFIG', message: 'Number khaali tha.' },
  '-9': { code: 'CONFIG', message: 'Number sahi nahi hai. Country code ke saath poora number dalo, jaise 919876543210.' },
  '-10': { code: 'SERVER', message: 'Laaffic account me balance khatm hai. Pehle recharge karo, phir SMS jayega.' },
  '-13': { code: 'AUTH', message: 'Laaffic account band/lock hai. Laaffic support se khulwao.' },
  '-16': { code: 'SERVER', message: 'Samay wali jaanch fail hui (timestamp). Phone/computer ki ghadi sahi karo aur phir try karo.' },
  '-18': { code: 'SERVER', message: 'Laaffic ki line me gadbad hai. Thodi der baad phir try karo.' },
  '-19': { code: 'SERVER', message: 'Is number/desh ke liye pehle Laaffic ki team se SMS ka daam pakka karna hoga.' },
};
export function buildLaafficRequest(cfg: Cfg, numbers: string, content: string) {
  const body: Record<string, string> = { appId: cfg.appId, numbers, content };
  if (cfg.senderId) body.senderId = cfg.senderId;
  let auth = '';
  try { auth = btoa(`${cfg.apiKey}:${cfg.apiSecret}`); } catch { auth = ''; }
  return {
    url: 'https://api.laaffic.com/v3/sendSms',
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
      body: JSON.stringify(body),
    } as RequestInit,
  };
}
/** Asal SMS bhejna — test aur roz ka kaam dono yahi rasta lete hain. */
export async function sendLaafficSms(cfg: Cfg, numbers: string, content: string): Promise<TestResult & { msgId?: string }> {
  if (!cfg.appId || !cfg.apiKey || !cfg.apiSecret) return { ok: false, message: 'App ID, API Key aur API Secret teeno daliye', code: 'CONFIG' };
  try {
    const { url, init } = buildLaafficRequest(cfg, numbers, content);
    const r = await fetch(url, init);
    const j = await r.json().catch(() => null);
    if (r.status === 401 || r.status === 403) return { ok: false, message: 'Laaffic ne API Key/Secret mana kar di. Panel se dobara copy karke daliye.', code: 'AUTH' };
    if (!j || typeof j !== 'object') return { ok: false, message: `Laaffic se saaf jawab nahi mila (HTTP ${r.status}) — isliye bheja hua nahi mana gaya.`, code: 'SERVER' };
    const status = String(j.status);
    if (status === '0') {
      const msgId = j?.array?.[0]?.msgId;
      if (msgId) return { ok: true, msgId: String(msgId), message: `Laaffic ne SMS bhejna qubool kiya (msgId ${String(msgId).slice(0, 16)}…). Number par SMS aaya ho to connection pakka hai.` };
      return { ok: true, message: 'Laaffic ne SMS bhejna qubool kiya. Number par SMS aaya ho to connection pakka hai.' };
    }
    const mapped = LAAFFIC_STATUS[status];
    if (mapped) return { ok: false, message: mapped.message, code: mapped.code };
    return { ok: false, message: `Laaffic ne mana kiya (status ${status})${j?.reason ? ` — ${String(j.reason).slice(0, 100)}` : ''}`, code: 'SERVER' };
  } catch {
    return { ok: false, message: 'Laaffic server tak pahuncha hi nahi. Internet check karke phir try kijiye.', code: 'NETWORK' };
  }
}

const sms: IntegrationDef = {
  id: 'sms', name: 'SMS (MSG91)', brand: 'sms', category: 'Messaging', mode: 'full',
  tagline: L('Bill और reminder SMS से — जिनके पास WhatsApp नहीं', 'Bill aur reminder SMS se — jinke paas WhatsApp nahi', 'Bills and reminders by SMS — for customers without WhatsApp'),
  costLabel: 'Paid hai', timeLabel: '~5 minute', dashboardUrl: 'https://control.msg91.com', dashboardLabel: 'MSG91 Panel',
  fields: [
    { key: 'authkey', label: 'Auth Key', secret: true, help: L('MSG91 panel → Settings → API Keys', 'MSG91 panel → Settings → API Keys', 'MSG91 panel → Settings → API Keys'), validate: lenV(10, 'Auth key poori copy kijiye') },
    { key: 'senderId', label: 'Sender ID', help: L('6 अक्षर का approved Sender ID (DLT) — जैसे SWFTPS', '6 akshar ka approved Sender ID (DLT) — jaise SWFTPS', 'Your 6-letter approved Sender ID (DLT) — e.g. SWFTPS'), validate: (v) => (/^[A-Za-z0-9]{6}$/.test(v.trim()) ? null : 'Sender ID ठीक 6 अक्षर/number का होता है (DLT approved)') },
    { key: 'route', label: 'Route', options: [{ value: '4', label: 'Transactional (Route 4)' }, { value: '1', label: 'Promotional (Route 1)' }], help: L('आमतौर पर 4 (transactional) रखो', 'Aam taur par 4 (transactional) rakho', 'Usually 4 (transactional)') },
  ],
  setupSteps: [
    L('MSG91 पर account बनाओ और DLT पर Sender ID approve कराओ (यह भारत का नियम है)।', 'MSG91 par account banao aur DLT par Sender ID approve karao (ye Bharat ka niyam hai).', 'Create an MSG91 account and get a Sender ID approved on DLT (an Indian regulation).'),
    L('Panel → Settings → API Keys से Auth Key copy करो।', 'Panel → Settings → API Keys se Auth Key copy karo.', 'Copy the Auth Key from Panel → Settings → API Keys.'),
    L('Auth Key और Sender ID यहाँ paste कर दो।', 'Auth Key aur Sender ID yahan paste kar do.', 'Paste the Auth Key and Sender ID here.'),
  ],
  unlocks: [L('Reminders SMS से भेजो', 'Reminders SMS se bhejo', 'Send reminders by SMS'), L('Bill की जानकारी SMS पर', 'Bill ki jankari SMS par', 'Bill details by SMS')],
  test: async (cfg) => {
    if (need(cfg, 'authkey', 'senderId').length) return { ok: false, message: 'Auth Key aur Sender ID dono daliye', code: 'CONFIG' };
    try {
      const route = cfg.route || '4';
      const r = await fetch(`https://control.msg91.com/api/balance.php?authkey=${encodeURIComponent(cfg.authkey)}&type=${encodeURIComponent(route)}`);
      const text = (await r.text().catch(() => '')).trim();
      if (r.status === 401 || r.status === 403 || /invalid|auth.*fail|authentication/i.test(text)) return { ok: false, message: 'MSG91 ne Auth Key mana kar di. Panel se poori key dobara copy karke daliye.', code: 'AUTH' };
      if (!r.ok) return { ok: false, message: `MSG91 server ne jawab diya HTTP ${r.status} — thodi der baad phir try kijiye`, code: 'SERVER' };
      let balance: any = text;
      try { const j = JSON.parse(text); balance = j?.balance ?? j?.data?.balance ?? j; } catch { /* kuch jawab seedha number hota hai */ }
      if (/^-?\d+(\.\d+)?$/.test(String(balance).trim()) || (balance && typeof balance === 'object')) {
        return { ok: true, message: 'MSG91 Auth Key sahi hai — account ka balance padh liya gaya. Sender ID asal SMS bhejne par hi antim roop se pakka hoga.' };
      }
      return { ok: false, message: 'MSG91 se balance wala saaf jawab nahi mila — isliye Connected nahi mana gaya. Auth Key dobara check kijiye.', code: 'SERVER' };
    } catch { return { ok: false, message: 'MSG91 server tak pahuncha hi nahi. Internet check karke phir try kijiye.', code: 'NETWORK' }; }
  },
};


const laaffic: IntegrationDef = {
  id: 'laaffic', name: 'SMS (Laaffic)', brand: 'laaffic', category: 'Messaging', mode: 'full',
  tagline: L('Bill, OTP और reminder SMS — Laaffic से, दुनिया भर के number पर', 'Bill, OTP aur reminder SMS — Laaffic se, duniya bhar ke number par', 'Bills, OTPs and reminder SMS via Laaffic, to numbers worldwide'),
  costLabel: 'Paid hai', timeLabel: '~5 minute', dashboardUrl: 'https://my.laaffic.com', dashboardLabel: 'Laaffic Panel',
  fields: [
    { key: 'appId', label: 'App ID', help: L('Laaffic panel → Account Management → App Management → अपने SMS app की appId', 'Laaffic panel → Account Management → App Management → apne SMS app ki appId', 'Laaffic panel → Account Management → App Management → your SMS app’s appId'), validate: lenV(2, 'App ID poori copy kijiye') },
    { key: 'apiKey', label: 'API Key', secret: true, help: L('Laaffic console में दिखती है — login ke baad API Key; ye Basic Auth ka username hai', 'Laaffic console me dikhti hai — login ke baad API Key; ye Basic Auth ka username hai', 'Shown in the Laaffic console after login — the API Key; it is the Basic Auth username'), validate: lenV(6, 'API Key poori copy kijiye') },
    { key: 'apiSecret', label: 'API Secret', secret: true, help: L('API Key के साथ मिलने वाला secret — ye Basic Auth ka password hai, किसी को मत दो', 'API Key ke saath milne wala secret — ye Basic Auth ka password hai, kisi ko mat do', 'The secret issued with the API Key — the Basic Auth password; never share it'), validate: lenV(6, 'API Secret poora copy kijiye') },
    { key: 'senderId', label: 'Sender ID (optional)', help: L('SMS पर दिखने वाला naam/number — zyada se zyada 32 ASCII akshar; khaali chhodo to Laaffic ka default jayega', 'SMS par dikhne wala naam/number — zyada se zyada 32 ASCII akshar; khaali chhodo to Laaffic ka default jayega', 'Name/number shown on the SMS — max 32 ASCII chars; leave empty for Laaffic’s default'), validate: (v) => (/^[\x20-\x7E]{1,32}$/.test(v.trim()) ? null : 'Sender ID sirf angrezi akshar/number me, zyada se zyada 32') },
    { key: 'testNumber', label: 'Test Number (आपका अपना)', help: L('Test dabane par is number par ASAL test SMS jayega — country code ke saath dalo, jaise 919876543210. Apna hi number rakho.', 'Test dabane par is number par ASAL test SMS jayega — country code ke saath dalo, jaise 919876543210. Apna hi number rakho.', 'Pressing Test sends a REAL test SMS to this number — include the country code, e.g. 919876543210. Use your own number.'), validate: (v) => (/^\d{7,15}$/.test(v.replace(/[\s+]/g, '')) ? null : 'Number country code ke saath 7–15 ankon me dalo, jaise 919876543210') },
  ],
  setupSteps: [
    L('laaffic.com पर account बनाओ। पहली बार SMS app (App ID) बनवाने के लिए Laaffic के account manager/customer service से कहना पड़ता है (unke docs yahi kehte hain)।', 'laaffic.com par account banao. Pehli baar SMS app (App ID) banwane ke liye Laaffic ke account manager/customer service se kehna padta hai (unke docs yahi kehte hain).', 'Create an account at laaffic.com. For the first SMS app (App ID), their docs say to ask the account manager/customer service to create it.'),
    L('Console से App ID, API Key और API Secret copy करो।', 'Console se App ID, API Key aur API Secret copy karo.', 'Copy the App ID, API Key and API Secret from the console.'),
    L('Teeno yahan paste karo aur apna number Test Number me dalo — Test par wahi asal SMS jayega।', 'Teeno yahan paste karo aur apna number Test Number me dalo — Test par wahi asal SMS jayega.', 'Paste all three here and put your own number as the Test Number — Test sends a real SMS to it.'),
  ],
  unlocks: [L('Reminder SMS Laaffic से भेजो', 'Reminder SMS Laaffic se bhejo', 'Send reminder SMS via Laaffic'), L('Bill की जानकारी SMS पर', 'Bill ki jankari SMS par', 'Bill details by SMS')],
  test: async (cfg) => {
    if (need(cfg, 'appId', 'apiKey', 'apiSecret', 'testNumber').length) return { ok: false, message: 'App ID, API Key, API Secret aur Test Number — chaaro daliye', code: 'CONFIG' };
    const number = String(cfg.testNumber).replace(/[\s+]/g, '');
    return sendLaafficSms(cfg, number, 'SwiftPOS test SMS: Laaffic jud gaya hai. Ye sandesh aaya, matlab connection sahi hai.');
  },
};

const email: IntegrationDef = {
  id: 'email', name: 'Email (Resend)', brand: 'email', category: 'Messaging', mode: 'full',
  tagline: L('Bill email पर + मालिक की रोज़ की report email पर', 'Bill email par + malik ki roz ki report email par', 'Bills by email + the owner’s daily report by email'),
  costLabel: 'Free + Paid', timeLabel: '~3 minute', dashboardUrl: 'https://resend.com/api-keys', dashboardLabel: 'Resend Dashboard',
  fields: [
    { key: 'apiKey', label: 'Resend API Key', secret: true, placeholder: 're_…', validate: (v) => (/^re_/.test(v.trim()) ? null : "Resend key 're_' se shuru hoti hai") , help: L('ऊपर के steps में बताया है कि ये key कहाँ मिलेगी', 'Upar ke steps me bataya hai ki ye key kahan milegi', 'The steps above show where to find this key')},
    { key: 'from', label: 'From Email', placeholder: 'dukaan@meridomain.com', help: L('Resend में domain verify होना चाहिए, वरना सिर्फ़ apni email par jayega', 'Resend me domain verify hona chahiye, warna sirf apni email par jayega', 'The domain must be verified in Resend, otherwise mail only reaches your own email') },
  ],
  setupSteps: [
    L('Resend पर free account बनाओ → "API Keys" → "Create API Key"।', 'Resend par free account banao → "API Keys" → "Create API Key".', 'Create a free Resend account → "API Keys" → "Create API Key".'),
    L('Key (re_…) copy करके यहाँ paste कर दो।', 'Key (re_…) copy karke yahan paste kar do.', 'Copy the key (re_…) and paste it here.'),
    L('From email में अपनी दुकान की email डालो (domain verify करोगे तो हर customer को jayegi)।', 'From email me apni dukaan ki email dalo (domain verify karoge to har customer ko jayegi).', 'Put your shop email as From (verify the domain to reach every customer).'),
  ],
  unlocks: [L('Bill email से भेजो', 'Bill email se bhejo', 'Send bills by email'), L('रोज़ की Owner Report email पर', 'Roz ki Owner Report email par', 'Daily Owner Report by email')],
  toggles: [{ key: 'reportEmail', label: L('Owner Report email पर भेजो', 'Owner Report email par bhejo', 'Send Owner Report by email'), def: true }],
  test: async (cfg) => {
    if (need(cfg, 'apiKey').length) return { ok: false, message: 'API key daliye', code: 'CONFIG' };
    return httpTest('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${cfg.apiKey}` } }, 'Email jud gaya ');
  },
};

/* ================================================================= ALERTS */
const alertToggles: ToggleDef[] = [
  { key: 'alertBigSale', label: L('बड़ी sale का alert', 'Badi sale ka alert', 'Big-sale alert'), def: true },
  { key: 'alertDayClose', label: L('Day-close report', 'Day-close report', 'Day-close report'), def: true },
  { key: 'alertLowStock', label: L('कम stock की सूची', 'Kam stock ki suchi', 'Low-stock list'), def: false },
];
const telegram: IntegrationDef = {
  id: 'telegram', name: 'Telegram Alerts', brand: 'telegram', category: 'Alerts', mode: 'full',
  tagline: L('मालिक को Telegram पर alert — बड़ी sale, day-close, कम stock', 'Malik ko Telegram par alert — badi sale, day-close, kam stock', 'Owner alerts on Telegram — big sales, day-close, low stock'),
  costLabel: 'Free hai', timeLabel: '~3 minute',
  fields: [
    { key: 'botToken', label: 'Bot Token', secret: true, placeholder: '123456:ABC-…', help: L('Telegram में @BotFather से free bot बनता है', 'Telegram me @BotFather se free bot banta hai', 'Create a free bot via @BotFather in Telegram'), validate: (v) => (/^\d+:[\w-]{20,}$/.test(v.trim()) ? null : "Bot token aisa hota hai: 123456789:AAE… — beech me ':' zaroor hota hai") },
    { key: 'chatId', label: 'Chat ID', help: L('Bot को ek message bhejo, phir @userinfobot se apni ID lo — ya group ki ID', 'Bot ko ek message bhejo, phir @userinfobot se apni ID lo — ya group ki ID', 'Message your bot once, then get your ID from @userinfobot — or use a group ID'), validate: (v) => (/^-?\d+$/.test(v.trim()) ? null : 'Chat ID sirf number hoti hai') },
  ],
  setupSteps: [
    L('Telegram खोलो → @BotFather को "/newbot" भेजो → naam do — Token मिलेगा।', 'Telegram kholo → @BotFather ko "/newbot" bhejo → naam do — Token milega.', 'Open Telegram → send "/newbot" to @BotFather → give a name — you get a Token.'),
    L('अपने नए bot को ek message ("hi") भेजो, फिर @userinfobot से अपनी Chat ID लो।', 'Apne naye bot ko ek message ("hi") bhejo, phir @userinfobot se apni Chat ID lo.', 'Send your new bot a message ("hi"), then get your Chat ID from @userinfobot.'),
    L('Token और Chat ID यहाँ paste कर दो — Test दबाते ही Telegram पर test message आयेगा।', 'Token aur Chat ID yahan paste kar do — Test dabate hi Telegram par test message aayega.', 'Paste the Token and Chat ID here — pressing Test sends a test message to Telegram.'),
  ],
  unlocks: [L('बड़ी sale का तुरंत alert', 'Badi sale ka turant alert', 'Instant big-sale alerts'), L('Day-close report Telegram पर', 'Day-close report Telegram par', 'Day-close report on Telegram')],
  toggles: alertToggles,
  test: async (cfg) => {
    if (need(cfg, 'botToken', 'chatId').length) return { ok: false, message: 'Bot Token aur Chat ID dono daliye', code: 'CONFIG' };
    const me = await httpTest(`https://api.telegram.org/bot${cfg.botToken}/getMe`, {}, '');
    if (!me.ok) return { ...me, message: 'Bot token mana kar diya — BotFather se dobara copy kijiye', code: 'AUTH' };
    try {
      const r = await fetch(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: cfg.chatId, text: ' SwiftPOS jud gaya! Ab yahan dukaan ke alert aayenge.' }) });
      if (r.ok) return { ok: true, message: 'Telegram par test message gaya — phone par dekh lo' };
      return { ok: false, message: 'Bot theek hai par Chat ID par message nahi gaya — bot ko pehle ek message bheja tha na?', code: 'SERVER' };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
};

const ntfy: IntegrationDef = {
  id: 'ntfy', name: 'ntfy Alerts', brand: 'ntfy', category: 'Alerts', mode: 'webhook',
  tagline: L('Free push alert — phone पर घंटी की तरह (ntfy app)', 'Free push alert — phone par ghanti ki tarah (ntfy app)', 'Free push alerts — like a bell on your phone (ntfy app)'),
  costLabel: 'Free hai', timeLabel: '~2 minute',
  fields: [
    { key: 'server', label: 'Server', defaultValue: 'https://ntfy.sh', placeholder: 'https://ntfy.sh', help: L('आमतौर पर https://ntfy.sh ही रहता है', 'Aam taur par https://ntfy.sh hi rehta hai', 'Usually just https://ntfy.sh'), validate: urlV },
    { key: 'topic', label: 'Topic (गुप्त नाम)', placeholder: 'jaise meri-dukaan-x7k2-2026', help: L('सिर्फ़ topic का नाम डालो, पूरा link नहीं। कोई अंदाज़ा-न-लगे ऐसा लंबा नाम रखो — जिसे topic पता, उसे alert दिखेगा', 'Sirf topic ka naam dalo, pura link nahi. Koi andaza-na-lage aisa lamba naam rakho — jise topic pata, use alert dikhega', 'Enter only the topic name, not the full link. Pick a long hard-to-guess name — anyone who knows the topic can see the alerts'), validate: validateNtfyTopic },
  ],
  setupSteps: [
    L('Phone में ntfy app लगाओ (free है)।', 'Phone me ntfy app lagao (free hai).', 'Install the ntfy app on your phone (free).'),
    L('App में "+" दबाकर एक topic subscribe करो — नाम यहाँ वाले topic से बिल्कुल same रखना।', 'App me "+" dabakar ek topic subscribe karo — naam yahan wale topic se bilkul same rakhna.', 'In the app tap "+" and subscribe to a topic — the name must match the topic here exactly.'),
    L('यहाँ वही topic डालकर Test दबाओ — phone पर घंटी बजेगी।', 'Yahan wahi topic dalkar Test dabao — phone par ghanti bajegi.', 'Enter the same topic here and press Test — your phone will ring.'),
  ],
  unlocks: [L('बड़ी sale + day-close push alert', 'Badi sale + day-close push alert', 'Big-sale + day-close push alerts')],
  toggles: alertToggles,
  normalize: normalizeNtfyConfig,
  test: async (cfg) => {
    const code = String(Date.now()).slice(-6);
    return publishNtfy(cfg, `SwiftPOS test alert — code ${code}. Agar ye sandesh phone ke ntfy app me dikha, to connection bilkul sahi hai.`, 'SwiftPOS jud gaya');
  },
};

const webhookTest = (label: string) => async (cfg: Cfg): Promise<TestResult> => {
  if (need(cfg, 'url').length) return { ok: false, message: 'Pehle Webhook URL daliye', code: 'CONFIG' };
  try {
    const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cfg.secret ? { 'X-SwiftPOS-Secret': cfg.secret } : {}) }, body: JSON.stringify({ event: 'swiftpos.test', ts: Date.now(), message: `${label} test — SwiftPOS jud gaya` }) });
    if (r.ok) return { ok: true, message: `${label} par test pahuncha ` };
    return { ok: false, message: `Server ne jawab diya HTTP ${r.status} — URL sahi hai na?`, code: 'SERVER' };
  } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
};
const discord: IntegrationDef = {
  id: 'discord', name: 'Discord Alerts', brand: 'discord', category: 'Alerts', mode: 'webhook',
  tagline: L('मालिक के Discord channel पर alert', 'Malik ke Discord channel par alert', 'Owner alerts in a Discord channel'),
  costLabel: 'Free hai', timeLabel: '~2 minute',
  fields: [{ key: 'url', label: 'Webhook URL', secret: true, placeholder: 'https://discord.com/api/webhooks/…', validate: (v) => (v.includes('discord.com/api/webhooks/') ? null : 'Ye Discord webhook URL nahi lag raha — discord.com/api/webhooks/ se shuru hota hai') , help: L('ऊपर के steps में बताया है — वही पता यहाँ डालो', 'Upar ke steps me bataya hai — wahi pata yahan dalo', 'Shown in the steps above — paste that address here')}],
  setupSteps: [
    L('Discord में channel की Settings → "Integrations" → "Webhooks" → "New Webhook"।', 'Discord me channel ki Settings → "Integrations" → "Webhooks" → "New Webhook".', 'In Discord open the channel Settings → "Integrations" → "Webhooks" → "New Webhook".'),
    L('"Copy Webhook URL" दबाकर URL यहाँ paste कर दो।', '"Copy Webhook URL" dabakar URL yahan paste kar do.', 'Click "Copy Webhook URL" and paste it here.'),
    L('Test दबाओ — channel में test message दिखेगा।', 'Test dabao — channel me test message dikhega.', 'Press Test — a test message appears in the channel.'),
  ],
  unlocks: [L('बड़ी sale + day-close alert Discord पर', 'Badi sale + day-close alert Discord par', 'Big-sale + day-close alerts on Discord')],
  toggles: alertToggles,
  test: async (cfg) => {
    if (need(cfg, 'url').length) return { ok: false, message: 'Webhook URL daliye', code: 'CONFIG' };
    try {
      const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: ' SwiftPOS jud gaya! Ab yahan dukaan ke alert aayenge.' }) });
      if (r.ok || r.status === 204) return { ok: true, message: 'Discord channel me test gaya ' };
      return { ok: false, message: `Discord ne jawab diya HTTP ${r.status}`, code: 'SERVER' };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
};
const slack: IntegrationDef = {
  ...discord, id: 'slack', name: 'Slack Alerts', brand: 'slack',
  tagline: L('मालिक के Slack channel पर alert', 'Malik ke Slack channel par alert', 'Owner alerts in a Slack channel'),
  fields: [{ key: 'url', label: 'Webhook URL', secret: true, placeholder: 'https://hooks.slack.com/services/…', validate: (v) => (v.includes('hooks.slack.com/') ? null : 'Ye Slack webhook URL nahi lag raha — hooks.slack.com se shuru hota hai') , help: L('ऊपर के steps में बताया है — वही पता यहाँ डालो', 'Upar ke steps me bataya hai — wahi pata yahan dalo', 'Shown in the steps above — paste that address here')}],
  setupSteps: [
    L('Slack में "Apps" → "Incoming Webhooks" जोड़ो और channel चुनो।', 'Slack me "Apps" → "Incoming Webhooks" jodo aur channel chuno.', 'In Slack add "Apps" → "Incoming Webhooks" and pick a channel.'),
    L('मिली हुई Webhook URL यहाँ paste कर दो।', 'Mili hui Webhook URL yahan paste kar do.', 'Paste the Webhook URL you get here.'),
    L('Test दबाओ — channel में test message दिखेगा।', 'Test dabao — channel me test message dikhega.', 'Press Test — a test message appears in the channel.'),
  ],
  test: async (cfg) => {
    if (need(cfg, 'url').length) return { ok: false, message: 'Webhook URL daliye', code: 'CONFIG' };
    try {
      const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: ' SwiftPOS jud gaya! Ab yahan dukaan ke alert aayenge.' }) });
      if (r.ok) return { ok: true, message: 'Slack channel me test gaya ' };
      return { ok: false, message: `Slack ne jawab diya HTTP ${r.status}`, code: 'SERVER' };
    } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
  },
};
const webhook: IntegrationDef = {
  id: 'webhook', name: 'Custom Webhook', brand: 'webhook', category: 'Alerts', mode: 'webhook',
  tagline: L('Zapier / Make / Pabbly + हज़ारों apps — हर घटना (event) अपने URL पर', 'Zapier / Make / Pabbly + hazaron apps — har event apne URL par', 'Zapier / Make / Pabbly + thousands of apps — every event to your URL'),
  costLabel: 'Free hai', timeLabel: '~3 minute',
  fields: [
    { key: 'url', label: 'Webhook URL (POST)', placeholder: 'https://hooks.zapier.com/…', validate: urlV , help: L('ऊपर के steps में बताया है — वही पता यहाँ डालो', 'Upar ke steps me bataya hai — wahi pata yahan dalo', 'Shown in the steps above — paste that address here')},
    { key: 'secret', label: 'Secret (optional)', secret: true, help: L('हर message के साथ X-SwiftPOS-Secret header में जायेगा', 'Har message ke saath X-SwiftPOS-Secret header me jayega', 'Sent with every message in the X-SwiftPOS-Secret header') },
  ],
  setupSteps: [
    L('Zapier/Make/Pabbly में "Webhook trigger" वाला scenario बनाओ — एक URL मिलेगा।', 'Zapier/Make/Pabbly me "Webhook trigger" wala scenario banao — ek URL milega.', 'Create a "Webhook trigger" scenario in Zapier/Make/Pabbly — you get a URL.'),
    L('वह URL यहाँ paste कर दो।', 'Wo URL yahan paste kar do.', 'Paste that URL here.'),
    L('Test दबाओ — वहाँ test event पहुँचेगा। फिर नीचे से चुनो कि कौन-कौन सी घटनाएँ भेजनी हैं।', 'Test dabao — wahan test event pahunchega. Phir neeche se chuno ki kaun-kaun si ghatnayein bhejni hain.', 'Press Test — a test event arrives there. Then choose below which events to send.'),
  ],
  unlocks: [L('Sale / day-close / low-stock / बड़ी sale — JSON event आपके URL पर', 'Sale / day-close / low-stock / badi sale — JSON event aapke URL par', 'Sale / day-close / low-stock / big-sale JSON events to your URL')],
  toggles: [
    { key: 'evSale', label: L('हर sale का event', 'Har sale ka event', 'Event on every sale'), def: false },
    { key: 'evDayClose', label: L('Day-close event', 'Day-close event', 'Day-close event'), def: true },
    { key: 'evLowStock', label: L('कम stock event', 'Kam stock event', 'Low-stock event'), def: false },
    { key: 'evBigSale', label: L('बड़ी sale event', 'Badi sale event', 'Big-sale event'), def: true },
  ],
  test: webhookTest('Webhook'),
};

/* ============================================================== DATA & AI */
export const SHEETS_SCRIPT = `// SwiftPOS → Google Sheets bridge (Apps Script)
// Sheets me: Extensions → Apps Script → ye code paste → Deploy → Web app → URL copy
function doPost(e) {
  var body = JSON.parse(e.postData.contents);
  if (body.action === 'ping') return out({ ok: true, app: 'SwiftPOS Sheets' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(body.sheet) || ss.insertSheet(body.sheet);
  (body.rows || []).forEach(function (r) { sh.appendRow(r); });
  return out({ ok: true, added: (body.rows || []).length });
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }`;

export const GCAL_SCRIPT = `// SwiftPOS → Google Calendar bridge (Apps Script)
// Calendar wale Google account me: script.google.com → naya project → ye code → Deploy → Web app
function doPost(e) {
  var body = JSON.parse(e.postData.contents);
  if (body.action === 'ping') return out({ ok: true, app: 'SwiftPOS Calendar' });
  if (body.action === 'event') {
    var cal = CalendarApp.getDefaultCalendar();
    var ev = cal.createEvent(body.title, new Date(body.start), new Date(body.end), { description: body.description || '' });
    return out({ ok: true, id: ev.getId() });
  }
  return out({ ok: false, error: 'unknown action' });
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }`;

const scriptTest = (label: string) => async (cfg: Cfg): Promise<TestResult> => {
  if (need(cfg, 'scriptUrl').length) return { ok: false, message: 'Pehle Apps Script ka URL daliye', code: 'CONFIG' };
  try {
    const r = await fetch(cfg.scriptUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ping' }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) return { ok: true, message: `${label} jud gaya ` };
    return { ok: false, message: 'Script ne sahi jawab nahi diya — Deploy karte samay "Anyone" access diya tha na?', code: 'SERVER' };
  } catch (e) { return { ok: false, message: err(e), code: 'NETWORK' }; }
};
const scriptUrlField: FieldDef = { key: 'scriptUrl', label: 'Apps Script URL', secret: true, placeholder: 'https://script.google.com/macros/s/…/exec', help: L('नीचे दिया तैयार code Google में paste करके Deploy करने से मिलेगा', 'Neeche diya ready code Google me paste karke Deploy karne se milega', 'You get this by pasting the ready code below into Google and deploying it'), validate: (v) => (v.includes('script.google.com') ? null : 'Ye Apps Script URL nahi lag raha — script.google.com wala hona chahiye') };

const gdrive: IntegrationDef = {
  id: 'gdrive', name: 'Google Drive Backup', brand: 'gdrive', category: 'Data & AI', mode: 'full',
  tagline: L('Backup खुद Drive पर — phone खो जाए तो भी दुकान का data सलामत', 'Backup khud Drive par — phone kho jaye to bhi dukaan ka data salamat', 'Automatic backups to Drive — your shop data survives a lost phone'),
  costLabel: 'Free hai', timeLabel: '~5 minute', dashboardUrl: 'https://console.cloud.google.com/apis/credentials', dashboardLabel: 'Google Cloud Console',
  fields: [
    { key: 'clientId', label: 'Google Client ID', placeholder: 'xxxx.apps.googleusercontent.com', help: L('Google Cloud → APIs & Services → Credentials → OAuth Client (Web)', 'Google Cloud → APIs & Services → Credentials → OAuth Client (Web)', 'Google Cloud → APIs & Services → Credentials → OAuth Client (Web)'), validate: (v) => (v.trim().endsWith('.apps.googleusercontent.com') ? null : "Client ID '.apps.googleusercontent.com' par khatm hoti hai — poori copy kijiye") },
  ],
  setupSteps: [
    L('Google Cloud Console में project बनाओ → "Google Drive API" Enable करो।', 'Google Cloud Console me project banao → "Google Drive API" Enable karo.', 'In Google Cloud Console create a project → enable the "Google Drive API".'),
    L('"Credentials" → "Create Credentials" → "OAuth client ID" → Web application — Client ID मिलेगा। (Authorized origin में इस app का address जोड़ना।)', '"Credentials" → "Create Credentials" → "OAuth client ID" → Web application — Client ID milega. (Authorized origin me is app ka address jodna.)', '"Credentials" → "Create Credentials" → "OAuth client ID" → Web application — you get a Client ID. (Add this app’s address as an Authorized origin.)'),
    L('Client ID यहाँ paste करो, फिर "Google से जोड़ो" दबाकर अपने Google account से इजाज़त दो।', 'Client ID yahan paste karo, phir "Google se jodo" dabakar apne Google account se ijazat do.', 'Paste the Client ID here, then press "Connect Google" and allow access with your Google account.'),
  ],
  unlocks: [L('एक दबाने पर Drive पर backup + वहाँ से restore', 'Ek dabane par Drive par backup + wahan se restore', 'One-tap backup to Drive + restore from there'), L('रोज़ auto-backup (toggle)', 'Roz auto-backup (toggle)', 'Daily auto-backup (toggle)')],
  toggles: [{ key: 'autoDrive', label: L('रोज़ Drive पर auto-backup', 'Roz Drive par auto-backup', 'Daily auto-backup to Drive'), def: false }],
  test: async (cfg) => {
    if (need(cfg, 'clientId').length) return { ok: false, message: 'Client ID daliye', code: 'CONFIG' };
    if (!cfg.accessToken) return { ok: false, message: 'Client ID save hai — ab neeche "Google से जोड़ो" दबाकर account जोड़िए, phir Test dabaiye', code: 'CONFIG' };
    return httpTest('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: `Bearer ${cfg.accessToken}` } }, 'Google Drive jud gaya ');
  },
};

const sheets: IntegrationDef = {
  id: 'sheets', name: 'Google Sheets', brand: 'sheets', category: 'Data & AI', mode: 'full',
  tagline: L('Products / Sales / Day-close — सीधे Google Sheet में', 'Products / Sales / Day-close — seedha Google Sheet me', 'Products / Sales / Day-close — straight into a Google Sheet'),
  costLabel: 'Free hai', timeLabel: '~4 minute',
  fields: [scriptUrlField],
  setupSteps: [
    L('नई Google Sheet बनाओ → Extensions → Apps Script खोलो।', 'Nayi Google Sheet banao → Extensions → Apps Script kholo.', 'Create a new Google Sheet → Extensions → Apps Script.'),
    L('Hub में दिया तैयार code पूरा paste करो → Deploy → Web app → Access: "Anyone" → URL मिलेगा।', 'Hub me diya ready code poora paste karo → Deploy → Web app → Access: "Anyone" → URL milega.', 'Paste the ready code given in the Hub → Deploy → Web app → Access: "Anyone" → you get a URL.'),
    L('वह URL यहाँ paste करके Test दबाओ।', 'Wo URL yahan paste karke Test dabao.', 'Paste that URL here and press Test.'),
  ],
  unlocks: [L('Products/Sales/Day-close "Sheet पर भेजो" button', 'Products/Sales/Day-close "Sheet par bhejo" button', '"Send to Sheet" buttons for Products/Sales/Day-close'), L('Day-close खुद Sheet पर (toggle)', 'Day-close khud Sheet par (toggle)', 'Day-close auto-pushed to Sheet (toggle)')],
  toggles: [{ key: 'autoDayClose', label: L('Day-close Sheet पर खुद भेजो', 'Day-close Sheet par khud bhejo', 'Auto-send day-close to Sheet'), def: false }],
  test: scriptTest('Google Sheets'),
};

const gcal: IntegrationDef = {
  id: 'gcal', name: 'Google Calendar', brand: 'gcal', category: 'Data & AI', mode: 'full',
  tagline: L('Appointments सीधे Google Calendar में दिखें', 'Appointments seedha Google Calendar me dikhein', 'Appointments appear straight in Google Calendar'),
  costLabel: 'Free hai', timeLabel: '~4 minute',
  fields: [scriptUrlField],
  setupSteps: [
    L('script.google.com खोलो → New project।', 'script.google.com kholo → New project.', 'Open script.google.com → New project.'),
    L('Hub में दिया तैयार code paste करो → Deploy → Web app → Access: "Anyone" → URL मिलेगा।', 'Hub me diya ready code paste karo → Deploy → Web app → Access: "Anyone" → URL milega.', 'Paste the ready code from the Hub → Deploy → Web app → Access: "Anyone" → you get a URL.'),
    L('वह URL यहाँ paste करके Test दबाओ।', 'Wo URL yahan paste karke Test dabao.', 'Paste that URL here and press Test.'),
  ],
  unlocks: [L('नई appointment बनते ही Calendar में event', 'Nayi appointment bante hi Calendar me event', 'A Calendar event for every new appointment')],
  toggles: [{ key: 'autoEvent', label: L('Appointment का event खुद बनाओ', 'Appointment ka event khud banao', 'Auto-create appointment events'), def: true }],
  test: scriptTest('Google Calendar'),
};

const gemini: IntegrationDef = {
  id: 'gemini', name: 'AI — Gemini', brand: 'gemini', category: 'Data & AI', mode: 'full',
  tagline: L('Photo से product, smart reorder सलाह, description लिखना', 'Photo se product, smart reorder salah, description likhna', 'Products from photos, smart reorder advice, description writing'),
  costLabel: 'Free + Paid', timeLabel: '~2 minute', dashboardUrl: 'https://aistudio.google.com/apikey', dashboardLabel: 'Google AI Studio',
  fields: [{ key: 'apiKey', label: 'Gemini API Key', secret: true, placeholder: 'AIza…', help: L('AI Studio में free मिलती है', 'AI Studio me free milti hai', 'Free from AI Studio'), validate: lenV(20, 'API key bahut chhoti lag rahi hai — poori copy kijiye') }],
  setupSteps: [
    L('Google AI Studio खोलो → "Create API Key" दबाओ।', 'Google AI Studio kholo → "Create API Key" dabao.', 'Open Google AI Studio → click "Create API Key".'),
    L('Key copy करके यहाँ paste कर दो — बस, AI तैयार है।', 'Key copy karke yahan paste kar do — bas, AI taiyaar hai.', 'Copy the key and paste it here — done, AI is ready.'),
    L('ध्यान दो: free quota ख़त्म हो तो AI रुकेगा, बाकी app चलता रहेगा।', 'Dhyan do: free quota khatm ho to AI rukega, baaki app chalta rahega.', 'Note: if the free quota ends, AI pauses — the rest of the app keeps working.'),
  ],
  unlocks: [L('Camera Intake में photo से naam/price का अंदाज़ा', 'Camera Intake me photo se naam/price ka andaza', 'Name/price guesses from photos in Camera Intake'), L('Auto Reorder में AI सलाह panel', 'Auto Reorder me AI salah panel', 'AI advice panel in Auto Reorder'), L('Product description लिखवाओ', 'Product description likhwao', 'AI-written product descriptions')],
  test: async (cfg) => {
    if (need(cfg, 'apiKey').length) return { ok: false, message: 'API key daliye', code: 'CONFIG' };
    return httpTest(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cfg.apiKey)}`, {}, 'Gemini AI jud gaya ');
  },
};
const openai: IntegrationDef = {
  ...gemini, id: 'openai', name: 'AI — OpenAI', brand: 'openai',
  dashboardUrl: 'https://platform.openai.com/api-keys', dashboardLabel: 'OpenAI Platform',
  fields: [{ key: 'apiKey', label: 'OpenAI API Key', secret: true, placeholder: 'sk-…', validate: (v) => (/^sk-/.test(v.trim()) ? null : "OpenAI key 'sk-' se shuru hoti hai") , help: L('ऊपर के steps में बताया है कि ये key कहाँ मिलेगी', 'Upar ke steps me bataya hai ki ye key kahan milegi', 'The steps above show where to find this key')}],
  setupSteps: [
    L('OpenAI Platform खोलो → "Create new secret key"।', 'OpenAI Platform kholo → "Create new secret key".', 'Open OpenAI Platform → "Create new secret key".'),
    L('Key यहाँ paste कर दो (यह एक ही बार दिखती है — संभालकर रखो)।', 'Key yahan paste kar do (ye ek hi baar dikhti hai — sambhalkar rakho).', 'Paste the key here (it is shown only once — keep it safe).'),
    L('Gemini और OpenAI दोनों जुड़े हों तो app Gemini को पहले इस्तेमाल करेगा।', 'Gemini aur OpenAI dono jude hon to app Gemini ko pehle istemal karega.', 'If both Gemini and OpenAI are connected, the app uses Gemini first.'),
  ],
  test: async (cfg) => {
    if (need(cfg, 'apiKey').length) return { ok: false, message: 'API key daliye', code: 'CONFIG' };
    return httpTest('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${cfg.apiKey}` } }, 'OpenAI jud gaya ');
  },
};

/* ================================================================ BUSINESS */
const printnode: IntegrationDef = {
  id: 'printnode', name: 'PrintNode (Cloud Print)', brand: 'printnode', category: 'Business', mode: 'full',
  tagline: L('कहीं से भी दुकान के printer पर bill print', 'Kahin se bhi dukaan ke printer par bill print', 'Print bills to the shop printer from anywhere'),
  costLabel: 'Free + Paid', timeLabel: '~4 minute', dashboardUrl: 'https://app.printnode.com/app/apikeys', dashboardLabel: 'PrintNode Panel',
  fields: [
    { key: 'apiKey', label: 'API Key', secret: true, validate: lenV(10, 'API key poori copy kijiye') , help: L('ऊपर के steps में बताया है कि ये key कहाँ मिलेगी', 'Upar ke steps me bataya hai ki ye key kahan milegi', 'The steps above show where to find this key')},
    { key: 'printerId', label: 'Printer ID', help: L('PrintNode panel → Printers में number दिखेगा; खाली रखोगे तो पहला printer चुनेंगे', 'PrintNode panel → Printers me number dikhega; khali rakhoge to pehla printer chunenge', 'Shown in PrintNode panel → Printers; leave empty to use the first printer') },
  ],
  setupSteps: [
    L('PrintNode पर account बनाओ और दुकान के computer पर उनका chhota app लगाओ (printer वही से जुड़ेगा)।', 'PrintNode par account banao aur dukaan ke computer par unka chhota app lagao (printer wahi se judega).', 'Create a PrintNode account and install their small app on the shop computer (the printer connects through it).'),
    L('Panel → API Keys से key copy करो।', 'Panel → API Keys se key copy karo.', 'Copy the key from Panel → API Keys.'),
    L('Key यहाँ paste करो; Printer ID पता हो तो वह भी, वरना खाली छोड़ दो।', 'Key yahan paste karo; Printer ID pata ho to wo bhi, warna khali chhod do.', 'Paste the key here; add the Printer ID if you know it, else leave it empty.'),
  ],
  unlocks: [L('Receipt पर "Cloud Print" button', 'Receipt par "Cloud Print" button', '"Cloud Print" button on receipts')],
  test: async (cfg) => {
    if (need(cfg, 'apiKey').length) return { ok: false, message: 'API key daliye', code: 'CONFIG' };
    return httpTest('https://api.printnode.com/whoami', { headers: { Authorization: basic(cfg.apiKey, '') } }, 'PrintNode jud gaya ');
  },
};

const shiprocket: IntegrationDef = {
  id: 'shiprocket', name: 'Shiprocket', brand: 'shiprocket', category: 'Business', mode: 'full',
  tagline: L('Delivery orders Shiprocket पर भेजो — courier अपने आप', 'Delivery orders Shiprocket par bhejo — courier apne aap', 'Push delivery orders to Shiprocket — courier arranged automatically'),
  costLabel: 'Free + Paid', timeLabel: '~3 minute', dashboardUrl: 'https://app.shiprocket.in', dashboardLabel: 'Shiprocket Panel',
  fields: [
    { key: 'email', label: 'Shiprocket Email', validate: (v) => (/@/.test(v) ? null : 'Email sahi nahi lag raha') , help: L('Shiprocket खाते का email', 'Shiprocket khate ka email', 'Your Shiprocket account email')},
    { key: 'password', label: 'Shiprocket Password', secret: true , help: L('Shiprocket खाते का password — सिर्फ़ token बनाने के लिए, app में save नहीं होता', 'Shiprocket khate ka password — sirf token banane ke liye, app me save nahi hota', 'Your Shiprocket password — used only to create a token')},
  ],
  setupSteps: [
    L('Shiprocket पर account बनाओ (courier booking वहीं से होती है)।', 'Shiprocket par account banao (courier booking wahi se hoti hai).', 'Create a Shiprocket account (courier booking happens there).'),
    L('यहाँ वही email + password डालो जिससे Shiprocket में login करते हो।', 'Yahan wahi email + password dalo jisse Shiprocket me login karte ho.', 'Enter the same email + password you use to log in to Shiprocket.'),
    L('Test दबाओ — app login करके देखेगी। (Browser से login roka जाए तो wizard यही बताएगा — तब order panel से हाथ से बनाना होगा।)', 'Test dabao — app login karke dekhegi. (Browser se login roka jaye to wizard yahi batayega — tab order panel se haath se banana hoga.)', 'Press Test — the app tries logging in. (If the browser login is blocked, the wizard will say so — then orders must be made from their panel.)'),
  ],
  unlocks: [L('Delivery order पर "Shiprocket पर भेजो" button', 'Delivery order par "Shiprocket par bhejo" button', '"Send to Shiprocket" button on delivery orders')],
  test: async (cfg) => {
    if (need(cfg, 'email', 'password').length) return { ok: false, message: 'Email aur password dono daliye', code: 'CONFIG' };
    try {
      const r = await fetch('https://apiv2.shiprocket.in/v1/external/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: cfg.email, password: cfg.password }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.token) return { ok: true, message: 'Shiprocket login ho gaya ', extraCfg: { _token: j.token } };
      if (r.status === 401 || r.status === 403) return { ok: false, message: 'Email/password mana kar diya — Shiprocket wala hi password hai na?', code: 'AUTH' };
      return { ok: false, message: `Shiprocket ne jawab diya HTTP ${r.status} — ho sakta hai browser-login roka gaya ho (CORS); tab ye feature panel se haath se chalega`, code: 'SERVER' };
    } catch (e) { return { ok: false, message: `Login pahuncha hi nahi (CORS/नेटवर्क): ${err(e)}`, code: 'NETWORK' }; }
  },
};

const gsp: IntegrationDef = {
  id: 'gsp', name: 'E-Invoice (GSP)', brand: 'gsp', category: 'Business', mode: 'bridge',
  tagline: L('B2B bill का सरकारी IRN नंबर — GSP provider के ज़रिए', 'B2B bill ka sarkari IRN number — GSP provider ke zariye', 'Government IRN for B2B bills — via a GSP provider'),
  costLabel: 'Paid hai', timeLabel: '~10 minute',
  fields: [
    { key: 'baseUrl', label: 'GSP API Base URL', placeholder: 'https://api.provider.com/einvoice', validate: urlV , help: L('GSP provider का API पता — उनके document में मिलेगा', 'GSP provider ka API pata — unke document me milega', 'The GSP provider’s API address — from their documentation')},
    { key: 'username', label: 'GSP Username' , help: L('GSP खाते का username', 'GSP khate ka username', 'Your GSP account username')},
    { key: 'password', label: 'GSP Password', secret: true , help: L('Shiprocket खाते का password — सिर्फ़ token बनाने के लिए, app में save नहीं होता', 'Shiprocket khate ka password — sirf token banane ke liye, app me save nahi hota', 'Your Shiprocket password — used only to create a token')},
    { key: 'gstin', label: 'आपका GSTIN', help: L('IRN इसी GSTIN के नाम बनेगा', 'IRN isi GSTIN ke naam banega', 'The IRN is issued under this GSTIN') },
  ],
  setupSteps: [
    L('पहले सच: IRN (सरकारी e-invoice नंबर) सिर्फ़ सरकार से मान्यता-प्राप्त GSP कंपनियाँ देती हैं — उनका paid subscription लगता है (जैसे ClearTax/MasterGST)।', 'Pehle sach: IRN (sarkari e-invoice number) sirf sarkar se manyata-prapt GSP companiyan deti hain — unka paid subscription lagta hai (jaise ClearTax/MasterGST).', 'First, the truth: an IRN (government e-invoice number) is issued only via authorised GSP companies — they need a paid subscription (e.g. ClearTax/MasterGST).'),
    L('उनसे API access लो — Base URL, username, password मिलेगा।', 'Unse API access lo — Base URL, username, password milega.', 'Take API access from them — you get a Base URL, username and password.'),
    L('वे तीनों + अपना GSTIN यहाँ भरो। IRN बटन B2B bills पर तभी दिखेगा जब यह जुड़ा होगा; बिना इसके e-invoice JSON (तैयार format) हमेशा मिलेगा।', 'We teeno + apna GSTIN yahan bharo. IRN button B2B bills par tabhi dikhega jab ye juda hoga; bina iske e-invoice JSON (ready format) hamesha milega.', 'Fill those three + your GSTIN here. The IRN button appears on B2B bills only when this is connected; without it, the ready e-invoice JSON is always available.'),
  ],
  unlocks: [L('B2B bill पर "IRN बनाओ" button', 'B2B bill par "IRN banao" button', '"Generate IRN" button on B2B bills')],
  test: async (cfg) => {
    if (need(cfg, 'baseUrl', 'username', 'password').length) return { ok: false, message: 'Base URL, username, password — teeno daliye', code: 'CONFIG' };
    try {
      const r = await fetch(cfg.baseUrl.replace(/\/$/, '') + '/', { method: 'GET' });
      if (r.status === 401 || r.status === 403) return { ok: false, message: 'GSP server ne ijazat mana kar di — provider se mile username/password aur API access check kijiye.', code: 'AUTH' };
      if (r.status === 404) return { ok: false, message: 'Is Base URL par GSP API nahi mila — provider ke document wala sahi base address daliye.', code: 'NOTFOUND' };
      if (!r.ok) return { ok: false, message: `GSP server ne jawab diya HTTP ${r.status}`, code: 'SERVER' };
      const j = await r.json().catch(() => null);
      if (j && typeof j === 'object') return { ok: true, message: 'GSP server se API wala jawab mila. Note: antim pushti pehle asal B2B bill ka IRN bane par hi hogi.' };
      return { ok: false, message: 'Is URL par server to mila, par GSP API wala JSON jawab nahi mila — isliye Connected nahi mana gaya. Provider ka API base address check kijiye.', code: 'SERVER' };
    } catch { return { ok: false, message: 'GSP server tak pahuncha hi nahi. Internet aur Base URL check kijiye.', code: 'NETWORK' }; }
  },
};

/* ================================================================ DATABASE */
const dbPreset = (provider: ProviderId, name: string, brand: string, tagline: LText, fields: FieldDef[], steps: LText[], cost: IntegrationDef['costLabel'] = 'Free + Paid'): IntegrationDef => ({
  id: `db-${provider}`, name, brand, category: 'Database', mode: 'db', tagline, costLabel: cost, timeLabel: '~5 minute',
  fields, setupSteps: steps,
  unlocks: [L('Cloud sync इसी database पर चलेगा', 'Cloud sync isi database par chalega', 'Cloud sync will run on this database'), L('LIVE screens (kitchen/TV/counter) खुलेंगी', 'LIVE screens (kitchen/TV/counter) khulengi', 'LIVE screens (kitchen/TV/counter) unlock')],
  test: async (cfg) => {
    const adapter = getAdapter(provider);
    if (!adapter) return { ok: false, message: 'Adapter nahi mila', code: 'SERVER' };
    const r = await adapter.test({ provider, ...cfg } as CloudConfig);
    return { ok: r.ok, message: r.message, code: r.ok ? undefined : (r.code === '401' || r.code === '403' || r.code === 'AUTH' ? 'AUTH' : r.code === 'WRITE_BLOCKED' || r.code === 'RLS' ? 'WRITE_BLOCKED' : r.code === 'SCHEMA' ? 'SCHEMA' : r.code === 'SETUP' || r.code === 'NO_TABLE' ? 'SETUP' : r.code === '404' ? 'NOTFOUND' : r.code === 'CONFIG' ? 'CONFIG' : r.code === 'NETWORK' ? 'NETWORK' : 'SERVER') };
  },
  apply: (cfg) => {
    useCloud.getState().setCfg({ ...cfg, provider } as Partial<CloudConfig>);
    return 'Cloud sync ab isi database par set ho gaya — Cloud page se "Sync ON" kijiye';
  },
});
const dbSteps = (make: LText, table: LText): LText[] => [
  make, table,
  L('यहाँ keys/URL paste करके Test दबाओ — pass होते ही sync इसी database पर set हो जाएगा।', 'Yahan keys/URL paste karke Test dabao — pass hote hi sync isi database par set ho jayega.', 'Paste the keys/URL here and press Test — once it passes, sync is set to this database.'),
];
const dbSupabase = dbPreset('supabase', 'Supabase', 'supabase',
  L('सबसे तेज़ — LIVE screens के लिए सबसे अच्छा (true realtime)', 'Sabse tez — LIVE screens ke liye sabse best (true realtime)', 'The fastest — best for LIVE screens (true realtime)'),
  [
    { key: 'url', label: 'Project URL', placeholder: 'https://xxxx.supabase.co', validate: (v) => (/supabase\.co/.test(v) ? null : 'Supabase URL me ".supabase.co" hota hai') , help: L('ऊपर के steps में बताया है — वही पता यहाँ डालो', 'Upar ke steps me bataya hai — wahi pata yahan dalo', 'Shown in the steps above — paste that address here')},
    { key: 'anonKey', label: 'Anon Key', secret: true , help: L('Project की public (anon) key — service_role वाली नहीं', 'Project ki public (anon) key — service_role wali nahi', 'The project’s public (anon) key — not the service_role one')},
  ],
  dbSteps(
    L('supabase.com पर free project बनाओ (Region: Singapore चुनो)।', 'supabase.com par free project banao (Region: Singapore chuno).', 'Create a free project on supabase.com (choose Region: Singapore).'),
    L('यहाँ URL + key भरकर Test दबाओ। Table न बना हो तो Test "fail" नहीं होगा — wizard वहीं पूरा SQL दे देगा; उसे Supabase → SQL Editor में एक बार चलाना है, table `swiftpos_sync` बन जाएगी। URL + anon (publishable) key Settings → API से लो।', 'Yahan URL + key bharkar Test dabao. Table na bana ho to Test "fail" nahi hoga — wizard wahin pura SQL de dega; use Supabase → SQL Editor me ek baar chalana hai, table `swiftpos_sync` ban jayegi. URL + anon (publishable) key Settings → API se lo.', 'Fill the URL + key here and press Test. If the table does not exist yet, the test will not "fail" — the wizard shows the full SQL right there; run it once in Supabase → SQL Editor to create the `swiftpos_sync` table. Get the URL + anon (publishable) key from Settings → API.')));
const dbFirebase = dbPreset('firebase', 'Firebase', 'firebase',
  L('Google का free realtime database', 'Google ka free realtime database', 'Google’s free realtime database'),
  [
    { key: 'projectId', label: 'Project ID' , help: L('ऊपर के steps में बताया है कि Project ID कहाँ दिखता है', 'Upar ke steps me bataya hai ki Project ID kahan dikhta hai', 'The steps above show where the Project ID appears')},
    { key: 'apiKey', label: 'Web API Key', secret: true , help: L('ऊपर के steps में बताया है कि ये key कहाँ मिलेगी', 'Upar ke steps me bataya hai ki ye key kahan milegi', 'The steps above show where to find this key')},
    { key: 'collectionPrefix', label: 'Collection Prefix', defaultValue: 'swiftpos', placeholder: 'swiftpos' , help: L('Collections के नाम की शुरुआत — आमतौर पर swiftpos_ ही रखो', 'Collections ke naam ki shuruaat — aam taur par swiftpos_ hi rakho', 'Prefix for collection names — usually keep swiftpos_')},
  ],
  dbSteps(
    L('console.firebase.google.com पर project बनाओ → Firestore Database शुरू करो।', 'console.firebase.google.com par project banao → Firestore Database shuru karo.', 'Create a project at console.firebase.google.com → start Firestore Database.'),
    L('Project Settings से Project ID और Web API Key लो (Firestore rules में read/write इजाज़त देना — Cloud page पर ready rules हैं)।', 'Project Settings se Project ID aur Web API Key lo (Firestore rules me read/write ijazat dena — Cloud page par ready rules hain).', 'Take the Project ID and Web API Key from Project Settings (allow read/write in Firestore rules — ready rules are on the Cloud page).')));
const dbRest = dbPreset('rest', 'Custom REST Server', 'rest',
  L('अपना server / MySQL / कोई भी — POST /:table वाला simple ठेका', 'Apna server / MySQL / koi bhi — POST /:table wala simple theka', 'Your own server / MySQL / anything — a simple POST /:table contract'),
  [
    { key: 'endpoint', label: 'Base Endpoint', placeholder: 'https://api.mysite.com/sync', validate: urlV , help: L('तुम्हारे अपने server का वो पता जो payment link बनाता है', 'Tumhare apne server ka wo pata jo payment link banata hai', 'Your own server endpoint that creates a payment link')},
    { key: 'token', label: 'Bearer <redacted>', secret: true , help: L('गुप्त token — किसी के साथ share मत करना', 'Gupt token — kisi ke saath share mat karna', 'A secret token — never share it with anyone')},
  ],
  dbSteps(
    L('अपने server पर docs/bridge वाला तैयार bridge चलाओ (Node/PHP दोनों हैं) — MySQL/Postgres भी इसी से जुड़ेंगे।', 'Apne server par docs/bridge wala ready bridge chalao (Node/PHP dono hain) — MySQL/Postgres bhi isi se judenge.', 'Run the ready bridge from docs/bridge on your server (Node/PHP both included) — MySQL/Postgres also connect through it.'),
    L('Bridge का URL यहाँ डालो — table-वाला काम bridge खुद करता है।', 'Bridge ka URL yahan dalo — table-wala kaam bridge khud karta hai.', 'Put the bridge URL here — the bridge handles the tables.')));
const dbMongodb = dbPreset('mongodb', 'MongoDB Atlas', 'mongodb',
  L('Atlas free cluster + Data API — server नहीं चाहिए', 'Atlas free cluster + Data API — server nahi chahiye', 'Atlas free cluster + Data API — no server needed'),
  [
    { key: 'dataApiAppId', label: 'App ID (Data API)', placeholder: 'data-xxxxx' , help: L('Atlas → Data API पेज पर दिखता है (data-xxxxx)', 'Atlas → Data API page par dikhta hai (data-xxxxx)', 'Shown on Atlas → Data API page (data-xxxxx)')},
    { key: 'apiKey', label: 'Data API Key', secret: true , help: L('ऊपर के steps में बताया है कि ये key कहाँ मिलेगी', 'Upar ke steps me bataya hai ki ye key kahan milegi', 'The steps above show where to find this key')},
    { key: 'dataSource', label: 'Cluster Name', placeholder: 'Cluster0' , help: L('Cluster का नाम, जैसे Cluster0', 'Cluster ka naam, jaise Cluster0', 'The cluster name, e.g. Cluster0')},
    { key: 'database', label: 'Database Name', placeholder: 'swiftpos' , help: L('Database का नाम, जैसे swiftpos', 'Database ka naam, jaise swiftpos', 'The database name, e.g. swiftpos')},
  ],
  dbSteps(
    L('mongodb.com/atlas पर free cluster बनाओ → Data API चालू करो।', 'mongodb.com/atlas par free cluster banao → Data API chalu karo.', 'Create a free cluster at mongodb.com/atlas → enable the Data API.'),
    L('App ID, API Key, cluster और database के नाम यहाँ भरो — collection `swiftpos_sync` sync पर खुद बनेगी।', 'App ID, API Key, cluster aur database ke naam yahan bharo — collection `swiftpos_sync` sync par khud banegi.', 'Fill the App ID, API Key, cluster and database names here — the `swiftpos_sync` collection is created on sync.')));
const dbAirtable = dbPreset('airtable', 'Airtable', 'airtable',
  L('Spreadsheet जैसा database', 'Spreadsheet jaisa database', 'A spreadsheet-like database'),
  [
    { key: 'airtableBaseId', label: 'Base ID', placeholder: 'appXXXXXXXXXXXXXX' , help: L('Base खुले हुए URL में appXXXX वाला हिस्सा', 'Base khule hue URL me appXXXX wala hissa', 'The appXXXX part of the open base URL')},
    { key: 'token', label: 'Personal Access Token', secret: true , help: L('गुप्त token — किसी के साथ share मत करना', 'Gupt token — kisi ke saath share mat karna', 'A secret token — never share it with anyone')},
  ],
  dbSteps(
    L('airtable.com पर base बनाओ → उसमें `swiftpos_sync` नाम की table बनाओ (columns: id, table_name, row_id, data, updated_at, device_id)।', 'airtable.com par base banao → usme `swiftpos_sync` naam ki table banao (columns: id, table_name, row_id, data, updated_at, device_id).', 'Create a base on airtable.com → add a table named `swiftpos_sync` (columns: id, table_name, row_id, data, updated_at, device_id).'),
    L('Settings → Developer hub से token बनाओ और Base ID के साथ यहाँ भरो।', 'Settings → Developer hub se token banao aur Base ID ke saath yahan bharo.', 'Create a token in Settings → Developer hub and fill it here with the Base ID.')));
const dbPocketbase = dbPreset('pocketbase', 'PocketBase', 'pocketbase',
  L('एक file वाला अपना server DB — free, self-host', 'Ek file wala apna server DB — free, self-host', 'A single-file self-hosted DB — free'),
  [
    { key: 'url', label: 'PocketBase URL', placeholder: 'https://pb.mysite.com', validate: urlV , help: L('ऊपर के steps में बताया है — वही पता यहाँ डालो', 'Upar ke steps me bataya hai — wahi pata yahan dalo', 'Shown in the steps above — paste that address here')},
    { key: 'token', label: 'Auth Token (optional)', secret: true , help: L('गुप्त token — किसी के साथ share मत करना', 'Gupt token — kisi ke saath share mat karna', 'A secret token — never share it with anyone')},
  ],
  dbSteps(
    L('PocketBase अपने server/VPS पर चलाओ (एक ही file है) — या pocketbase cloud host लो।', 'PocketBase apne server/VPS par chalao (ek hi file hai) — ya koi hosted PocketBase lo.', 'Run PocketBase on your server/VPS (a single file) — or use a hosted PocketBase.'),
    L('Admin panel में `swiftpos_sync` collection बनाओ — fields: key (unique), table_name, row_id, data (JSON), updated_at, device_id, deleted। Rules: सबके लिए open रखो या token वाला user बनाओ।', 'Admin panel me `swiftpos_sync` collection banao — fields: key (unique), table_name, row_id, data (JSON), updated_at, device_id, deleted. Rules: sabke liye open rakho ya token wala user banao.', 'In the admin panel create a `swiftpos_sync` collection — fields: key (unique), table_name, row_id, data (JSON), updated_at, device_id, deleted. Rules: open for all, or create a token user.')));
const dbTurso = dbPreset('turso', 'Turso (libSQL)', 'turso',
  L('Serverless SQLite — free tier बड़ा; table खुद बन जाता है', 'Serverless SQLite — free tier bada; table khud ban jata hai', 'Serverless SQLite — generous free tier; the table creates itself'),
  [
    { key: 'url', label: 'Database URL', placeholder: 'libsql://your-db.turso.io', validate: (v) => (/turso\.io|libsql/.test(v) ? null : 'Turso URL "libsql://…turso.io" jaisa hota hai') , help: L('ऊपर के steps में बताया है — वही पता यहाँ डालो', 'Upar ke steps me bataya hai — wahi pata yahan dalo', 'Shown in the steps above — paste that address here')},
    { key: 'token', label: 'Auth Token', secret: true , help: L('गुप्त token — किसी के साथ share मत करना', 'Gupt token — kisi ke saath share mat karna', 'A secret token — never share it with anyone')},
  ],
  dbSteps(
    L('turso.tech पर free account → database बनाओ।', 'turso.tech par free account → database banao.', 'Free account on turso.tech → create a database.'),
    L('Database के page से URL और "Create Token" से token लो — table sync पर खुद बन जाएगी, कुछ बनाना नहीं है।', 'Database ke page se URL aur "Create Token" se token lo — table sync par khud ban jayegi, kuch banana nahi hai.', 'Take the URL and a token ("Create Token") from the database page — the table is created on sync, nothing to build.')));
const dbUpstash = dbPreset('upstash', 'Upstash Redis', 'upstash',
  L('Serverless Redis — REST से चलता है, server नहीं चाहिए', 'Serverless Redis — REST se chalta hai, server nahi chahiye', 'Serverless Redis — runs over REST, no server needed'),
  [
    { key: 'url', label: 'Redis REST URL', placeholder: 'https://xxxx.upstash.io', validate: urlV , help: L('ऊपर के steps में बताया है — वही पता यहाँ डालो', 'Upar ke steps me bataya hai — wahi pata yahan dalo', 'Shown in the steps above — paste that address here')},
    { key: 'token', label: 'REST Token', secret: true , help: L('गुप्त token — किसी के साथ share मत करना', 'Gupt token — kisi ke saath share mat karna', 'A secret token — never share it with anyone')},
  ],
  dbSteps(
    L('upstash.com पर free Redis database बनाओ।', 'upstash.com par free Redis database banao.', 'Create a free Redis database on upstash.com.'),
    L('Database page के "REST API" हिस्से से URL और token copy करके यहाँ भरो।', 'Database page ke "REST API" hisse se URL aur token copy karke yahan bharo.', 'Copy the URL and token from the "REST API" section of the database page.')));
const dbAppwrite = dbPreset('appwrite', 'Appwrite', 'appwrite',
  L('Open-source backend — cloud या अपना server', 'Open-source backend — cloud ya apna server', 'Open-source backend — cloud or your own server'),
  [
    { key: 'url', label: 'API Endpoint', placeholder: 'https://cloud.appwrite.io/v1', validate: urlV , help: L('ऊपर के steps में बताया है — वही पता यहाँ डालो', 'Upar ke steps me bataya hai — wahi pata yahan dalo', 'Shown in the steps above — paste that address here')},
    { key: 'projectId', label: 'Project ID' , help: L('ऊपर के steps में बताया है कि Project ID कहाँ दिखता है', 'Upar ke steps me bataya hai ki Project ID kahan dikhta hai', 'The steps above show where the Project ID appears')},
    { key: 'apiKey', label: 'API Key', secret: true , help: L('ऊपर के steps में बताया है कि ये key कहाँ मिलेगी', 'Upar ke steps me bataya hai ki ye key kahan milegi', 'The steps above show where to find this key')},
    { key: 'databaseId', label: 'Database ID' , help: L('ऊपर के steps में बताया है कि Database ID कहाँ मिलेगा', 'Upar ke steps me bataya hai ki Database ID kahan milega', 'The steps above show where to find the Database ID')},
    { key: 'collectionId', label: 'Collection ID' , help: L('swiftpos_sync collection की ID', 'swiftpos_sync collection ki ID', 'The ID of the swiftpos_sync collection')},
  ],
  dbSteps(
    L('Appwrite में project → database → `swiftpos_sync` collection बनाओ — attributes: key, table_name, row_id, data (string, size 100000), updated_at (integer), deleted (boolean)।', 'Appwrite me project → database → `swiftpos_sync` collection banao — attributes: key, table_name, row_id, data (string, size 100000), updated_at (integer), deleted (boolean).', 'In Appwrite create project → database → a `swiftpos_sync` collection — attributes: key, table_name, row_id, data (string, size 100000), updated_at (integer), deleted (boolean).'),
    L('API Key बनाओ (documents read/create/update scope) और सारे ID यहाँ भरो।', 'API Key banao (documents read/create/update scope) aur saare ID yahan bharo.', 'Create an API Key (documents read/create/update scopes) and fill all the IDs here.')));
const dbNocodb = dbPreset('nocodb', 'NocoDB', 'nocodb',
  L('Spreadsheet जैसा open-source database', 'Spreadsheet jaisa open-source database', 'A spreadsheet-like open-source database'),
  [
    { key: 'endpoint', label: 'NocoDB URL', placeholder: 'https://app.nocodb.com', validate: urlV , help: L('तुम्हारे अपने server का वो पता जो payment link बनाता है', 'Tumhare apne server ka wo pata jo payment link banata hai', 'Your own server endpoint that creates a payment link')},
    { key: 'token', label: 'API Token (xc-token)', secret: true , help: L('गुप्त token — किसी के साथ share मत करना', 'Gupt token — kisi ke saath share mat karna', 'A secret token — never share it with anyone')},
    { key: 'ncProjectId', label: 'Base / Project ID' , help: L('Base/Project की ID — URL में दिखती है', 'Base/Project ki ID — URL me dikhti hai', 'The base/project ID — visible in the URL')},
    { key: 'tableId', label: 'swiftpos_sync Table ID' , help: L('swiftpos_sync टेबल की संख्या वाली ID', 'swiftpos_sync table ki sankhya wali ID', 'The numeric ID of the swiftpos_sync table')},
  ],
  dbSteps(
    L('NocoDB में base बनाओ → `swiftpos_sync` table बनाओ — columns: key, table_name, row_id, data (LongText), updated_at (number), device_id, deleted।', 'NocoDB me base banao → `swiftpos_sync` table banao — columns: key, table_name, row_id, data (LongText), updated_at (number), device_id, deleted.', 'In NocoDB create a base → a `swiftpos_sync` table — columns: key, table_name, row_id, data (LongText), updated_at (number), device_id, deleted.'),
    L('Profile → API Tokens से token बनाओ; base और table के ID table के URL से मिलेंगे — सब यहाँ भरो।', 'Profile → API Tokens se token banao; base aur table ke ID table ke URL se milenge — sab yahan bharo.', 'Create a token in Profile → API Tokens; base and table IDs are in the table URL — fill everything here.')));
const dbBaserow = dbPreset('baserow', 'Baserow', 'baserow',
  L('Open-source Airtable विकल्प', 'Open-source Airtable vikalp', 'An open-source Airtable alternative'),
  [
    { key: 'endpoint', label: 'Baserow URL', placeholder: 'https://baserow.io', validate: urlV , help: L('तुम्हारे अपने server का वो पता जो payment link बनाता है', 'Tumhare apne server ka wo pata jo payment link banata hai', 'Your own server endpoint that creates a payment link')},
    { key: 'token', label: 'Database Token', secret: true , help: L('गुप्त token — किसी के साथ share मत करना', 'Gupt token — kisi ke saath share mat karna', 'A secret token — never share it with anyone')},
    { key: 'tableId', label: 'swiftpos_sync Table ID' , help: L('swiftpos_sync टेबल की संख्या वाली ID', 'swiftpos_sync table ki sankhya wali ID', 'The numeric ID of the swiftpos_sync table')},
  ],
  dbSteps(
    L('Baserow में `swiftpos_sync` table बनाओ — fields: key, table_name, row_id, data (long text), updated_at (number), device_id, deleted (checkbox)।', 'Baserow me `swiftpos_sync` table banao — fields: key, table_name, row_id, data (long text), updated_at (number), device_id, deleted (checkbox).', 'In Baserow create a `swiftpos_sync` table — fields: key, table_name, row_id, data (long text), updated_at (number), device_id, deleted (checkbox).'),
    L('Table की Settings → Database tokens से token बनाओ; table ID table के URL में होता है — दोनों यहाँ भरो।', 'Table ki Settings → Database tokens se token banao; table ID table ke URL me hota hai — dono yahan bharo.', 'Create a token in Table Settings → Database tokens; the table ID is in the table URL — fill both here.')));

const dbBridge = (id: string, name: string, brand: string, tagline: LText, steps: LText[]): IntegrationDef => ({
  id, name, brand, category: 'Database', mode: 'bridge', tagline, costLabel: 'Free + Paid', timeLabel: '~10 minute (bridge ke saath)',
  fields: [...bridgeFields], setupSteps: steps,
  unlocks: [L('Cloud sync bridge के ज़रिए इसी database पर', 'Cloud sync bridge ke zariye isi database par', 'Cloud sync on this database via the bridge')],
  test: bridgeTest,
  apply: (cfg) => { useCloud.getState().setCfg({ provider: 'rest', endpoint: cfg.bridgeUrl, token: cfg.bridgeToken } as Partial<CloudConfig>); return 'Cloud sync bridge par set ho gaya — Cloud page se "Sync ON" kijiye'; },
});
const dbNeon = dbBridge('db-neon', 'Neon (Postgres)', 'neon',
  L('Serverless Postgres — browser से सीधा नहीं जुड़ता, bridge लगेगा', 'Serverless Postgres — browser se seedha nahi judta, bridge lagega', 'Serverless Postgres — cannot connect from a browser directly, a bridge is needed'),
  [
    L('सच बात: Neon/Postgres से browser सीधा बात नहीं कर सकता (उनका protocol browser के लिए नहीं है) — बीच में छोटा bridge server लगेगा।', 'Sach baat: Neon/Postgres se browser seedha baat nahi kar sakta — beech me chhota bridge server lagega.', 'The truth: browsers cannot talk to Neon/Postgres directly (their protocol is not for browsers) — a small bridge server sits in between.'),
    L('Neon में database बनाओ → docs/bridge का PHP/Node bridge अपने server पर चलाओ और उसे Neon की connection string दो।', 'Neon me database banao → docs/bridge ka PHP/Node bridge apne server par chalao aur use Neon ki connection string do.', 'Create a database in Neon → run the PHP/Node bridge from docs/bridge on your server and give it Neon’s connection string.'),
    L('Bridge का URL यहाँ डालकर Test दबाओ — pass होते ही sync bridge पर set हो जाएगा।', 'Bridge ka URL yahan dalkar Test dabao — pass hote hi sync bridge par set ho jayega.', 'Enter the bridge URL here and press Test — once it passes, sync is set to the bridge.'),
  ]);
const dbPlanetscale = dbBridge('db-planetscale', 'PlanetScale (MySQL)', 'planetscale',
  L('Serverless MySQL — browser से सीधा नहीं जुड़ता, bridge लगेगा', 'Serverless MySQL — browser se seedha nahi judta, bridge lagega', 'Serverless MySQL — cannot connect from a browser directly, a bridge is needed'),
  [
    L('सच बात: MySQL से browser सीधा बात नहीं कर सकता — छोटा bridge server लगेगा।', 'Sach baat: MySQL se browser seedha baat nahi kar sakta — chhota bridge server lagega.', 'The truth: browsers cannot talk to MySQL directly — a small bridge server is needed.'),
    L('PlanetScale में database बनाओ → docs/bridge का bridge अपने server पर चलाकर उसे MySQL connection दो।', 'PlanetScale me database banao → docs/bridge ka bridge apne server par chalakar use MySQL connection do.', 'Create a database in PlanetScale → run the bridge from docs/bridge on your server with the MySQL connection.'),
    L('Bridge का URL यहाँ डालकर Test दबाओ।', 'Bridge ka URL yahan dalkar Test dabao.', 'Enter the bridge URL here and press Test.'),
  ]);

/* ================================================================ REGISTRY */
export const INTEGRATIONS: IntegrationDef[] = [
  razorpay, stripe, cashfree, paypal, payu, phonepe, paytm, custompay,
  whatsapp, sms, laaffic, email,
  telegram, ntfy, discord, slack, webhook,
  gdrive, sheets, gcal, gemini, openai,
  printnode, shiprocket, gsp,
  dbSupabase, dbFirebase, dbRest, dbMongodb, dbAirtable, dbPocketbase, dbTurso, dbUpstash, dbAppwrite, dbNocodb, dbBaserow, dbNeon, dbPlanetscale,
];
export const integrationById = (id: string) => INTEGRATIONS.find((d) => d.id === id);
export const MODE_LABEL: Record<IntegrationMode, LText> = {
  full: L('सीधा जुड़ता है', 'Seedha judta hai', 'Direct'),
  bridge: L('Bridge server चाहिए', 'Bridge server chahiye', 'Needs a bridge server'),
  webhook: L('Webhook', 'Webhook', 'Webhook'),
  db: L('Database', 'Database', 'Database'),
};
