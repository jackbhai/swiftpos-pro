import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { isLiveOrderRowId } from '../src/lib/live/engine';
import { buildQrLiveOrder } from '../src/lib/qrorder';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');

/* L6 — Restaurant guest QR table ordering: chain pehle se bani thi
 * (Tables → QR + menu publish, QrOrder guest page, liveOrders feed),
 * par ASAL tote hue hisse ki parakh: guest order ki id 'qr_' se
 * shuru hoti hai aur live feed sirf 'lo_' rows leti thi — order DB
 * me padta tha, board par kabhi aata hi nahi tha. Ab dono prefix
 * guzarte hain; baaki chain jaisi thi waisi hi (nakli dobara nahi). */
describe('L6 — QR order asal me live board tak pahuncha hai', () => {
  it('feed filter: device (lo_) aur guest QR (qr_) dono guzarte hain, kachra nahi', () => {
    expect(isLiveOrderRowId('lo_sale123')).toBe(true);
    expect(isLiveOrderRowId('qr_m3abc_x7y2z')).toBe(true);
    expect(isLiveOrderRowId('menu')).toBe(false);
    expect(isLiveOrderRowId('cart_main')).toBe(false);
    expect(isLiveOrderRowId(undefined)).toBe(false);
    expect(isLiveOrderRowId(42)).toBe(false);
  });

  it('guest order ka aakar board ke khane layak hai (channel/table/total/lines)', () => {
    const lo = buildQrLiveOrder({
      tableLabel: 'T4', name: 'Guest', now: 1000,
      items: [{ item: { id: 'p1', name: 'Dal Fry', price: 180, category: 'Main', unit: 'plate' }, qty: 2 }],
    });
    expect(lo.id.startsWith('qr_')).toBe(true);
    expect(isLiveOrderRowId(lo.id)).toBe(true); // ← yahi pehle fail hota tha (feed gira deti thi)
    expect(lo).toMatchObject({ channel: 'qr', tableLabel: 'T4', status: 'new', total: 360 });
  });

  it('engine ke dono raaste (poll + realtime) wahi helper use karte hain', () => {
    const e = src('lib/live/engine.ts');
    expect(e.match(/isLiveOrderRowId\(row\?\.id\)/g)?.length).toBe(3); // poll + realtime + guest-orders pull — teeno wahi helper
    expect(e).not.toContain("startsWith('lo_')) continue");
    expect(e).not.toContain("startsWith('lo_')) return");
  });

  it('imaandaar haalat barkarar: DB bina Tables par QR nahi, guest page locked', () => {
    const t = src('pages/Tables.tsx');
    expect(t).toContain('liveGate()');
    // Publish ab saajhe raste (qrpublish.publishShopMenu) se hota hai —
    // andar wahi publishMenuSnapshot chalta hai.
    expect(t).toContain('publishShopMenu');
    expect(src('lib/qrpublish.ts')).toContain('publishMenuSnapshot');
    const q = src('pages/QrOrder.tsx');
    expect(q).toContain("setState('locked')");
    expect(q).toContain('submitQrOrder');
  });
});
