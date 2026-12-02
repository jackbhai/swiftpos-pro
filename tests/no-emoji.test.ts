/**
 * GUARD — Owner rule (Dec 2026): software ki UI me kahin bhi emoji NAHI.
 * Har jagah asal brand logo (components/icons.tsx BrandLogo) ya bane hue
 * SVG icons (lucide / TradeIcon) chalenge.
 *
 * Scan ka daira: poori `src/` (ts/tsx).
 * Bahar rakhe gaye (owner ki dheel — BILL par emoji chalega):
 *  - src/lib/receipt.ts, src/lib/billLang.ts, src/lib/billImage.ts,
 *    src/lib/templates.ts — bill/receipt + WhatsApp-bill ki rendering.
 *  - Bill ka default footer "Thank you! Visit again 🙏" jahan settings/
 *    systems defaults me rehta hai — wahi ek string scan se pehle hata
 *    di jati hai; uske alawa un files me bhi emoji nahi chalega.
 * Typographic nishan (✓ ✕ ↑ ↓ → ₹ ★ ⌘ •) emoji nahi hain — allowed hain.
 * ProductImage ka legacy-emoji map unicode-escape me hai, isliye source
 * me literal emoji rakhe bina purane data ko icon me dikhaya jata hai.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(__dirname, '..', 'src');
const EXEMPT_FILES = new Set([
  'lib/receipt.ts',
  'lib/billLang.ts',
  'lib/billImage.ts',
  'lib/templates.ts',
]);
const BILL_FOOTER = 'Thank you! Visit again \u{1F64F}';

// Emoji: pictographs + emoji-presentation wale chinh. Allowed typographic
// nishan (2713 ✓, 2715–2718 ✕-parivar, 2605 ★) is jaanch se bahar hain.
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\uFE0F\u20E3\u2705\u2728\u2B50\u203C\u2049\u26A0\u{23E9}-\u{23FA}\u{2600}-\u{2604}\u{2606}-\u{26FF}\u{2700}-\u{2712}\u{2714}\u{2719}-\u{27BF}]/u;

function walk(dir: string, base: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (statSync(full).isDirectory()) out.push(...walk(full, rel));
    else if (/\.(ts|tsx)$/.test(name)) out.push(rel);
  }
  return out;
}

describe('No emoji in UI (owner rule)', () => {
  it('src ke kisi UI file me emoji nahi hai', () => {
    const bad: string[] = [];
    for (const rel of walk(SRC, '')) {
      if (EXEMPT_FILES.has(rel)) continue;
      const text = readFileSync(join(SRC, rel), 'utf-8').split(BILL_FOOTER).join('');
      const lines = text.split('\n');
      lines.forEach((line, i) => {
        const m = line.match(EMOJI_RE);
        if (m) bad.push(`${rel}:${i + 1}: ${m[0]} — ${line.trim().slice(0, 80)}`);
      });
    }
    expect(bad, `Emoji mile (icon/logo se badlo):\n${bad.join('\n')}`).toEqual([]);
  });
});
