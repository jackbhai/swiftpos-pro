/**
 * Fix Wave 1 (QA report ke baad, owner-approved):
 *  1. Nakli data — khaali install par silent seed BAND. Demo sirf owner ke
 *     khud chune par (wizard ka demo vikalp / Settings ka button / tests).
 *  2. "Copied" ka jhootha toast — saari copy ek helper se; fail par error.
 *  3. Feedback ka nakli Google-review placeholder — kabhi render nahi.
 *  4. Dead code — typecheck --noUnusedLocals alag se CI-jaisa check yahan
 *     nahi, uska saboot `tsc` run hai; yahan sirf bartav wala hissa.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from '../src/db/db';
import { seedIfEmpty } from '../src/db/seed';
import { copyText, copyWithToast } from '../src/lib/clipboard';
import { useUI } from '../src/store/ui';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');

describe('FIX 1 — silent seed band', () => {
  beforeEach(async () => {
    await Promise.all([
      db.products.clear(), db.customers.clear(), db.vendors.clear(),
      db.sales.clear(), db.coupons.clear(), db.staff.clear(),
    ]);
  });

  it('boot path (main.tsx) me seedIfEmpty ka koi call/import nahi', () => {
    const main = src('main.tsx');
    expect(main).not.toContain('seedIfEmpty');
    expect(main).toContain('migrateStoredPins'); // PIN migration salamat
  });

  it('khaali DB bina kisi seed call ke khaali hi rehta hai (0 nakli record)', async () => {
    expect(await db.products.count()).toBe(0);
    expect(await db.customers.count()).toBe(0);
    expect(await db.sales.count()).toBe(0);
    expect(await db.vendors.count()).toBe(0);
  });

  it('wizard me seed/demo ka KOI option nahi (owner niyam 1 — sab 0 se)', () => {
    const w = src('pages/Welcome.tsx');
    expect(w).not.toContain('seedIfEmpty');
    expect(w).not.toContain('wantDemo');
    expect(w).not.toContain('Demo store');
    expect(w).not.toContain('Demo —');
    expect(w).not.toContain('catalog-'); // bundled demo catalogues bhi starting me nahi
  });

  it('explicit demo seed (wizard/Settings ka raasta) ab bhi poora demo bharata hai', async () => {
    const did = await seedIfEmpty(true);
    expect(did).toBe(true);
    expect(await db.products.count()).toBeGreaterThan(40);
    expect(await db.customers.count()).toBeGreaterThan(0);
    expect(await db.sales.count()).toBeGreaterThan(0); // 60 din ki sample bikri — SIRF demo me
  });

  it('Settings ka poora demo store BARKARAR hai (naye label ke saath)', () => {
    const d = src('pages/settings/DataTabs.tsx');
    expect(d).toContain('seedIfEmpty(true)');
    expect(d).toContain("tt('Load the full demo store (old one)')"); // L4: label shabdkosh me gaya
  });
});

describe('FIX 2 — clipboard helper (imaandaar Copied)', () => {
  const realClipboard = (navigator as any).clipboard;
  let execCmd: any;
  beforeEach(() => {
    useUI.setState({ toasts: [] });
    execCmd = (document as any).execCommand;
    // jsdom me isSecureContext false rehta hai — asal browser (https/localhost)
    // ki halat test ke liye true rakho; LAN-http wala test ise false karega.
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  });
  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', { value: realClipboard, configurable: true });
    (document as any).execCommand = execCmd;
  });
  const setClipboard = (v: any) => Object.defineProperty(navigator, 'clipboard', { value: v, configurable: true });

  it('clipboard API safal → true', async () => {
    setClipboard({ writeText: vi.fn(async () => {}) });
    await expect(copyText('hello')).resolves.toBe(true);
  });

  it('clipboard API fail → execCommand fallback se true', async () => {
    setClipboard({ writeText: vi.fn(async () => { throw new Error('denied'); }) });
    (document as any).execCommand = vi.fn(() => true);
    await expect(copyText('hello')).resolves.toBe(true);
  });

  it('LAN http jaisi halat (clipboard API hi nahi) → fallback chalta hai', async () => {
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    setClipboard(undefined);
    (document as any).execCommand = vi.fn(() => true);
    await expect(copyText('hello')).resolves.toBe(true);
  });

  it('dono fail → false, aur copyWithToast ERROR toast deta hai (jhootha Copied nahi)', async () => {
    setClipboard({ writeText: vi.fn(async () => { throw new Error('denied'); }) });
    (document as any).execCommand = vi.fn(() => false);
    await expect(copyText('hello')).resolves.toBe(false);
    await expect(copyWithToast('hello', 'Copied')).resolves.toBe(false);
    const toasts = useUI.getState().toasts;
    expect(toasts.some((t) => t.kind === 'err')).toBe(true);
    expect(toasts.some((t) => t.msg === 'Copied')).toBe(false);
  });

  it('safal copy par hi ok toast', async () => {
    setClipboard({ writeText: vi.fn(async () => {}) });
    await expect(copyWithToast('hello', 'Copied')).resolves.toBe(true);
    expect(useUI.getState().toasts.some((t) => t.msg === 'Copied' && t.kind === 'ok')).toBe(true);
  });

  it('src me helper ke bahar koi seedha navigator.clipboard call nahi bacha', () => {
    const files = [
      'components/pos/ReceiptModal.tsx', 'components/pos/ShareBillModal.tsx', 'components/pos/UpiPay.tsx',
      'pages/Campaigns.tsx', 'pages/Diagnostics.tsx', 'pages/Loyalty.tsx', 'pages/Reminders.tsx',
      'pages/Cloud.tsx', 'pages/settings/DataTabs.tsx', 'pages/settings/PaymentsTab.tsx',
      'pages/settings/TemplatesTab.tsx', 'pages/settings/IntegrationsTab.tsx',
    ];
    for (const f of files) expect(src(f), f).not.toContain('navigator.clipboard');
  });
});

describe('FIX 3 — Feedback nakli review link', () => {
  it('placeholder kabhi default value nahi banta', () => {
    const f = src('pages/Feedback.tsx');
    expect(f).not.toMatch(/useState\('https:\/\/g\.page\/r\/your-google-review-link'\)/);
    expect(f).toContain('googleReviewLink'); // asal source: Settings wali value
    expect(f).toContain('Abhi koi Google review link set nahi hai'); // imaandaar khaali halat
  });
});
