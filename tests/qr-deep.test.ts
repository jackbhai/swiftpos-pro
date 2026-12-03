import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  slugifyShopName, isValidSlug, shopSlug, menuFingerprint, menuSnapshot,
  shopGuestUrl, decodeQrCfg, encodeQrCfg, publishMenuSnapshot, fetchMenuSnapshot,
  publishShopRegistry, checkSlugAvailable, recordQrView, fetchQrStats,
  submitQrOrder, buildQrLiveOrder, encodeMenuLink, decodeMenuLink, menuLinkFits,
  viewOnlyMenuUrl, type QrMenuSnapshot,
} from '../src/lib/qrorder';
import { buildShopSnapshot, publishShopMenu } from '../src/lib/qrpublish';
import { getAdapter, type CloudConfig } from '../src/lib/cloud/providers';
import { isLiveOrderRowId } from '../src/lib/live/engine';
import type { Product } from '../src/db/types';

/* In-memory Supabase stub — har "dukaan" ka apna alag store (URL se
 * pehchana jata hai), bilkul asal zindagi ki tarah: alag DB = alag data. */
const KEY = 'sb_publishable_goodkey';
function makeWorld() {
  const stores = new Map<string, Map<string, any>>();
  const res = (status: number, body: any) => ({
    ok: status >= 200 && status < 300, status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  });
  const fetchStub = vi.fn(async (url: any, init?: any) => {
    const u = String(url);
    const host = new URL(u).host;
    if (!stores.has(host)) stores.set(host, new Map());
    const rows = stores.get(host)!;
    const key = init?.headers?.apikey || '';
    if (key !== KEY) return res(401, { message: 'Invalid API key' });
    if (u.includes('/rest/v1/swiftpos_sync')) {
      if ((init?.method || 'GET') === 'POST') {
        for (const row of JSON.parse(init.body)) rows.set(row.id, row);
        return res(201, []);
      }
      const m = u.match(/table_name=eq\.([^&]+)/);
      if (m) {
        const since = Number((u.match(/updated_at=gt\.(\d+)/) || [])[1] || 0);
        const out = [...rows.values()]
          .filter((r) => r.table_name === m[1] && r.updated_at > since)
          .sort((a, b) => a.updated_at - b.updated_at)
          .map((r) => ({ data: r.data, updated_at: r.updated_at }));
        return res(200, out);
      }
      return res(200, [...rows.values()].map((r) => ({ id: r.id })));
    }
    return res(404, { message: 'not found' });
  });
  return { fetchStub };
}
const cfg = (host: string): CloudConfig =>
  ({ provider: 'supabase', url: `https://${host}`, anonKey: KEY, deviceId: 'dev1' } as CloudConfig);

const prod = (id: string, name: string, price: number, extra: any = {}): Product =>
  ({ id, name, price, category: 'Main', unit: 'plate', active: true, ...extra } as Product);
const settings = (over: any = {}) => ({
  shopName: 'Zaffraan Dilli', tagline: 'Fine dine', address: 'CP, New Delhi', phone: '+91 98100 00000',
  openHours: '11 AM – 11 PM', qrSlug: '', qrMenuVersion: 0,
  upiAccounts: [], integrations: {}, menuCategoryHours: [], ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe('slug — har dukaan ka apna code', () => {
  it('naam se saaf code banta hai', () => {
    expect(slugifyShopName('Zaffraan Dilli')).toBe('zaffraan-dilli');
    expect(slugifyShopName('  Momo  Point!! ')).toBe('momo-point');
    expect(slugifyShopName('A')).toBe('a-shop');
    expect(isValidSlug('zaffraan-dilli')).toBe(true);
    expect(isValidSlug('Zaffraan')).toBe(false);
    expect(isValidSlug('ab')).toBe(false);
    expect(shopSlug('', 'Zaffraan Dilli')).toBe('zaffraan-dilli');
    expect(shopSlug('my-code', 'Zaffraan Dilli')).toBe('my-code');
    expect(shopSlug('GALAT CODE', 'Zaffraan Dilli')).toBe('zaffraan-dilli');
  });

  it('shopGuestUrl me s= bandha rehta hai aur cfg decode hota hai', () => {
    const c = encodeQrCfg(cfg('a.supabase.co'), 'Zaffraan Dilli');
    const u = shopGuestUrl('https://jackbhai.github.io/swiftpos-pro/', 'zaffraan-dilli', c, 'Table 5');
    expect(u).toContain('menu.html?');
    expect(u).toContain('s=zaffraan-dilli');
    expect(u).toContain('t=Table+5');
    const param = u.split('cfg=')[1];
    expect(decodeQrCfg(param)?.shop).toBe('Zaffraan Dilli');
    // bina cfg ke bhi link guest page hi hai, POS root kabhi nahi
    const bare = shopGuestUrl('https://x.github.io/app/', 'zaffraan-dilli');
    expect(bare).toBe('https://x.github.io/app/menu.html?s=zaffraan-dilli');
  });
});

describe('fingerprint — publish ke baad ka badlav pakda jata hai', () => {
  const base = () => menuSnapshot([prod('p1', 'Butter Chicken', 545), prod('p2', 'Dal', 375)], 'S', 1000, { slug: 's' });
  it('wahi menu = wahi hash; keemat/sold-out badla = alag hash', () => {
    expect(menuFingerprint(base())).toBe(menuFingerprint(base()));
    const priceChanged = menuSnapshot([prod('p1', 'Butter Chicken', 565), prod('p2', 'Dal', 375)], 'S', 2000, { slug: 's' });
    expect(menuFingerprint(priceChanged)).not.toBe(menuFingerprint(base()));
    const soldOut = menuSnapshot([prod('p1', 'Butter Chicken', 545, { soldOut: true }), prod('p2', 'Dal', 375)], 'S', 3000, { slug: 's' });
    expect(menuFingerprint(soldOut)).not.toBe(menuFingerprint(base()));
  });

  it('buildShopSnapshot version badhata hai aur dukaan ki pehchan bharta hai', () => {
    const snap = buildShopSnapshot([prod('p1', 'Dal', 375)], settings({ qrMenuVersion: 3 }) as any);
    expect(snap.version).toBe(4);
    expect(snap.slug).toBe('zaffraan-dilli');
    expect(snap.address).toBe('CP, New Delhi');
    expect(snap.openHours).toBe('11 AM – 11 PM');
    expect(snap.phone).toBe('+91 98100 00000');
  });
});

describe('publish chakkar — stub DB par asal', () => {
  it('publish → QR decode → wahi dukaan ka menu; dusri dukaan = alag menu, milawat nahi', async () => {
    const { fetchStub } = makeWorld();
    vi.stubGlobal('fetch', fetchStub);
    const cfgA = cfg('shop-a.supabase.co');
    const cfgB = cfg('shop-b.supabase.co');
    const rA = await publishShopMenu(cfgA, [prod('p1', 'Butter Chicken', 545)], settings() as any);
    expect(rA.ok).toBe(true);
    expect(rA.snap.version).toBe(1);
    await publishShopMenu(cfgB, [prod('p9', 'Momos', 149)], settings({ shopName: 'Momo Point' }) as any);

    // QR decode karke guest jo padhta hai wahi parakho
    const linkA = shopGuestUrl('https://app/', 'zaffraan-dilli', encodeQrCfg(cfgA, 'Zaffraan Dilli'));
    const decodedA = decodeQrCfg(new URLSearchParams(linkA.split('?')[1]).get('cfg'));
    const menuA = await fetchMenuSnapshot(decodedA!.cfg);
    expect(menuA?.items.map((i) => i.name)).toEqual(['Butter Chicken']);
    expect(menuA?.slug).toBe('zaffraan-dilli');
    const menuB = await fetchMenuSnapshot(cfgB);
    expect(menuB?.items.map((i) => i.name)).toEqual(['Momos']);
    expect(menuB?.shop).toBe('Momo Point');
  });

  it('keemat badal kar re-publish → purane QR (wahi cfg) se taaza keemat + naya version', async () => {
    const { fetchStub } = makeWorld();
    vi.stubGlobal('fetch', fetchStub);
    const c = cfg('shop-a.supabase.co');
    await publishShopMenu(c, [prod('p1', 'Dal', 375)], settings() as any);
    const v1 = await fetchMenuSnapshot(c);
    expect(v1?.items[0].price).toBe(375); expect(v1?.version).toBe(1);
    await publishShopMenu(c, [prod('p1', 'Dal', 395)], settings({ qrMenuVersion: 1 }) as any);
    const v2 = await fetchMenuSnapshot(c);
    expect(v2?.items[0].price).toBe(395); expect(v2?.version).toBe(2);
  });

  it('slug uplabdhata — apne DB ki registry se', async () => {
    const { fetchStub } = makeWorld();
    vi.stubGlobal('fetch', fetchStub);
    const c = cfg('shop-a.supabase.co');
    await publishShopRegistry(c, 'zaffraan-dilli', 'Zaffraan Dilli');
    expect(await checkSlugAvailable(c, 'zaffraan-dilli', 'Zaffraan Dilli')).toBe('mine');
    expect(await checkSlugAvailable(c, 'zaffraan-dilli', 'Dusri Dukaan')).toBe('taken');
    expect(await checkSlugAvailable(c, 'aur-code', 'Dusri Dukaan')).toBe('free');
  });

  it('guest order → liveOrders me qr_ order (kitchen feed ki pehchan)', async () => {
    const { fetchStub } = makeWorld();
    vi.stubGlobal('fetch', fetchStub);
    const c = cfg('shop-a.supabase.co');
    await publishMenuSnapshot(c, menuSnapshot([prod('p1', 'Dal', 375)], 'S'));
    const snap = await fetchMenuSnapshot(c);
    const lo = buildQrLiveOrder({ tableLabel: 'Table 5', name: 'Ram', phone: '9810000000', items: [{ item: snap!.items[0], qty: 2 }] });
    expect(await submitQrOrder(c, lo)).toBe(true);
    const ad = getAdapter('supabase')!;
    const pulled = await ad.pull(c, 'liveOrders', 0);
    expect(pulled.ok).toBe(true);
    const orders = pulled.rows.filter((r: any) => isLiveOrderRowId(r?.id));
    expect(orders).toHaveLength(1);
    expect(orders[0].total).toBe(750);
    expect(orders[0].tableLabel).toBe('Table 5');
  });

  it('QR ginati: views + aaj ke order gine jate hain', async () => {
    const { fetchStub } = makeWorld();
    vi.stubGlobal('fetch', fetchStub);
    const c = cfg('shop-a.supabase.co');
    await recordQrView(c); await recordQrView(c);
    const lo = buildQrLiveOrder({ tableLabel: 'T1', items: [{ item: { id: 'p1', name: 'Dal', price: 100, category: 'Main', unit: 'plate' }, qty: 1 }] });
    await submitQrOrder(c, lo);
    const st = await fetchQrStats(c, 0);
    expect(st.views).toBe(2);
    expect(st.orders).toBe(1);
    expect(st.totalOrders).toBe(1);
    const future = await fetchQrStats(c, Date.now() + 60000);
    expect(future.views).toBe(0); expect(future.orders).toBe(0); expect(future.totalOrders).toBe(1);
  });
});

describe('bina-DB view-only link', () => {
  it('chhota menu link me sama jata hai aur roundtrip hota hai', () => {
    const snap = menuSnapshot([prod('p1', 'Dal', 375), prod('p2', 'Roti', 40)], 'Chhoti Dukaan', 1000, { slug: 'chhoti-dukaan' });
    expect(menuLinkFits(snap)).toBe(true);
    const url = viewOnlyMenuUrl('https://app/', snap);
    expect(url).toContain('menu.html?');
    expect(url).toContain('s=chhoti-dukaan');
    const m = new URLSearchParams(url.split('?')[1]).get('m');
    const back = decodeMenuLink(m);
    expect(back?.shop).toBe('Chhoti Dukaan');
    expect(back?.items.map((i) => i.name)).toEqual(['Dal', 'Roti']);
  });

  it('bada menu (407 items) link me NAHI samata — imaandaar false', () => {
    const items = Array.from({ length: 407 }, (_, i) => prod(`p${i}`, `Dish Number ${i} Special Thali`, 200 + i));
    const snap: QrMenuSnapshot = menuSnapshot(items, 'Badi Dukaan', 1000, {});
    expect(menuLinkFits(snap)).toBe(false);
    expect(decodeMenuLink('garbage!!')).toBeNull();
    expect(decodeMenuLink(null)).toBeNull();
  });
});
