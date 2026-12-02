import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');

/* L4 — English mode safai: pehchane hue kachche Hinglish hisse ab
 * shabdkosh (i18n) se guzarte hain, taaki English mode me English,
 * Hindi me Hindi aur Hinglish me wahi purani boli dikhe. (WhatsApp
 * reminder jaise customer-facing message templates aur print
 * documents is dayre se bahar hain — pehle se tay niyam.) */
describe('L4 — kachche Hinglish strings shabdkosh me', () => {
  it('CategoryManager: koi unwired Hinglish nahi bacha', () => {
    const c = src('components/CategoryManager.tsx');
    for (const raw of ['Category ka naam likho', 'pehle se list me hai`', 'Ho gaya</button>', 'Nayi category — jaise', 'Delete pakka', 'Ek bhi category nahi'])
      expect(c).not.toContain(raw);
    expect(c).toContain("tt('Enter a category name')");
    expect(c).toContain("tt('Done')");
    expect(c).toContain("tt('Confirm delete')");
  });

  it('Ledger: title/sub/delete-flow shabdkosh se', () => {
    const l = src('pages/Ledger.tsx');
    expect(l).not.toContain('title="Khata / ledger"');
    expect(l).not.toContain('Sab hisaab clear hai ');
    expect(l).not.toContain("toast('Entry wapas aa gayi')");
    expect(l).toContain("tt('Khata / ledger')");
    expect(l).toContain("tt('Entry restored')");
    expect(l).toContain("tt('Delete entry')");
  });

  it('Customers: dunning card shabdkosh se (WA message template dayre se bahar)', () => {
    const c = src('pages/Customers.tsx');
    expect(c).not.toContain('visits bachi hain, customer 30+ din se nahi aaya</p>');
    expect(c).not.toContain('> Yaad dilao</button>');
    expect(c).toContain("tt('Remind')");
  });

  it('DataTabs: backup/testing hisse shabdkosh se; dono seed raaste barkarar', () => {
    const d = src('pages/settings/DataTabs.tsx');
    for (const raw of ['sub="Ye formats', 'sub="App khulne par', 'label="Auto backup kitni baar', 'sub="Do alag raaste', "toast('Copy nahi ho paya'"])
      expect(d).not.toContain(raw);
    expect(d).toContain("tt('Testing: add 100 main items')");
    expect(d).toContain("tt('Load the full demo store (old one)')");
    expect(d).toContain('seedIfEmpty(true)');
  });
});
