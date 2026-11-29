/** Table QR ordering (Phase I) — imandari wala minimal design:
 *  QR me dukaan ke shared-DB ki PUBLIC config (Supabase anon key /
 *  Firebase web key — ye keys design se hi public hoti hain) + table
 *  number hota hai. Customer ka phone menu snapshot padhta hai
 *  (`qrMenu` table, jo dukaan Settings/Tables se publish karti hai)
 *  aur order `liveOrders` table me daalta hai — wahi feed jo
 *  kitchen/counter screens padhti hain. DB na juda ho to order page
 *  saaf kehta hai "ye dukaan abhi QR order nahi leti". */
import { getAdapter, type CloudConfig } from '@/lib/cloud/providers';
import type { LiveOrder, Product } from '@/db/types';

export const QR_MENU_TABLE = 'qrMenu';
export const LIVE_ORDERS_TABLE = 'liveOrders';

export interface QrMenuItem { id: string; name: string; price: number; category: string; unit: string }
export interface QrMenuSnapshot { id: string; ts: number; shop: string; items: QrMenuItem[] }

export function menuSnapshot(products: Product[], shop: string, now = Date.now()): QrMenuSnapshot {
  return {
    id: 'menu', ts: now, shop,
    items: products
      .filter((p) => p.active !== false)
      .map((p) => ({ id: p.id, name: p.name, price: p.price, category: p.category || 'Menu', unit: p.unit || 'pc' })),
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

export function buildQrLiveOrder(args: {
  tableLabel: string; name?: string; phone?: string;
  items: { item: QrMenuItem; qty: number }[]; now?: number;
}): LiveOrder {
  const now = args.now ?? Date.now();
  const lines = args.items.map(({ item, qty }) => ({
    productId: item.id, name: item.name, qty, unit: item.unit, station: 'Kitchen', status: 'new' as const,
  }));
  return {
    id: `qr_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    orderNo: `QR-${now.toString(36).toUpperCase().slice(-6)}`,
    ts: now, updatedAt: now, channel: 'qr', status: 'new',
    lines, total: args.items.reduce((t, { item, qty }) => t + item.price * qty, 0),
    customerName: args.name || undefined, phone: args.phone || undefined,
    tableLabel: args.tableLabel,
  };
}
