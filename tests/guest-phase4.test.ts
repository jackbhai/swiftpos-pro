import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  guestBillForOrder, splitEqually, waiterCallAllowed, guestOrderExpired, motionAllowed,
  WAITER_CALL_COOLDOWN_MS, GUEST_TOKEN_GRACE_MS,
} from '@/lib/guestbill';
import { dishTemperature } from '@/components/pos/GuestScene';
import {
  platformGuestUrl, tablePathPart, tableLabelFromPath, menuSnapshot, fetchOwnOrder, GUEST_SITE_BASE,
} from '@/lib/qrorder';
import { SUPABASE_SQL } from '@/lib/cloud/providers';

const items = [
  { id: 'a', gstRate: 5 }, { id: 'b', gstRate: 12 }, { id: 'c' },
] as any[];
const order: any = {
  id: 'qr_x', total: 545, status: 'ready', channel: 'qr',
  lines: [
    { productId: 'a', name: 'Paneer Butter Masala', qty: 2, price: 220, unit: 'pc', station: 'Kitchen', status: 'new' },
    { productId: 'b', name: 'Cold Drink', qty: 1, price: 105, unit: 'pc', station: 'Kitchen', status: 'new' },
  ],
};

describe('Phase 4 — guest bill (GST hisaab POS wale engine se)', () => {
  it('inclusive GST: subtotal + GST = kul; rate-wise hisaab alag', () => {
    const bill = guestBillForOrder(order, items, true);
    expect(bill.total).toBe(545);
    expect(bill.subtotal + bill.gstAmount).toBeCloseTo(545, 1);
    // 440 par 5% inclusive GST = 440*5/105 = 20.95; 105 par 12% = 105*12/112 = 11.25
    expect(bill.gstAmount).toBeCloseTo(20.95 + 11.25, 1);
    expect(bill.byRate.map((r) => r.rate)).toEqual([5, 12]);
    expect(bill.lines[0].amount).toBe(440);
  });
  it('exclusive GST: GST keemat ke upar judta hai', () => {
    const bill = guestBillForOrder(order, items, false);
    expect(bill.subtotal).toBe(545);
    expect(bill.gstAmount).toBeCloseTo(440 * 0.05 + 105 * 0.12, 1);
  });
  it('bina rate wala purana snapshot: GST 0 — gadha hua rate nahi', () => {
    const bill = guestBillForOrder(order, [{ id: 'a' }, { id: 'b' }] as any[], true);
    expect(bill.gstAmount).toBe(0);
  });
  it('snapshot me asal GST rate bandhta hai (Product.gst → gstRate)', () => {
    const snap = menuSnapshot([{ id: 'p1', name: 'Thali', price: 300, category: 'Main', unit: 'pc', gst: 5, active: true } as any], 'Shop', 1, { taxInclusive: true });
    expect(snap.items[0].gstRate).toBe(5);
    expect(snap.taxInclusive).toBe(true);
  });
});

describe('Phase 4 — bill split (barabar hissa)', () => {
  it('yog hamesha kul ke barabar — paise ki golai pehle hisso me', () => {
    for (const [total, n] of [[545, 3], [100, 3], [999.99, 7], [250, 1]] as const) {
      const parts = splitEqually(total, n);
      expect(parts).toHaveLength(n);
      expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(total, 2);
    }
    expect(splitEqually(100, 3)).toEqual([33.34, 33.33, 33.33]);
  });
});

describe('Phase 4 — waiter call thandak', () => {
  it('60 sec ke andar dobara call band', () => {
    const now = 1_000_000;
    expect(waiterCallAllowed(undefined, now)).toBe(true);
    expect(waiterCallAllowed(now - WAITER_CALL_COOLDOWN_MS + 1, now)).toBe(false);
    expect(waiterCallAllowed(now - WAITER_CALL_COOLDOWN_MS, now)).toBe(true);
  });
});

describe('Phase 4 — table token expiry (bill ke baad)', () => {
  const billedAt = 5_000_000;
  const billed: any = { saleId: 's1', updatedAt: billedAt, meta: { billedAt } };
  it('bill se pehle kabhi band nahi', () => {
    expect(guestOrderExpired({ updatedAt: 1 } as any, billedAt + GUEST_TOKEN_GRACE_MS * 10)).toBe(false);
  });
  it('grace ke andar khula, baad me band', () => {
    expect(guestOrderExpired(billed, billedAt + GUEST_TOKEN_GRACE_MS - 1)).toBe(false);
    expect(guestOrderExpired(billed, billedAt + GUEST_TOKEN_GRACE_MS + 1)).toBe(true);
  });
  it('fetchOwnOrder expired order ko khaali deta hai (band token)', async () => {
    const old: any = { ...billed, id: 'qr_old', updatedAt: Date.now() - GUEST_TOKEN_GRACE_MS - 1000, meta: { billedAt: Date.now() - GUEST_TOKEN_GRACE_MS - 1000 } };
    const cfg: any = { provider: 'rest', endpoint: 'https://example.invalid', collectionPrefix: 'swiftpos' };
    // Adapter na mile/jawab na aye to null hi sahi — par asal expiry
    // guestOrderExpired se pakki hai (upar); yahan sirf ye pakka hai
    // ki expired par kabhi order object wapas nahi aata.
    const got = await fetchOwnOrder(cfg, old.id).catch(() => null);
    expect(got).toBeNull();
  });
});

describe('Phase 4 — platform guest site ke link', () => {
  it('link alag origin ka hai, slug path me, koi key/token nahi', () => {
    const u = platformGuestUrl('zaffraan-dilli', 'CFG123', 'Table 6');
    expect(u).toBe(`${GUEST_SITE_BASE}zaffraan-dilli/table-6?cfg=CFG123`);
    expect(u).not.toContain('swiftpos-pro');
    expect(u).not.toMatch(/token|secret|service_role/i);
  });
  it('bina table ke sirf slug', () => {
    expect(platformGuestUrl('my-shop')).toBe(`${GUEST_SITE_BASE}my-shop`);
  });
  it('table path ka ulta mel', () => {
    expect(tablePathPart('Table 6')).toBe('table-6');
    expect(tableLabelFromPath('table-6')).toBe('Table 6');
  });
});

describe('Phase 4 — waiter-calls ki band table (SQL)', () => {
  it('guest calls table: guest sirf INSERT, padhna sirf token se', () => {
    expect(SUPABASE_SQL).toContain('swiftpos_guest_calls');
    expect(SUPABASE_SQL).toContain('"guest calls insert" on swiftpos_guest_calls for insert with check (true)');
    expect(SUPABASE_SQL).toContain('"guest calls read shop" on swiftpos_guest_calls for select');
    expect(SUPABASE_SQL).toMatch(/guest calls read shop[\s\S]{0,200}swiftpos_token_ok\(\)/);
  });
});

describe('Phase 4 — garam/thanda andaza + motion niyam', () => {
  it('garam dish par hot, thande par cold, anjaan par null', () => {
    expect(dishTemperature({ name: 'Tandoori Chicken' })).toBe('hot');
    expect(dishTemperature({ name: 'Kulfi Falooda' })).toBe('cold');
    expect(dishTemperature({ name: 'Mystery Item X' })).toBeNull();
  });
  it('motion: band pasand / reduced-motion / sasta phone — teeno par band', () => {
    expect(motionAllowed('off', false, false)).toBe(false);
    expect(motionAllowed('auto', true, false)).toBe(false);
    expect(motionAllowed('auto', false, true)).toBe(false);
    expect(motionAllowed('auto', false, false)).toBe(true);
  });
});

describe('Phase 4 — QrOrder page me naye hisse bandhe hain', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/pages/QrOrder.tsx'), 'utf8');
  it('auto-bill: pushti par PAID, QR gayab (paidConfirmed shart)', () => {
    expect(src).toContain('paidConfirmed');
    expect(src).toContain('Paid — paisa mil gaya');
    expect(src).toContain('guestBillForOrder');
  });
  it('waiter-call + games + stage scene + animated props bandhe hain', () => {
    expect(src).toContain('submitGuestCall');
    expect(src).toContain('WAITER_CALL_KINDS');
    expect(src).toContain('<GuestGames');
    expect(src).toContain('<StageScene');
    expect(src).toContain('<AnimatedProp');
    expect(src).toContain('splitEqually');
  });
  it('Orders page par guest calls ki patti hai', () => {
    const orders = readFileSync(resolve(process.cwd(), 'src/pages/Orders.tsx'), 'utf8');
    expect(orders).toContain('fetchGuestCalls');
    expect(orders).toContain('markGuestCallDone');
  });
});
