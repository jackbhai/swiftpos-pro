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
import { getAdapter, type CloudConfig } from '@/lib/cloud/providers';
import type { LiveOrder, Product } from '@/db/types';
import type { CategoryHours, GuestPayOptions } from '@/lib/rms';

export const QR_MENU_TABLE = 'qrMenu';
export const LIVE_ORDERS_TABLE = 'liveOrders';
export const QR_FEEDBACK_TABLE = 'qrFeedback';

export interface QrMenuItem {
  id: string; name: string; price: number; category: string; unit: string;
  image?: string; station?: string;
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
}

export function menuSnapshot(products: Product[], shop: string, now = Date.now(),
  extra?: { pay?: GuestPayOptions; hours?: CategoryHours[] }): QrMenuSnapshot {
  return {
    id: 'menu', ts: now, shop, pay: extra?.pay, hours: extra?.hours?.length ? extra.hours : undefined,
    items: products
      .filter((p) => p.active !== false)
      .map((p) => ({
        id: p.id, name: p.name, price: p.price, category: p.category || 'Menu', unit: p.unit || 'pc',
        image: p.image || undefined, station: (p as any).station || undefined,
        foodType: p.foodType, spiceLevel: p.spiceLevel, prepMins: p.prepMins,
        chefSpecial: p.chefSpecial || undefined, soldOut: p.soldOut || undefined, comboNote: p.comboNote || undefined,
        variants: p.variants?.length ? p.variants.map((v) => ({ name: v.name, price: v.price })) : undefined,
        addons: p.addons?.length ? p.addons.map((a) => ({ id: a.id, name: a.name, price: a.price })) : undefined,
      })),
  };
}

/* QR payload: provider config ka patla hissa (sirf public keys). */
export function encodeQrCfg(cfg: CloudConfig, shop: string): string {
  const slim = {
    p: cfg.provider, url: cfg.url, k: cfg.anonKey, pid: cfg.projectId, ak: cfg.apiKey,
    ep: cfg.endpoint, tk: cfg.token, cp: cfg.collectionPrefix, shop,
  };
  return btoa(unescape(encodeURIComponent(JSON.stringify(slim))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeQrCfg(s: string | null | undefined): { cfg: CloudConfig; shop: string } | null {
  if (!s) return null;
  try {
    const slim = JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
    if (!slim.p || slim.p === 'none') return null;
    return {
      shop: slim.shop || 'Shop',
      cfg: {
        provider: slim.p, url: slim.url, anonKey: slim.k, projectId: slim.pid, apiKey: slim.ak,
        endpoint: slim.ep, token: slim.tk, collectionPrefix: slim.cp || 'swiftpos',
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
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, QR_MENU_TABLE, [snap]);
  return res.ok;
}

export async function fetchMenuSnapshot(cfg: CloudConfig): Promise<QrMenuSnapshot | null> {
  const ad = getAdapter(cfg.provider);
  if (!ad) return null;
  const res = await ad.pull(cfg, QR_MENU_TABLE, 0);
  if (!res.ok) return null;
  return (res.rows.find((r: any) => r?.id === 'menu') as QrMenuSnapshot) ?? null;
}

export async function submitQrOrder(cfg: CloudConfig, lo: LiveOrder): Promise<boolean> {
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, LIVE_ORDERS_TABLE, [lo]);
  return res.ok;
}

/** Guest SIRF apna order padhta hai — uski apni order id se. Dusra koi
 * order is function se kabhi nahi mangwaya jata. */
export async function fetchOwnOrder(cfg: CloudConfig, orderId: string): Promise<LiveOrder | null> {
  const ad = getAdapter(cfg.provider);
  if (!ad || !orderId) return null;
  const res = await ad.pull(cfg, LIVE_ORDERS_TABLE, 0);
  if (!res.ok) return null;
  return (res.rows.find((r: any) => r?.id === orderId) as LiveOrder) ?? null;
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
  }));
  return {
    id: `qr_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    orderNo: `QR-${now.toString(36).toUpperCase().slice(-6)}`,
    ts: now, updatedAt: now, channel: 'qr', status: 'new',
    lines, total: args.items.reduce((t, pick) => t + qrLineUnitPrice(pick) * pick.qty, 0),
    customerName: args.name || undefined, phone: args.phone || undefined,
    tableLabel: args.tableLabel,
    meta: args.payChoice ? { payChoice: args.payChoice } : undefined,
  };
}

/* ---------- Guest feedback (bill ke baad rating) ---------- */
export interface QrFeedback { id: string; ts: number; tableLabel?: string; orderNo?: string; rating: number; comment?: string; name?: string }

export async function submitQrFeedback(cfg: CloudConfig, fb: QrFeedback): Promise<boolean> {
  const ad = getAdapter(cfg.provider);
  if (!ad) return false;
  const res = await ad.push(cfg, QR_FEEDBACK_TABLE, [fb]);
  return res.ok;
}

export async function fetchQrFeedback(cfg: CloudConfig): Promise<QrFeedback[]> {
  const ad = getAdapter(cfg.provider);
  if (!ad) return [];
  const res = await ad.pull(cfg, QR_FEEDBACK_TABLE, 0);
  if (!res.ok) return [];
  return (res.rows as QrFeedback[]).filter((r) => r && typeof r.rating === 'number').sort((a, b) => b.ts - a.ts);
}
