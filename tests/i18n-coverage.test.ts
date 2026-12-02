import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { t, tf, dictSize } from '../src/lib/i18n';
import { NAV } from '../src/components/layout/nav';
import { productFieldLabel, PRODUCT_FORM_FIELDS } from '../src/lib/productFormFields';
import { useSettings, shopNow } from '../src/store/settings';
import { getProfile } from '../src/lib/shopProfiles';

const ROOT = path.join(__dirname, '..');
const i18nSrc = fs.readFileSync(path.join(ROOT, 'src/lib/i18n.ts'), 'utf8');

/** i18n.ts ke dono shabdkosh source se parse karo (dicts export nahi hote). */
function parseDict(name: string): Record<string, string> {
  const m = i18nSrc.match(new RegExp(`const ${name}: Record<string, string> = \\{([\\s\\S]*?)\\n\\};`));
  if (!m) throw new Error(`dict ${name} nahi mila`);
  const d: Record<string, string> = {};
  const re = /(?:'((?:[^'\\]|\\.)*)'|(\w+))\s*:\s*'((?:[^'\\]|\\.)*)'/g;
  let mm: RegExpExecArray | null;
  while ((mm = re.exec(m[1]))) {
    const k = (mm[1] !== undefined ? mm[1] : mm[2]).replace(/\\'/g, "'");
    d[k] = mm[3].replace(/\\'/g, "'");
  }
  return d;
}
const HI = parseDict('HI');
const HG = parseDict('HINGLISH');

const placeholders = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) || []).sort().join(',');

describe('i18n shabdkosh — integrity', () => {
  it('dono dicts ki key-set ek hai, koi khaali anuvaad nahi', () => {
    const hiKeys = Object.keys(HI), hgKeys = Object.keys(HG);
    expect(hiKeys.length).toBeGreaterThan(3000);
    expect(new Set(hiKeys)).toEqual(new Set(hgKeys));
    for (const k of hiKeys) {
      expect(HI[k].trim(), `HI khaali: ${k}`).not.toBe('');
      expect(HG[k].trim(), `HG khaali: ${k}`).not.toBe('');
    }
    expect(dictSize('hi')).toBe(hiKeys.length);
    expect(dictSize('hinglish')).toBe(hgKeys.length);
  });

  it('har key ke placeholders teeno (key/HI/HG) me same hain', () => {
    for (const k of Object.keys(HI)) {
      expect(placeholders(HI[k]), `HI placeholder mismatch: ${k}`).toBe(placeholders(k));
      expect(placeholders(HG[k]), `HG placeholder mismatch: ${k}`).toBe(placeholders(k));
    }
  });

  it('t()/tf() runtime par sahi bhasha deta hai', () => {
    useSettings.setState({ language: 'hi' } as any);
    expect(t('Dashboard')).toBe(HI['Dashboard']);
    expect(tf('✓ {name} added — {qty} {unit} in cart', { name: 'Chini', qty: 2, unit: 'kg' }))
      .toContain('जुड़ गया');
    useSettings.setState({ language: 'hinglish' } as any);
    expect(t('Dashboard')).toBe(HG['Dashboard']);
    useSettings.setState({ language: 'en' } as any);
    expect(t('Dashboard')).toBe('Dashboard');
  });
});

describe('i18n coverage — code me wired har literal key ka anuvaad hai', () => {
  it('pages/components ke saare tt/tf/t literal keys dono dicts me hain', () => {
    const dirs = ['src/pages', 'src/components'];
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
        const p = `${d}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name)) files.push(p);
      }
    };
    dirs.forEach(walk);
    const missing: string[] = [];
    let wired = 0;
    for (const f of files) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      if (!src.includes('lib/i18n')) continue;
      const re = /\b(?:tt|tf|t)\(\s*'((?:[^'\\]|\\.)*)'|\b(?:tt|tf|t)\(\s*"((?:[^"\\]|\\.)*)"/g;
      let mm: RegExpExecArray | null;
      while ((mm = re.exec(src))) {
        const key = (mm[1] !== undefined ? mm[1] : mm[2]).replace(/\\'/g, "'");
        wired++;
        if (!(key in HI) || !(key in HG)) missing.push(`${f}: ${key}`);
      }
    }
    expect(wired).toBeGreaterThan(2500);
    expect(missing).toEqual([]);
  });

  it('saare NAV labels + groups teeno bhashaon me hain', () => {
    const labels = new Set<string>();
    for (const item of NAV as any[]) {
      if (item.label) labels.add(item.label);
      if (item.group) labels.add(item.group);
      for (const c of item.children || []) if (c.label) labels.add(c.label);
    }
    expect(labels.size).toBeGreaterThan(50);
    for (const l of labels) {
      expect(HI[l], `HI missing nav: ${l}`).toBeTruthy();
      expect(HG[l], `HG missing nav: ${l}`).toBeTruthy();
    }
  });
});

describe('i18n — terms aur product-form labels bhi shabdkosh se', () => {
  it('saare trade terms (har profile) dono dicts me hain', () => {
    const types = ['kirana', 'pharmacy', 'restaurant', 'cafe', 'salon', 'sweets', 'bakery', 'electronics', 'fashion', 'garage', 'wholesale'] as const;
    for (const ty of types) {
      const terms = (getProfile as any)(ty).terms as Record<string, string>;
      for (const v of Object.values(terms)) {
        expect(HI[v], `HI missing term: ${v}`).toBeTruthy();
        expect(HG[v], `HG missing term: ${v}`).toBeTruthy();
      }
    }
  });

  it('productFieldLabel Hindi mode me anuvaad deta hai', () => {
    useSettings.setState({ language: 'hi' } as any);
    for (const f of PRODUCT_FORM_FIELDS) {
      const label = productFieldLabel('kirana', f, 'Supplier');
      expect(label.trim()).not.toBe('');
    }
    expect(productFieldLabel('pharmacy', 'salt')).toBe(HI['Salt / composition']);
    expect(productFieldLabel('garage', 'sku')).toBe(HI['Part number (OEM)']);
    useSettings.setState({ language: 'en' } as any);
    expect(productFieldLabel('pharmacy', 'salt')).toBe('Salt / composition');
  });

  it('shopNow() ke terms Hindi mode me anuvaadit aate hain', () => {
    useSettings.setState({ language: 'hi', shopType: 'pharmacy' } as any);
    const { terms } = shopNow();
    expect(terms.customer).toBe(HI['Patient']);
    expect(terms.vendor).toBe(HI['Distributor']);
    useSettings.setState({ language: 'en', shopType: 'kirana' } as any);
  });
});
