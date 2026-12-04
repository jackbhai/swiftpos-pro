/** QR menu publish ka EK hi saajha rasta — Tables page aur Menu page ka
 * Publish Centre dono yahi istemal karte hain, taaki snapshot, version
 * aur pehchan (hash) kabhi alag-alag na banein. */
import type { Product } from '@/db/types';
import type { CloudConfig } from '@/lib/cloud/providers';
import { INTEGRATIONS, isUnlockedFrom } from '@/lib/integrations';
import {
  menuSnapshot, publishMenuSnapshot, publishShopRegistry, menuFingerprint, shopSlug,
  type QrMenuSnapshot,
} from '@/lib/qrorder';

/** Publish ke liye jo settings chahiye — poora Settings object chalega. */
export interface PublishSettingsLike {
  shopName: string; tagline?: string; address?: string; phone?: string; openHours?: string;
  qrSlug?: string; qrMenuVersion?: number; qrGuestUpi?: boolean;
  taxInclusive?: boolean; gstin?: string;
  upiAccounts: { vpa?: string; payeeName?: string; isDefault?: boolean }[];
  integrations: Record<string, any>;
  menuCategoryHours: { category: string; from: string; to: string }[];
}

/** Settings + products se taaza publish snapshot banao (version =
 * pichla version + 1). */
export function buildShopSnapshot(products: Product[], s: PublishSettingsLike, now = Date.now()): QrMenuSnapshot {
  const upi = s.upiAccounts.find((u) => u.isDefault) ?? s.upiAccounts[0];
  const providers = INTEGRATIONS
    .filter((i) => i.category === 'Payments' && isUnlockedFrom(s.integrations, i.id))
    .map((i) => i.name);
  const slug = shopSlug(s.qrSlug, s.shopName);
  return menuSnapshot(products, s.shopName, now, {
    // Guest UPI toggle OFF ho to UPI ID published menu me jata hi
    // nahi — guest ko UPI vikalp/QR dikhega hi nahi (sirf counter).
    pay: { upiVpa: s.qrGuestUpi === false ? undefined : upi?.vpa, upiPayee: s.qrGuestUpi === false ? undefined : upi?.payeeName, providers, counterCash: true },
    hours: s.menuCategoryHours,
    slug, version: (s.qrMenuVersion ?? 0) + 1,
    taxInclusive: s.taxInclusive !== false,
    // Demo/default GSTIN guest bill par nahi jayega — asal wala hi.
    gstin: s.gstin && s.gstin !== '07AAACS1234A1Z5' ? s.gstin : undefined,
    address: s.address, phone: s.phone, openHours: s.openHours, tagline: s.tagline,
  });
}

export interface PublishResult { ok: boolean; snap: QrMenuSnapshot; hash: string }

/** Snapshot + slug registry dono publish karo. Registry fail ho to bhi
 * menu publish asal kaam hai — registry best-effort hai. */
export async function publishShopMenu(cfg: CloudConfig, products: Product[], s: PublishSettingsLike): Promise<PublishResult> {
  const snap = buildShopSnapshot(products, s);
  const hash = menuFingerprint(snap);
  const ok = await publishMenuSnapshot(cfg, snap);
  if (ok && snap.slug) { try { await publishShopRegistry(cfg, snap.slug, snap.shop); } catch { /* best effort */ } }
  return { ok, snap, hash };
}
