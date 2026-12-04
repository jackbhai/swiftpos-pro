/** Live multi-screen engine. Database juda ho tabhi chalti hai —
 * billing device live orders likhta hai, baaki screens padhti aur
 * status badalti hain. Supabase par true realtime (websocket),
 * baaki providers par 3-second polling. DB na ho to ye file
 * hawa me hai — app bilkul pehle jaisa local chalta hai. */
import { db } from '@/db/db';
import { getAdapter, sbGuestPullOrders, sbGuestUpdateOrder } from '@/lib/cloud/providers';
import { isCloudConnected } from '@/lib/cloud/status';
import { subscribeSupabaseTable, type RealtimeSub } from '@/lib/cloud/realtime';
import { useCloud } from '@/store/cloud';
import { useLive } from '@/store/live';
import { useSettings } from '@/store/settings';
import { shopSlug } from '@/lib/qrorder';
import { buildLiveOrder, parseCartMirror, type CartMirror } from './stations';
import type { LiveOrder, Order } from '@/db/types';

const LIVE_TABLE = 'liveOrders';
const CART_TABLE = 'liveCart';

/** Feed me kaunsi rows asal order hain: billing device ke 'lo_'
 * wale aur guest table-QR ke 'qr_' wale — DONO. (L6 fix: pehle
 * sirf 'lo_' guzarta tha, isliye QR se aaya guest order shared DB
 * me padta to tha, par kitchen/counter board par kabhi aata hi
 * nahi tha — feed use chup-chaap gira deti thi.) */
export const isLiveOrderRowId = (id: unknown): boolean =>
  typeof id === 'string' && (id.startsWith('lo_') || id.startsWith('qr_'));

export const liveGate = () => {
  const c = useCloud.getState();
  return isCloudConnected({ provider: c.cfg.provider, enabled: c.enabled, connected: c.connected });
};

const adapter = () => {
  const c = useCloud.getState();
  return liveGate() ? getAdapter(c.cfg.provider) : null;
};

/* ------------------------------------------------------------- publishing */
export async function publishLiveOrder(lo: LiveOrder): Promise<boolean> {
  const ad = adapter();
  if (!ad) return false;
  const cfg = useCloud.getState().cfg;
  const res = await ad.push(cfg, LIVE_TABLE, [lo]);
  // Supabase par guest (qr_) order ki haalat BAND guest-orders table
  // me bhi likho — guest apna order wahi se padhta hai (sync table
  // uske liye band hai). Screens ke liye upar wala sync-push bhi
  // chalta rehta hai (POS ke paas shop-token hai).
  if (cfg.provider === 'supabase' && lo.id.startsWith('qr_')) {
    try { await sbGuestUpdateOrder(cfg, lo); } catch { /* guest mirror best-effort; sync-push asal hai */ }
  }
  return res.ok;
}

/** finalizeSale ke baad: local Order se LiveOrder bana kar bhej do.
 * Fire-and-forget — billing kabhi iske liye rukti nahi. */
export async function publishOrderForSale(order: Order): Promise<void> {
  try {
    if (!liveGate()) return;
    const live = useLive.getState();
    const ids = [...new Set(order.lines.map((l) => l.productId))];
    const prods = await db.products.bulkGet(ids);
    const byId = new Map(prods.filter(Boolean).map((p) => [p!.id, p!]));
    const cfg = useCloud.getState().cfg;
    const lo = buildLiveOrder(order, byId, live.stationByCategory, undefined, {
      deviceId: cfg.deviceId, deviceName: cfg.deviceName,
    });
    // Jo order pehle se taiyaar/delivered bana hai (takeaway counter sale)
    // use board par "new" bana kar mat bhejo.
    if (order.status === 'ready') lo.status = 'ready';
    if (order.status === 'delivered') return;
    useLive.getState().upsertOrder(lo);
    await publishLiveOrder(lo);
  } catch { /* live layer kabhi billing ko nahi rokta */ }
}

/** Kitchen/counter screen se status badla — pehle local, phir cloud. */
export async function pushLiveOrderUpdate(lo: LiveOrder): Promise<void> {
  useLive.getState().upsertOrder(lo);
  try { await publishLiveOrder(lo); } catch { /* agla feed sync kar dega */ }
}

/** POS me bill ban gaya aur cart kisi live order se load hua tha
 * (billForOrderId stash) — sale ko usi order se jod do: saleId
 * judte hi guest ko stage 5 (Bill ban gaya) dikhta hai aur payment
 * pakka ho jata hai. Serve ho chuka order bill ke saath band
 * (delivered) bhi ho jata hai taaki board par atka na rahe.
 * Stash 2 ghante se purana ho to use nahi karte (galat order se
 * judne ka khatra), aur ek baar judte hi stash saaf. */
export async function linkSaleToLiveOrder(saleId: string, now = Date.now()): Promise<void> {
  const live = useLive.getState();
  const id = live.billForOrderId;
  if (!id) return;
  live.set({ billForOrderId: undefined, billForOrderTs: undefined });
  if (!live.billForOrderTs || now - live.billForOrderTs > 2 * 60 * 60 * 1000) return;
  const o = live.orders.find((x) => x.id === id);
  if (!o || o.saleId) return;
  await pushLiveOrderUpdate({
    ...o,
    saleId,
    payState: 'confirmed',
    payConfirmedAt: o.payConfirmedAt ?? now,
    // Bill ban gaya — guest ke order-token ki grace ghadi yahi se
    // chalti hai (meta.billedAt); iske 2 ghante baad token band.
    meta: { ...(o.meta || {}), billedAt: now },
    updatedAt: now,
    ...(o.servedAt ? { status: 'delivered' as const } : {}),
  });
}

/* ------------------------------------------------------------------- feed */
let sub: RealtimeSub | null = null;
let pollTimer: any = null;
let sinceCursor = 0;
let guestSinceCursor = 0;

/** Supabase par guest orders BAND guest-orders table se ate hain
 * (wo swiftpos_sync me hote hi nahi — guest wahan likh hi nahi
 * sakta). POS (shop-token) unhe kheench kar apne store me milata
 * hai; updatedAt ki takraar me jo taaza wahi jeet-ta hai. */
async function pollGuestOrders(): Promise<void> {
  const cfg = useCloud.getState().cfg;
  if (cfg.provider !== 'supabase') return;
  try {
    const rows = await sbGuestPullOrders(cfg, guestSinceCursor);
    const store = useLive.getState();
    const ownSlug = (() => { try { const st = useSettings.getState() as any; return shopSlug(st.qrSlug, st.shopName); } catch { return ''; } })();
    for (const row of rows) {
      if (!isLiveOrderRowId(row?.id)) continue;
      // Dukaan-mel: order par slug bandha ho aur wo is dukaan ka na
      // ho to board par nahi aayega (galat/dukh-bhara injection band).
      const rowSlug = (row as any)?.meta?.slug;
      if (rowSlug && ownSlug && rowSlug !== ownSlug) continue;
      if ((row.updatedAt || 0) > guestSinceCursor) guestSinceCursor = row.updatedAt || 0;
      const cur = store.orders.find((o) => o.id === row.id);
      if (!cur || (row.updatedAt || 0) >= (cur.updatedAt || 0)) store.upsertOrder(row as LiveOrder);
    }
  } catch { /* agla chakkar phir kheenchega */ }
}

async function pollOnce(): Promise<void> {
  const ad = adapter();
  if (!ad) return;
  // Pagination + SERVER cursor: adapter cursor de to wahi aage ka since
  // hai (server apni ghadi se stamp karta hai — device ki ghadi aage ho
  // to purane rowTime-cursor se orders miss ho jate the). Cursor na mile
  // to purana bartav: rows ka sabse bada updatedAt.
  for (let page = 0; page < 100; page++) {
    const res = await ad.pull(useCloud.getState().cfg, LIVE_TABLE, sinceCursor);
    if (!res.ok) {
      useLive.setState({ feedError: res.error || 'pull failed' });
      return;
    }
    useLive.setState({ feedError: '' });
    const store = useLive.getState();
    let maxRowTime = sinceCursor;
    for (const row of res.rows) {
      if ((row?.updatedAt || 0) > maxRowTime) maxRowTime = row.updatedAt || 0;
      if (!isLiveOrderRowId(row?.id)) continue;
      const cur = store.orders.find((o) => o.id === row.id);
      if (!cur || (row.updatedAt || 0) >= (cur.updatedAt || 0)) store.upsertOrder(row as LiveOrder);
    }
    const prev = sinceCursor;
    sinceCursor = typeof res.cursor === 'number' && res.cursor > sinceCursor ? res.cursor : maxRowTime;
    if (!res.hasMore || !res.rows.length || sinceCursor <= prev) break;
  }
  await pollGuestOrders();
}

function startPolling() {
  stopPollingOnly();
  stopReconOnly();
  useLive.setState({ feedMode: 'polling' });
  pollOnce().catch(() => { /* error state andar set hota hai */ });
  pollTimer = setInterval(() => { pollOnce().catch(() => { /* ignore */ }); }, 3000);
}
function stopPollingOnly() { if (pollTimer) clearInterval(pollTimer); pollTimer = null; }

/* Realtime mode ka bharosa-khata (Dec 2026, owner ke phone par asal
 * fail): websocket 'joined' ho jane ke baad engine SIRF realtime
 * events par jeeta tha — ek bhi event miss (socket ki khamoshi,
 * server-side RLS/realtime ki atkan, background me app ka socket
 * marna) to order board par KABHI aata hi nahi tha, jab tak app
 * band karke na kholo. Guest order bilkul aise hi gayab hua.
 * Ilaaj: realtime ke saath-saath ek dheema (25 sec) milaap-pull
 * (reconciliation) hamesha chale — cursor se hi kheenchta hai,
 * sasta hai, aur miss hua event bhi agle chakkar me khud pakda
 * jata hai. App dobara saamne aane (foreground) par bhi turant
 * ek milaap-pull ho jata hai. */
let reconTimer: any = null;
function startReconOnly() {
  stopReconOnly();
  reconTimer = setInterval(() => { pollOnce().catch(() => { /* ignore */ }); }, 25_000);
}
function stopReconOnly() { if (reconTimer) clearInterval(reconTimer); reconTimer = null; }
let fgHooked = false;
function hookForegroundRecon() {
  if (fgHooked || typeof document === 'undefined') return;
  fgHooked = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (sub || pollTimer)) {
      pollOnce().catch(() => { /* ignore */ });
    }
  });
}

/** Live screens khulte hi feed chalu. Supabase → websocket pehle,
 * fail ho to polling. Baaki providers → seedha polling. */
export function startLiveFeed(): void {
  if (!liveGate()) { useLive.setState({ feedMode: 'off' }); return; }
  if (sub || pollTimer) return;
  const c = useCloud.getState();
  sinceCursor = 0;
  guestSinceCursor = 0;
  hookForegroundRecon();
  if (c.cfg.provider === 'supabase') {
    let joined = false;
    sub = subscribeSupabaseTable(
      c.cfg, LIVE_TABLE,
      (row) => {
        if (!isLiveOrderRowId(row?.id)) return;
        const store = useLive.getState();
        const cur = store.orders.find((o) => o.id === row.id);
        if (!cur || (row.updatedAt || 0) >= (cur.updatedAt || 0)) store.upsertOrder(row as LiveOrder);
      },
      (state) => {
        if (state === 'joined') { joined = true; useLive.setState({ feedMode: 'realtime', feedError: '' }); pollOnce().catch(() => {}); startReconOnly(); }
        if ((state === 'error' || state === 'closed') && !joined) { sub = null; startPolling(); }
        if (state === 'closed' && joined) { useLive.setState({ feedMode: 'polling' }); startPolling(); }
      },
    );
    // Socket 6s me join na ho to polling se kaam chalao, socket baad me jud jaye to realtime ho jayega.
    setTimeout(() => { if (!joined && sub && !pollTimer) startPolling(); }, 6000);
  } else {
    startPolling();
  }
}

export function stopLiveFeed(): void {
  sub?.close(); sub = null;
  stopPollingOnly();
  stopReconOnly();
  useLive.setState({ feedMode: 'off' });
}

/* ------------------------------------------------------------- cart mirror */
let lastCartPush = 0;
let cartPushTimer: any = null;

/** Billing cart badle to customer display ke liye mirror bhejo
 * (throttled — har keystroke par nahi). */
export function publishCartMirror(mirror: CartMirror): void {
  if (!liveGate()) return;
  const now = Date.now();
  const wait = Math.max(0, 900 - (now - lastCartPush));
  if (cartPushTimer) clearTimeout(cartPushTimer);
  cartPushTimer = setTimeout(async () => {
    lastCartPush = Date.now();
    const ad = adapter();
    if (!ad) return;
    try { await ad.push(useCloud.getState().cfg, CART_TABLE, [mirror]); } catch { /* display purana dikhayega, billing chalti rahegi */ }
  }, wait);
}

export async function pullCartMirror(): Promise<CartMirror | null> {
  const ad = adapter();
  if (!ad) return null;
  try {
    const res = await ad.pull(useCloud.getState().cfg, CART_TABLE, 0);
    if (!res.ok) return null;
    const row = res.rows.find((r: any) => r?.id === 'cart_main');
    return parseCartMirror(row);
  } catch { return null; }
}
