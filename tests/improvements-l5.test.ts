import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { customerArea, recoverySheet, NO_AREA } from '../src/lib/distributor';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');
const cust = (id: string, credit: number, extra: any = {}): any =>
  ({ id, name: id, phone: '98', points: 0, credit, totalSpend: 0, visits: 0, createdAt: 1, ...extra });

/* L5 — Distributor mode (halka): recovery sheet maujooda khata se;
 * area tags/address se (customer record me area field hai hi nahi). */
describe('L5 — recovery sheet (khata se, naya hisaab nahi)', () => {
  it('area: tag sabse pehle, phir address ka niyam', () => {
    expect(customerArea(cust('a', 0, { tags: ['Route 4'], address: 'WZ-1, Delhi' }))).toBe('Route 4');
    expect(customerArea(cust('a', 0, { address: 'WZ-10, Uttam Nagar, Delhi 110059' }))).toBe('Uttam Nagar');
    expect(customerArea(cust('a', 0, { address: 'Janakpuri, Delhi' }))).toBe('Janakpuri');
    expect(customerArea(cust('a', 0, { address: 'WZ-10, Uttam Nagar' }))).toBe('Uttam Nagar');
    expect(customerArea(cust('a', 0, { address: 'Sector 9, Rohini' }))).toBe('Rohini');
    expect(customerArea(cust('a', 0, {}))).toBe(NO_AREA);
  });

  it('sheet: sirf credit > 0, area kul ke hisaab se, andar bada bakaya pehle; kul yog receivable se milta hai', () => {
    const list = [
      cust('ramesh', 1250, { address: 'WZ-10, Uttam Nagar' }),
      cust('sunita', 480, { address: 'B-2, Uttam Nagar' }),
      cust('salim', 2300, { address: 'Janakpuri, Delhi' }),
      cust('advance-wala', -500, { address: 'Janakpuri, Delhi' }),
      cust('clear', 0, {}),
    ];
    const sh = recoverySheet(list);
    expect(sh.count).toBe(3);
    expect(sh.totalDue).toBe(4030);
    expect(sh.areas[0].area).toBe('Janakpuri'); // 2300 > 1730
    expect(sh.areas[1]).toMatchObject({ area: 'Uttam Nagar', total: 1730 });
    expect(sh.areas[1].rows.map((r) => r.customer.id)).toEqual(['ramesh', 'sunita']);
  });

  it('wiring: Ledger me Recovery tab + print + Quotes order-book link', () => {
    const l = src('pages/Ledger.tsx');
    expect(l).toContain("tt('Recovery Sheet')");
    expect(l).toContain('recoverySheet(');
    expect(l).toContain('printRecovery');
    expect(l).toContain('to="/quotes"');
  });
});
