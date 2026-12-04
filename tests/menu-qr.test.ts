import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { guestMenuUrl, tableGuestUrl, qrOrderUrl, encodeQrCfg, decodeQrCfg } from '../src/lib/qrorder';

/* Owner ke phone par pakda gaya bug: Menu page ka QR app ke root
 * (POS) ko encode karta tha — scan = pura POS. In tests se band hai
 * ki QR ka default hamesha band guest page (#/order) hi rahe. */
describe('Menu QR — default hamesha guest menu, POS kabhi nahi', () => {
  const base = 'https://jackbhai.github.io/swiftpos-pro/';

  it('guestMenuUrl #/order route par jata hai, root par nahi', () => {
    const u = guestMenuUrl(base);
    expect(u).toBe(`${base}#/order`);
    expect(u).not.toBe(base);
    expect(u).not.toBe('https://jackbhai.github.io/swiftpos-pro');
  });

  it('cfg ke saath published snapshot wala guest URL banta hai', () => {
    const cfg = encodeQrCfg({ provider: 'supabase', url: 'https://x.supabase.co', anonKey: 'anon' } as any, 'Momo Point');
    const u = guestMenuUrl(`${base}#/menu`, cfg);
    expect(u.startsWith(`${base}#/order?cfg=`)).toBe(true);
    const param = u.split('cfg=')[1];
    expect(decodeQrCfg(param)?.shop).toBe('Momo Point');
    expect(decodeQrCfg(param)?.cfg.provider).toBe('supabase');
  });

  it('tableGuestUrl me table bandha rehta hai — cfg ke saath aur bina bhi', () => {
    const cfg = encodeQrCfg({ provider: 'supabase', url: 'https://x.supabase.co', anonKey: 'anon' } as any, 'S');
    expect(tableGuestUrl(base, 'Table 5', cfg)).toBe(qrOrderUrl(base, 'Table 5', cfg));
    expect(tableGuestUrl(base, 'Table 5', cfg)).toContain('#/order?t=Table%205&cfg=');
    expect(tableGuestUrl(base, 'Table 5')).toBe(`${base}#/order?t=Table%205`);
    expect(tableGuestUrl(base, 'Table 5')).not.toBe(base);
  });

  it('Menu.tsx me purana root default gayab hai aur guest default maujood hai', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/pages/Menu.tsx'), 'utf8');
    expect(src).not.toContain('location.origin + location.pathname');
    // Phase 4 ke baad QR Studio ALAG platform guest site ke
    // platformGuestUrl se banta hai — default phir bhi band guest
    // page hi hai, POS ka root kabhi nahi.
    expect(src).toContain('platformGuestUrl');
    expect(src).toContain('GUEST_SITE_BASE');
    expect(src).toContain('App ka guest menu (suggested)');
    expect(src).toContain('Har table ka alag QR');
  });
});
