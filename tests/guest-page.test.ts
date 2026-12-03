import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isLockExemptPath, shouldRelockAfterAway, AWAY_RELOCK_MS } from '../src/lib/pin';
import { shopGuestUrl, viewOnlyMenuUrl, guestMenuUrl, menuSnapshot } from '../src/lib/qrorder';

const root = process.cwd();
const src = (p: string) => readFileSync(resolve(root, p), 'utf8');

describe('standalone guest page — POS us pate par hai hi nahi', () => {
  it('menu.html alag entry hai aur vite dono entry banata hai', () => {
    expect(existsSync(resolve(root, 'menu.html'))).toBe(true);
    expect(src('menu.html')).toContain('/src/guest-main.tsx');
    const vite = src('vite.config.ts');
    expect(vite).toContain("menu: path.resolve(__dirname, 'menu.html')");
    expect(vite).toContain("main: path.resolve(__dirname, 'index.html')");
  });

  it('guest entry SIRF QrOrder kheenchti hai — App/AppShell/POS pages nahi', () => {
    const g = src('src/guest-main.tsx');
    const imports = g.split('\n').filter((l) => l.startsWith('import')).join('\n');
    expect(imports).toContain("from './pages/QrOrder'");
    expect(imports).not.toContain('AppShell');
    expect(imports).not.toContain("from './App'");
    expect(imports).not.toContain('pages/POS');
    expect(imports).not.toContain('pages/Settings');
    expect(imports).not.toContain('pages/Menu');
    // search params ko hash roop me badalna yahi hota hai
    expect(g).toContain('#/order');
  });

  it('naye QR menu.html par jate hain; purana #/order rasta barkarar hai', () => {
    expect(shopGuestUrl('https://x.github.io/app/', 'my-shop')).toBe('https://x.github.io/app/menu.html?s=my-shop');
    const snap = menuSnapshot([{ id: 'p1', name: 'Dal', price: 100, category: 'Main', unit: 'plate' } as any], 'S', 1, {});
    expect(viewOnlyMenuUrl('https://x.github.io/app/', snap)).toContain('menu.html?');
    // peeche-compatible: purana helper ab bhi #/order deta hai
    expect(guestMenuUrl('https://x.github.io/app/')).toContain('#/order');
    // service worker guest page ko bhi cache karta hai
    expect(src('public/sw.js')).toContain("'./menu.html'");
  });

  it('Tables ke table-QR bhi naye alag page ke bante hain', () => {
    const t = src('src/pages/Tables.tsx');
    expect(t).toContain('shopGuestUrl');
    expect(t).not.toContain('qrOrderUrl(');
  });
});

describe('PIN lock ka daira — POS band, kiosk/guest khula', () => {
  it('kiosk routes exempt hain, POS routes nahi', () => {
    expect(isLockExemptPath('/live/kitchen')).toBe(true);
    expect(isLockExemptPath('/live/board')).toBe(true);
    expect(isLockExemptPath('/display')).toBe(true);
    expect(isLockExemptPath('/')).toBe(false);
    expect(isLockExemptPath('/pos')).toBe(false);
    expect(isLockExemptPath('/settings')).toBe(false);
    expect(isLockExemptPath('/menu')).toBe(false);
  });

  it('band rehne ke baad relock: 5 minute ki hadd, PIN bina kabhi nahi', () => {
    const t0 = 1_000_000;
    expect(shouldRelockAfterAway(t0, t0 + AWAY_RELOCK_MS - 1, true)).toBe(false);
    expect(shouldRelockAfterAway(t0, t0 + AWAY_RELOCK_MS, true)).toBe(true);
    expect(shouldRelockAfterAway(t0, t0 + AWAY_RELOCK_MS * 4, false)).toBe(false);
    expect(shouldRelockAfterAway(0, t0 + AWAY_RELOCK_MS * 4, true)).toBe(false);
  });

  it('LockScreen boot-lock lagata hai aur guest/kiosk ko chhodta hai', () => {
    const l = src('src/components/layout/LockScreen.tsx');
    expect(l).toContain('isLockExemptPath');
    expect(l).toContain('sessionUnlocked');
    expect(l).toContain('shouldRelockAfterAway');
    // Publish Centre PIN sujhav deta hai, Settings ke security tab tak
    const m = src('src/pages/Menu.tsx');
    expect(m).toContain('Menu live hai — POS ko PIN se band karna behtar rahega');
    expect(m).toContain('/settings?tab=security');
  });
});

describe('guest menu — scroll + khoj/filter (owner ki phone-shikayat, Dec 2026)', () => {
  it('QrOrder ka root KHUD scroll container hai (global overflow:hidden se menu atakta tha)', () => {
    const q = src('src/pages/QrOrder.tsx');
    // Root div par h-[100dvh] + overflow-y-auto hona lazmi hai — sirf
    // min-h wala root global bandish (html/body/#root overflow:hidden)
    // ke neeche kabhi scroll nahi hota; lab ke full-page screenshot ye
    // pakad hi nahi sakte, isliye bandish yahi test se band hai.
    expect(q).toContain('ref={scrollRef}');
    expect(q).toContain('h-[100dvh] overflow-y-auto');
    expect(q).not.toContain('className="min-h-[100dvh] bg-amoled');
  });

  it('khoj, veg/non-veg/egg filter aur category chips (scroll-spy) maujood hain', () => {
    const q = src('src/pages/QrOrder.tsx');
    expect(q).toContain("tt('Dish ka naam dhundo…')");
    expect(q).toContain('foodFilter');
    expect(q).toContain('visibleCats');
    expect(q).toContain('scrollToCat');
    expect(q).toContain('IntersectionObserver');
    expect(q).toContain("tt('Kuch nahi mila')");
    expect(q).toContain("tt('Filter saaf karo')");
  });

  it('donut doodle ka path poora hai (kata hua path console error deta tha)', () => {
    const art = src('src/lib/menuArt.ts');
    expect(art).not.toContain('-3.5-3.5-5');
  });
});
