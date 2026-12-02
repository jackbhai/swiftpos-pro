import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');

/* L1 — Onboarding ki gati: wizard 5 steps -> 3 steps (2 zaroori + 1
 * combined optional Extras), step-1 ke optional fields collapsed, aur
 * IntroAsk pehle bill (/pos) ke raaste me nahi aata. */
describe('L1 — wizard 3 steps, friction kam', () => {
  it('STEPS sirf 3 hain: Shop, System, Extras', () => {
    const w = src('pages/Welcome.tsx');
    expect(w).toContain("const STEPS = ['Shop', 'System', 'Extras']");
    expect(w).not.toContain("'Payments', 'Security']");
  });

  it('step-1 par sirf naam saamne — baaki fields More details ke peeche', () => {
    const w = src('pages/Welcome.tsx');
    expect(w).toContain("tt('More details (optional)')");
    expect(w).toContain('showDetails');
    // import ka raasta barkarar (owner niyam — apni file import wizard me hi)
    expect(w).toContain('importFile');
    // Extras step par optional hone ki saaf ghoshna
    expect(w).toContain('Everything here is optional');
  });

  it('IntroAsk /pos par ruka rehta hai, niyam waisa hi (ek baar, onboarded ke baad)', () => {
    const c = src('components/IntroAsk.tsx');
    expect(c).toContain('onboarded && !introAsked');
    expect(c).toContain("startsWith('/pos')");
    expect(c).toContain('!onPos');
  });
});
