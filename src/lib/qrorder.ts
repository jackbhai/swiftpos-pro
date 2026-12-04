/** Table QR ordering (Phase I + RMS) — imandari wala design:
 * QR me dukaan ke shared-DB ki PUBLIC config (Supabase anon key /
 * Firebase web key — ye keys design se hi public hoti hain) + table
 * number hota hai. Customer ka phone menu snapshot padhta hai
 * (`qrMenu` table, jo dukaan Tables se publish karti hai)
 * aur order `liveOrders` table me daalta hai — wahi feed jo
 * kitchen/counter screens padhti hain. Guest page poori tarah band hai:
 * wo sirf menu padhta hai, apna order daalta hai aur SIRF apne order
 * (uski id se) ki haalat padhta hai — dusri table/order/setting tak
 * uski koi pahunch nahi. DB na juda ho to order page saaf kehta hai
 * "ye dukaan abhi QR order nahi leti". */
import {
  getAdapter, sbGuestPublishMenu, sbGuestFetchMenu, sbGuestSubmitOrder, sbGuestFetchOrder,
  sbGuestPullFeedback, sbGuestInsertRow, sbGuestOrdersHealth, sbGuestPullOrders, sbGuestPullCalls, sbGuestUpdateCall,
  type CloudConfig,
} from '@/lib/cloud/providers';
import { guestOrderExpired, type GuestCall } from '@/lib/guestbill';
import type { LiveOrder, Product } from '@/db/types';
import type { CategoryHours, GuestPayOptions } from '@/lib/rms';

export const QR_MENU_TABLE = 'qrMenu';
export const LIVE_ORDERS_TABLE = 'liveOrders';
export const QR_FEEDBACK_TABLE = 'qrFeedback';

export interface QrMenuItem {
  id: string; name: string; price: number; category: string; unit: string;
  image?: string; station?: string;
  /** Asal GST rate (%) — guest bill ka hisaab isi se banta hai
   * (POS ke computeTotals se). Purane snapshot me na ho to 0. */
  gstRate?: number;
  foodType?: 'veg' | 'nonveg' | 'egg'; spiceLevel?: number; prepMins?: number;
  chefSpecial?: boolean; soldOut?: boolean; comboNote?: string;
  variants?: { name: string; price: number }[];
  addons?: { id: string; name: string; price: number }[];
}
export interface QrMenuSnapshot {
  id: string; ts: number; shop: string; items: QrMenuItem[];
  /** Owner ke asal payment options — guest ko sirf yahi dikhte hain. */
  pay?: GuestPayOptions;
  /** Category ke khulne ke samay (menu hours) — band category se order nahi. */
  hours?: CategoryHours[];
  /** Publish Centre: har publish par badhta hua version number. */
  version?: number;
  /** Dukaan ka apna code (slug) — guest link ke s= me yahi jata hai. */
  slug?: string;
  /** Guest header ki pehchan: pata, phone, khulne ka samay, tagline. */
  address?: string; phone?: string; openHours?: string; tagline?: string;
  /** Bill ke liye: keemat GST-samet hai ya alag se judta hai (dukaan
   * ki asal setting) + dukaan ka GSTIN (bill par dikhane ke liye). */
  taxInclusive?: boolean; gstin?: string;
}

export interface QrShopInfo {
  pay?: GuestPayOptions; hours?: CategoryHours[];
  slug?: string; version?: number;
  address?: string; phone?: string; openHours?: string; tagline?: string;
  taxInclusive?: boolean; gstin?: string;
}

export function menuSnapshot(products: Product[], shop: string, now = Date.now(),
  extra?: QrShopInfo): QrMenuSnapshot {
  return {
    id: 'menu', ts: now, shop, pay: extra?.pay, hours: extra?.hours?.length ? extra.hours : undefined,
    version: extra?.version, slug: extra?.slug || undefined,
    taxInclusive: extra?.taxInclusive, gstin: extra?.gstin || undefined,
    address: extra?.address || undefined, phone: extra?.phone || undefined,
    openHours: extra?.openHours || undefined, tagline: extra?.tagline || undefined,
    items: products
      .filter((p) => p.active !== false)
      .map((p) => ({
        id: p.id, name: p.name, price: p.price, category: p.category || 'Menu', unit: p.unit || 'pc',
        gstRate: typeof p.gst === 'number' ? p.gst : undefined,
        image: p.image || undefined, station: (p as any).station || undefined,
        foodType: p.foodType, spiceLevel: p.spiceLevel, prepMins: p.prepMins,
        chefSpecial: p.chefSpecial || undefined, soldOut: p.soldOut || undefined, comboNote: p.comboNote || undefined,
        variants: p.variants?.length ? p.variants.map((v) => ({ name: v.name, price: v.price })) : undefined,
        addons: p.addons?.length ? p.addons.map((a) => ({ id: a.id, name: a.name, price: a.price })) : undefined,
      })),
  };
}

export interface FoodTypeCounts { all: number; veg: number; nonveg: number; egg: number; untyped: number }

/** Guest filter ki ginati — item ke asal foodType data se. Jis item ka
 * type set hi nahi wo sirf 'all' me gina jata hai; uske liye koi type
 * gadha nahi jata (jhootha chinh/filter imaandari ke khilaf hai). */
export function foodTypeCounts(items: { foodType?: string }[]): FoodTypeCounts {
  const c: FoodTypeCounts = { all: items.length, veg: 0, nonveg: 0, egg: 0, untyped: 0 };
  for (const i of items) {
    if (i.foodType === 'veg') c.veg++;
    else if (i.foodType === 'nonveg') c.nonveg++;
    else if (i.foodType === 'egg') c.egg++;
    else c.untyped++;
  }
  return c;
}

/** Bina type wale items ki ginati — Publish Centre ki chetaavni ke liye. */
export function countUntypedItems(items: { foodType?: string }[]): number {
  return items.reduce((n, i) => n + (i.foodType === 'veg' || i.foodType === 'nonveg' || i.foodType === 'egg' ? 0 : 1), 0);
}

/* QR payload: provider config ka patla hissa (sirf public keys).
 * `sys` = dukaan ka business system (restaurant/kirana…) — screen
 * pairing ke liye lazmi hai: dusre device ki live screens (stations,
 * titles) isi system ke hisaab se banti hain. Guest menu ko iski
 * zaroorat nahi (wo snapshot padhta hai), par bandhna haanirahit hai.
 * Purane QR (bina sys ke) bhi chalte rehte hain.
 * SURAKSHA: dukaan ka gupt shopToken (Supabase RLS ki chaabi) is
 * payload me DEFAULT roop se KABHI nahi jata — guest QR scan karne
 * wale ke haath wo lagna hi nahi chahiye. Sirf PAIRING link
 * (bharosemand dusri screen) ke liye `trusted: true` par `st`
 * bandhta hai — pairing aur guest ke link jaanboojh kar alag hain. */
export function encodeQrCfg(cfg: CloudConfig, shop: string, systemId?: string, opts?: { trusted?: boolean }): string {
  const slim = {
    p: cfg.provider, url: cfg.url, k: cfg.anonKey, pid: cfg.projectId, ak: cfg.apiKey,
    ep: cfg.endpoint, tk: cfg.token, cp: cfg.collectionPrefix, shop,
    sys: systemId || undefined,
    st: opts?.trusted ? cfg.shopToken || undefined : undefined,
    sct: opts?.trusted ? cfg.screenToken || undefined : undefined,
  };
  return btoa(unescape(encodeURIComponent(JSON.stringify(slim))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeQrCfg(s: string | null | undefined): { cfg: CloudConfig; shop: string; systemId?: string } | null {
  if (!s) return null;
  try {
    const slim = JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
    if (!slim.p || slim.p === 'none') return null;
    return {
      shop: slim.shop || 'Shop',
      systemId: slim.sys || undefined,
      cfg: {
        provider: slim.p, url: slim.url, anonKey: slim.k, projectId: slim.pid, apiKey: slim.ak,
        endpoint: slim.ep, token: slim.tk, collectionPrefix: slim.cp || 'swiftpos',
        // shopToken sirf pairing (trusted) link se ata hai; guest
        // link me ye hota hi nahi (upar encode dekho).
        shopToken: slim.st || undefined,
        screenToken: slim.sct || undefined,
      } as CloudConfig,
    };
  } catch { return null; }
}

export function qrOrderUrl(baseUrl: string, tableLabel: string, cfgParam: string): string {
  return `${baseUrl.split('#')[0]}#/order?t=${encodeURIComponent(tableLabel)}&cfg=${cfgParam}`;
}

/** Samanya guest-menu URL (bina table bandhe) — Menu page ke QR ka
 * DEFAULT yahi hai. Hamesha band guest page (#/order) par jata hai;
 * app ka root/POS shell kabhi iska default nahi banta. cfgParam ho to
 * published menu snapshot wala config saath jata hai, na ho to bhi
 * route guest page hi rehta hai (wahan imandaar band sandesh dikhta
 * hai, POS nahi khulta). */
export function guestMenuUrl(baseUrl: string, cfgParam?: string): string {
  const base = baseUrl.split('#')[0];
  return cfgParam ? `${base}#/order?cfg=${cfgParam}` : `${base}#/order`;
}

/** Table-bandha guest URL — cfg ho to pura qrOrderUrl, na ho to bhi
 * table bandha hua guest route hi (POS kabhi nahi). */
export function tableGuestUrl(baseUrl: string, tableLabel: string, cfgParam?: string): string {
  if (cfgParam) return qrOrderUrl(baseUrl, tableLabel, cfgParam);
  return `${baseUrl.split('#')[0]}#/order?t=${encodeURIComponent(tableLabel)}`;
}

export async function publishMenuSnapshot(cfg: CloudConfig, snap: QrMenuSnapshot): Promise<boolean> {
  // Supabase: nayi BAND guest table (likhna sirf shop-token se).
  // Table na bani ho (purana setup) to 404 par purana rasta —
  // migration ke dauraan publish ruke nahi.
  if (cfg.provider === 'supabase') {
    const r = await sbGuestPublishMenu(cfg, snap);
    if (r.ok) return true;
    if (r.status !== 404) return false;
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, QR_MENU_TABLE, [snap]);
  return res.ok;
}

export async function fetchMenuSnapshot(cfg: CloudConfig): Promise<QrMenuSnapshot | null> {
  // Supabase: guest sirf band guest table se padhta hai (sync table
  // ab token ke bina band hai — guest ke paas token hota hi nahi).
  if (cfg.provider === 'supabase') {
    const snap = await sbGuestFetchMenu(cfg).catch(() => null);
    if (snap) return snap as QrMenuSnapshot;
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return null;
  const res = await ad.pull(cfg, QR_MENU_TABLE, 0);
  if (!res.ok) return null;
  return (res.rows.find((r: any) => r?.id === 'menu') as QrMenuSnapshot) ?? null;
}

/** Guest order bhejna — PUSH KE BAAD READ-BACK PUSHTI ke saath.
 * Sirf "request gaya" par "Order mil gaya" kehna nakli safalta hai
 * (Dec 2026 asal fail: guest ko success dikha, order POS ko mila hi
 * nahi — wajah jo bhi ho, guest ko sach pata hona chahiye). Isliye
 * push ke baad order ko DB se padh kar pusht kiya jata hai; pushti
 * na mile to false — page imaandaar error dikhayega, jhoothi
 * "mil gaya" kabhi nahi. Dobara koshish par WAHI order (wahi id)
 * bhejna — upsert hai, dohra order nahi banta. */
/* Guest order ki VALIDATION (Master Prompt, Dec 2026): guest ka
 * bheja order bharosemand nahi — POS par aane se pehle ye seemayein:
 * qty > 0 aur per-item max, kul lines ki max ginati, poore payload
 * ka size, aur dukaan (slug) ka mel. Invalid order submit hi nahi
 * hota; POS taraf bhi slug-mel na khane wala order board par nahi
 * aata (engine dekho). Keemat ka bharosa isse alag hai — wo POS
 * catalog se dobara lagti hai (repriceQrOrder). */
export const QR_ORDER_LIMITS = { maxLines: 50, maxQtyPerLine: 99, maxPayloadChars: 32768 } as const;

export function validateQrOrder(lo: LiveOrder, expectedSlug?: string): string | null {
  if (!lo || lo.channel !== 'qr') return 'not-qr-order';
  if (!lo.guestToken) return 'no-order-token';
  const lines = lo.lines || [];
  if (lines.length < 1) return 'empty-order';
  if (lines.length > QR_ORDER_LIMITS.maxLines) return 'too-many-lines';
  for (const l of lines) {
    if (!l.productId || !l.name) return 'bad-line';
    if (!Number.isFinite(l.qty) || l.qty <= 0 || l.qty > QR_ORDER_LIMITS.maxQtyPerLine) return 'bad-qty';
    if (!Number.isFinite(l.price) || l.price < 0) return 'bad-price';
  }
  if (JSON.stringify(lo).length > QR_ORDER_LIMITS.maxPayloadChars) return 'payload-too-big';
  const slug = (lo.meta as any)?.slug;
  if (expectedSlug && slug && slug !== expectedSlug) return 'shop-mismatch';
  return null;
}

export async function submitQrOrder(cfg: CloudConfig, lo: LiveOrder, verifyAttempts = 4, expectedSlug?: string): Promise<boolean> {
  // Validation fail = order jayega hi nahi (network par bhi nahi).
  if (validateQrOrder(lo, expectedSlug)) return false;
  // Supabase: band guest-orders table (anon sirf INSERT; read-back
  // apne order-token se). Table na ho (purana setup) to purana rasta.
  if (cfg.provider === 'supabase' && lo.guestToken) {
    const r = await sbGuestSubmitOrder(cfg, lo, lo.guestToken);
    if (r.ok) {
      for (let i = 0; i < verifyAttempts; i++) {
        const back = await sbGuestFetchOrder(cfg, lo.id, lo.guestToken).catch(() => null);
        if (back) return true;
        if (i < verifyAttempts - 1) await new Promise((res) => setTimeout(res, 1200));
      }
      return false;
    }
    if (r.status !== 404) return false;
    // 404 = nayi table abhi nahi bani — neeche purana rasta.
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, LIVE_ORDERS_TABLE, [lo]);
  if (!res.ok) return false;
  for (let i = 0; i < verifyAttempts; i++) {
    const back = await fetchOwnOrder(cfg, lo.id).catch(() => null);
    if (back) return true;
    if (i < verifyAttempts - 1) await new Promise((r) => setTimeout(r, 1200));
  }
  return false;
}

export interface GuestOrderHealth { ok: boolean; count: number; latestTs: number; checkedAt: number }

/** POS taraf ki sehat-patti: dukaan ke APNE database me asal me
 * kitne guest (QR) orders pade hain. Guest ko "mil gaya" dikha par
 * yahan 0 hai to bandish turant dikh jati hai (galat project/QR,
 * policy, kuch bhi) — chhupi nahi rehti. */
export async function fetchGuestOrderHealth(cfg: CloudConfig): Promise<GuestOrderHealth> {
  const checkedAt = Date.now();
  // Supabase: ginati band guest-orders table se (shop-token wali
  // POS cfg se hi chalti hai — ye function POS taraf ka hai).
  if (cfg.provider === 'supabase') {
    const h = await sbGuestOrdersHealth(cfg).catch(() => null);
    if (h) return { ok: true, count: h.count, latestTs: h.latestTs, checkedAt };
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return { ok: false, count: 0, latestTs: 0, checkedAt };
  try {
    const res = await ad.pull(cfg, LIVE_ORDERS_TABLE, 0);
    if (!res.ok) return { ok: false, count: 0, latestTs: 0, checkedAt };
    const guest = res.rows.filter((r: any) => typeof r?.id === 'string' && r.id.startsWith('qr_'));
    return {
      ok: true, count: guest.length,
      latestTs: guest.reduce((m: number, r: any) => Math.max(m, r?.ts || 0), 0),
      checkedAt,
    };
  } catch { return { ok: false, count: 0, latestTs: 0, checkedAt }; }
}

/** Guest SIRF apna order padhta hai — Supabase par uski chaabi
 * per-order gupt token hai (RLS wahi row kholti hai); dusre ke
 * order ki id ghusane par bhi jawab khaali ayega. Purane raste
 * (baaki providers) par id se hi padha jata hai. */
export async function fetchOwnOrder(cfg: CloudConfig, orderId: string, guestToken?: string): Promise<LiveOrder | null> {
  if (!orderId) return null;
  let found: LiveOrder | null = null;
  if (cfg.provider === 'supabase' && guestToken) {
    const o = await sbGuestFetchOrder(cfg, orderId, guestToken).catch(() => null);
    if (o) found = o as LiveOrder;
    // Token wala order na mile — purani (bina-token) row ho sakti
    // hai migration ke dauraan; neeche ka purana rasta aakhri koshish.
  }
  if (!found) {
    const ad = getAdapter(cfg.provider);
    if (!ad) return null;
    const res = await ad.pull(cfg, LIVE_ORDERS_TABLE, 0);
    if (!res.ok) return null;
    found = (res.rows.find((r: any) => r?.id === orderId) as LiveOrder) ?? null;
  }
  // Table-token expiry: bill banne ke baad grace samay khatm ho to
  // token band — guest ko ab ye order nahi khulega (POS par asal
  // record hamesha rehta hai; bandish sirf guest ke token ki hai).
  if (found && guestOrderExpired(found)) return null;
  return found;
}

export interface QrGuestPick { item: QrMenuItem; qty: number; variantName?: string; addons?: { name: string; price: number }[] }
export function qrLineUnitPrice(pick: QrGuestPick): number {
  const variant = pick.item.variants?.find((v) => v.name === pick.variantName);
  const base = variant ? variant.price : pick.item.price;
  return base + (pick.addons ?? []).reduce((t, a) => t + a.price, 0);
}

export function buildQrLiveOrder(args: {
  tableLabel: string; name?: string; phone?: string; payChoice?: string;
  items: QrGuestPick[]; now?: number;
}): LiveOrder {
  const now = args.now ?? Date.now();
  const lines = args.items.map((pick) => ({
    productId: pick.item.id,
    name: pick.variantName ? `${pick.item.name} (${pick.variantName})` : pick.item.name,
    qty: pick.qty, unit: pick.item.unit, station: pick.item.station || 'Kitchen', status: 'new' as const,
    addons: pick.addons?.length ? pick.addons.map((a) => a.name) : undefined,
    // Har dish ke saath uska chinh (veg/non-veg/egg) aur asal unit
    // keemat — counter card aur chef screen yahi dikhate hain.
    foodType: pick.item.foodType,
    price: qrLineUnitPrice(pick),
  }));
  return {
    id: `qr_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    // Per-order gupt token — guest apna order isi se padhta hai
    // (Supabase RLS). Bina iske usi order ki haalat bhi nahi khulti.
    guestToken: Array.from({ length: 18 }, () => Math.random().toString(36).slice(2, 3)).join(''),
    orderNo: `QR-${now.toString(36).toUpperCase().slice(-6)}`,
    ts: now, updatedAt: now, channel: 'qr', status: 'new',
    lines, total: args.items.reduce((t, pick) => t + qrLineUnitPrice(pick) * pick.qty, 0),
    customerName: args.name || undefined, phone: args.phone || undefined,
    tableLabel: args.tableLabel,
    meta: args.payChoice ? { payChoice: args.payChoice } : undefined,
    // Payment ki dhara order se alag: UPI/online chuna = paisa bheja
    // hone ka dawa, pushti counter karega ('claimed'); counter-cash
    // = abhi baki ('due'). kotAt jaanboojh kar NAHI lagaya — order
    // pehle sirf counter par jayega, chef ko counter bhejega.
    payState: args.payChoice === 'upi' || args.payChoice === 'online' ? 'claimed' : 'due',
    payMethod: args.payChoice === 'upi' ? 'UPI' : args.payChoice === 'online' ? 'Online' : 'Counter cash',
  };
}

/* =====================================================================
 * Publish Centre — slug, version, badlav ki pehchan, registry, ginati
 * ===================================================================== */

/** Dukaan ke naam se yaadgar chhota code. Sirf a-z, 0-9 aur '-';
 * 3–24 akshar. Har dukaan ka guest link isi code se pehchana jata hai. */
export function slugifyShopName(name: string): string {
  const s = (name || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24).replace(/-+$/g, '');
  return s.length >= 3 ? s : (s ? `${s}-shop`.slice(0, 24) : 'my-shop');
}

export const isValidSlug = (s: string): boolean => /^[a-z0-9][a-z0-9-]{2,23}$/.test(s) && !s.endsWith('-');

/** Dukaan ka asal slug: owner ka chuna hua, warna naam se auto. */
export const shopSlug = (custom: string | undefined, shopName: string): string =>
  (custom && isValidSlug(custom)) ? custom : slugifyShopName(shopName);

/** Chhota sthir hash (FNV-1a) — menu ki pehchan ke liye. */
export function fnvHash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** Menu ki pehchan: jo kuch guest ko dikhta hai (item, keemat, sold-out,
 * variants, addons, pay options, hours, dukaan ki jaankari) — inme se
 * kuch bhi badle to hash badlega. Publish ke baad ka badlav yahi pakda
 * jata hai. */
export function menuFingerprint(snap: QrMenuSnapshot): string {
  const items = snap.items.map((i) => [
    i.id, i.name, i.price, i.category, i.soldOut ? 1 : 0,
    (i.variants ?? []).map((v) => `${v.name}:${v.price}`).join(','),
    (i.addons ?? []).map((a) => `${a.name}:${a.price}`).join(','),
    i.chefSpecial ? 1 : 0, i.foodType ?? '', i.gstRate ?? '',
  ].join('|')).join(';');
  return fnvHash([snap.shop, snap.slug ?? '', snap.address ?? '', snap.phone ?? '', snap.openHours ?? '',
    snap.taxInclusive ? 'inc' : 'exc', snap.gstin ?? '',
    JSON.stringify(snap.pay ?? {}), JSON.stringify(snap.hours ?? []), items].join('#'));
}

/** Slug wala guest URL — dikhne me saaf: #/order?s=<code>[&t=<table>]&cfg=…
 * Pehchan (cfg) peeche bandhi rehti hai; purane bina-s wale QR bhi
 * chalte rahte hain (guest page s ko optional rakhta hai). */
/* Naya guest link: ALAG standalone menu page (menu.html) — us page
 * ke bundle me sirf guest menu + order ka code hai, POS ka code hai
 * hi nahi, isliye URL ghuma-phira kar bhi wahan POS mil hi nahi
 * sakta. Purane #/order wale QR bhi chalte rehte hain (wo rasta app
 * me barkarar hai) — naye QR ab is naye page ke bante hain. */
/* =====================================================================
 * PLATFORM GUEST SITE (Phase 4) — guest menu ab POS app se ALAG site
 * par hai (alag repo/deployment/origin: jackbhai/swiftpos-guest).
 * Saari dukaanon ke liye EK hi common site — owner ko koi repo, site,
 * hosting ya signup nahi banana; Publish Centre ka ek click menu wahan
 * ke liye taiyaar kar deta hai (asal publish dukaan ke apne DB me hota
 * hai, site sirf use padhti hai).
 *
 * Link ka roop: <site>/<slug>/table-6?cfg=… — slug dikhai ka pata hai,
 * asal pehchan cfg me bandhi hai (customer ko dikhti nahi). Slug-ONLY
 * link (bina cfg) tabhi mumkin hai jab licence-server par registry
 * bane (slug → dukaan ka DB pata) — wo is pass ka hissa NAHI hai
 * (spec me "baad ka kadam"), isliye yahan uska jhootha dawa nahi.
 * Site ka 404.html path-wale link ko query roop me badal deta hai
 * (GitHub Pages par SPA ka jaana-maana jugaad).
 * ===================================================================== */
export const GUEST_SITE_BASE = 'https://jackbhai.github.io/swiftpos-guest/';

/** Table label ko path hisse me badlo: "Table 6" → "table-6". */
export function tablePathPart(tableLabel: string): string {
  const s = (tableLabel || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'table';
}
/** Path hisse se table label wapas: "table-6" → "Table 6". */
export function tableLabelFromPath(part: string): string {
  const s = (part || '').replace(/-/g, ' ').trim();
  return s ? s.replace(/\b\w/g, (c) => c.toUpperCase()) : '';
}

/** Platform site ka guest URL — slug path me, pehchan cfg me. */
export function platformGuestUrl(slug: string, cfgParam?: string, tableLabel?: string, base = GUEST_SITE_BASE): string {
  const b = base.replace(/\/?$/, '/');
  const path = tableLabel ? `${slug}/${tablePathPart(tableLabel)}` : slug;
  return cfgParam ? `${b}${path}?cfg=${cfgParam}` : `${b}${path}`;
}

export function shopGuestUrl(baseUrl: string, slug: string, cfgParam?: string, tableLabel?: string): string {
  const base = baseUrl.split('#')[0];
  const q = new URLSearchParams();
  if (slug) q.set('s', slug);
  if (tableLabel) q.set('t', tableLabel);
  if (cfgParam) q.set('cfg', cfgParam);
  const qs = q.toString();
  return qs ? `${base}menu.html?${qs}` : `${base}menu.html`;
}

/* ---------- Slug registry (dukaan ke apne DB me) ---------- */
export const QR_SHOP_TABLE = 'qrShop';
export interface QrShopRegistry { id: string; slug: string; shop: string; ts: number }

/** Publish ke samay dukaan apna slug apne DB me darj karti hai — taaki
 * uplabdhata ki jaanch usi DB ke hisaab se ho sake. */
export async function publishShopRegistry(cfg: CloudConfig, slug: string, shop: string): Promise<boolean> {
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const row: QrShopRegistry = { id: 'registry', slug, shop, ts: Date.now() };
  const res = await ad.push(cfg, QR_SHOP_TABLE, [row]);
  return res.ok;
}

export async function fetchShopRegistry(cfg: CloudConfig): Promise<QrShopRegistry | null> {
  const ad = getAdapter(cfg.provider);
  if (!ad) return null;
  const res = await ad.pull(cfg, QR_SHOP_TABLE, 0);
  if (!res.ok) return null;
  return (res.rows.find((r: any) => r?.id === 'registry') as QrShopRegistry) ?? null;
}

/** Slug uplabdh hai ya nahi — jaanch DUKAAN KE APNE DB se: registry me
 * yahi slug kisi AUR dukaan-naam ke saath darj ho to liya hua hai.
 * DB na mile to 'unknown' (jhootha dawa nahi). */
export async function checkSlugAvailable(cfg: CloudConfig, slug: string, myShop: string):
  Promise<'free' | 'taken' | 'mine' | 'unknown'> {
  const reg = await fetchShopRegistry(cfg);
  if (!reg) {
    // Registry na ho to publish hue menu ka slug bhi dekho
    const snap = await fetchMenuSnapshot(cfg);
    if (snap?.slug) return snap.slug === slug ? (snap.shop === myShop ? 'mine' : 'taken') : 'free';
    return 'unknown';
  }
  if (reg.slug !== slug) return 'free';
  return reg.shop === myShop ? 'mine' : 'taken';
}

/* ---------- QR ginati (analytics) ---------- */
export const QR_STATS_TABLE = 'qrStats';
export interface QrStatEvent { id: string; ts: number; kind: 'view' }

/** Guest ne menu khola — ek halki ginati wali row. Fire-and-forget:
 * ginati kabhi guest ke order ko nahi rokti. */
export async function recordQrView(cfg: CloudConfig): Promise<void> {
  try {
    const ev: QrStatEvent = { id: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, ts: Date.now(), kind: 'view' };
    if (cfg.provider === 'supabase') {
      const r = await sbGuestInsertRow(cfg, 'swiftpos_guest_views', { id: ev.id, data: ev, updated_at: ev.ts });
      if (r.ok || r.status !== 404) return;
      // 404 = nayi table nahi bani — purana rasta neeche.
    }
    const ad = getAdapter(cfg.provider);
    if (!ad) return;
    await ad.push(cfg, QR_STATS_TABLE, [ev]);
  } catch { /* ginati optional hai */ }
}

export interface QrStats { views: number; orders: number; totalOrders: number }

/** Owner ke liye ginati: `since` ke baad ke menu-view + QR order.
 * Order liveOrders se gine jate hain (channel 'qr' wale hi). */
export async function fetchQrStats(cfg: CloudConfig, since: number): Promise<QrStats> {
  const out: QrStats = { views: 0, orders: 0, totalOrders: 0 };
  // Supabase: orders band guest-orders table se gino (POS ke
  // shop-token wali cfg se). Views purane raste par bhi mil sakte
  // hain — dono ka yog imaandaari se (nayi table na ho to 0).
  if (cfg.provider === 'supabase') {
    const rows = await sbGuestPullOrders(cfg, 0).catch(() => [] as any[]);
    const qr = rows.filter((r: any) => r && isQrOrderRow(r));
    out.totalOrders = qr.length;
    out.orders = qr.filter((r: any) => Number(r.ts) >= since).length;
    if (qr.length || out.totalOrders) {
      const ad = getAdapter(cfg.provider);
      if (ad) {
        const v = await ad.pull(cfg, QR_STATS_TABLE, 0);
        if (v.ok) out.views = v.rows.filter((r: any) => r?.kind === 'view' && Number(r.ts) >= since).length;
      }
      return out;
    }
    // Guest-orders table khaali/nahi bani — purana rasta neeche.
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return out;
  const v = await ad.pull(cfg, QR_STATS_TABLE, 0);
  if (v.ok) out.views = v.rows.filter((r: any) => r?.kind === 'view' && Number(r.ts) >= since).length;
  const o = await ad.pull(cfg, LIVE_ORDERS_TABLE, 0);
  if (o.ok) {
    const qr = o.rows.filter((r: any) => r && isQrOrderRow(r));
    out.totalOrders = qr.length;
    out.orders = qr.filter((r: any) => Number(r.ts) >= since).length;
  }
  return out;
}

const isQrOrderRow = (r: any): boolean =>
  typeof r?.id === 'string' && r.id.startsWith('qr_') && r.channel === 'qr';

/* ---------- Bina-DB wala "sirf dekhne ka" menu link ---------- */
/** Link ke andar sama sakne ki had (aksharon me). Isse bada menu link
 * me nahi samaata — wahan DB lazmi hai, saaf kaha jayega. */
export const MENU_LINK_MAX = 7000;

export interface QrMenuLinkItem { id: string; name: string; price: number; category: string; unit: string; foodType?: string; soldOut?: boolean; variants?: { name: string; price: number }[] }

/** Chhote menu ko link ke andar band karo (view-only). Bina DB ke bhi
 * customer menu dekh sakta hai — order ke liye DB chahiye, wo guest
 * page saaf kehta hai. */
export function encodeMenuLink(snap: QrMenuSnapshot): string {
  const slim = {
    shop: snap.shop, slug: snap.slug, address: snap.address, phone: snap.phone,
    openHours: snap.openHours, tagline: snap.tagline,
    items: snap.items.map((i) => ({
      id: i.id, name: i.name, price: i.price, category: i.category, unit: i.unit,
      foodType: i.foodType, soldOut: i.soldOut || undefined,
      variants: i.variants?.length ? i.variants : undefined,
    })),
  };
  return btoa(unescape(encodeURIComponent(JSON.stringify(slim))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeMenuLink(s: string | null | undefined): QrMenuSnapshot | null {
  if (!s) return null;
  try {
    const slim = JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
    if (!slim || !Array.isArray(slim.items)) return null;
    return {
      id: 'menu', ts: 0, shop: slim.shop || 'Shop', slug: slim.slug,
      address: slim.address, phone: slim.phone, openHours: slim.openHours, tagline: slim.tagline,
      items: slim.items,
    };
  } catch { return null; }
}

/** Is menu ka view-only link banega ya nahi (size ki jaanch). */
export function menuLinkFits(snap: QrMenuSnapshot): boolean {
  return encodeMenuLink(snap).length <= MENU_LINK_MAX;
}

export function viewOnlyMenuUrl(baseUrl: string, snap: QrMenuSnapshot): string {
  const base = baseUrl.split('#')[0];
  const q = new URLSearchParams();
  if (snap.slug) q.set('s', snap.slug);
  q.set('m', encodeMenuLink(snap));
  return `${base}menu.html?${q.toString()}`;
}

/* ---------- Waiter call (Phase 4) ---------- */
export const QR_CALLS_TABLE = 'qrCalls';

/** Guest ki "bulao" pukaar — band guest-calls raste se (Supabase par
 * anon sirf INSERT; baaki providers par sync table ki apni row). */
export async function submitGuestCall(cfg: CloudConfig, call: GuestCall): Promise<boolean> {
  if (cfg.provider === 'supabase') {
    const r = await sbGuestInsertRow(cfg, 'swiftpos_guest_calls', { id: call.id, data: call, updated_at: call.ts });
    if (r.ok) return true;
    if (r.status !== 404) return false;
    // 404 = nayi table nahi bani (purana setup) — purana rasta neeche.
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, QR_CALLS_TABLE, [call as any]);
  return res.ok;
}

/** POS: khuli hui guest calls (sabse nayi pehle). */
export async function fetchGuestCalls(cfg: CloudConfig, since = 0): Promise<GuestCall[]> {
  if (cfg.provider === 'supabase') {
    const rows = await sbGuestPullCalls(cfg, since).catch(() => [] as any[]);
    if (rows.length) return (rows as GuestCall[]).filter((c) => c && c.id).sort((a, b) => b.ts - a.ts);
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return [];
  const res = await ad.pull(cfg, QR_CALLS_TABLE, 0);
  if (!res.ok) return [];
  return (res.rows as unknown as GuestCall[]).filter((c) => c && c.id).sort((a, b) => b.ts - a.ts);
}

/** POS: call ko "ho gaya" karo. */
export async function markGuestCallDone(cfg: CloudConfig, call: GuestCall, now = Date.now()): Promise<boolean> {
  const done: GuestCall = { ...call, status: 'done', doneAt: now };
  if (cfg.provider === 'supabase') {
    const r = await sbGuestUpdateCall(cfg, done).catch(() => null);
    if (r?.ok) return true;
    if (r && r.status !== 404) return false;
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, QR_CALLS_TABLE, [done as any]);
  return res.ok;
}

/* ---------- Guest feedback (bill ke baad rating) ---------- */
export interface QrFeedback { id: string; ts: number; tableLabel?: string; orderNo?: string; rating: number; comment?: string; name?: string }

export async function submitQrFeedback(cfg: CloudConfig, fb: QrFeedback): Promise<boolean> {
  if (cfg.provider === 'supabase') {
    const r = await sbGuestInsertRow(cfg, 'swiftpos_guest_feedback', { id: fb.id, data: fb, updated_at: fb.ts });
    if (r.ok) return true;
    if (r.status !== 404) return false;
    // 404 = nayi table nahi bani — purana rasta neeche.
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, QR_FEEDBACK_TABLE, [fb]);
  return res.ok;
}

export async function fetchQrFeedback(cfg: CloudConfig): Promise<QrFeedback[]> {
  if (cfg.provider === 'supabase') {
    const rows = await sbGuestPullFeedback(cfg).catch(() => [] as any[]);
    if (rows.length) return (rows as QrFeedback[]).filter((r) => r && typeof r.rating === 'number').sort((a, b) => b.ts - a.ts);
  }
  const ad = getAdapter(cfg.provider);
  if (!ad) return [];
  const res = await ad.pull(cfg, QR_FEEDBACK_TABLE, 0);
  if (!res.ok) return [];
  return (res.rows as QrFeedback[]).filter((r) => r && typeof r.rating === 'number').sort((a, b) => b.ts - a.ts);
}
