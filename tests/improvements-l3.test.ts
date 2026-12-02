import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { branchBuckets, overviewTotals } from '../src/lib/overview';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(path.join(ROOT, 'src', p), 'utf8');

const NOW = new Date(); NOW.setHours(12, 0, 0, 0);
const today = NOW.getTime();
const yesterday = today - 86400000;
const sale = (id: string, total: number, ts: number, branchId?: string, status = 'completed'): any =>
  ({ id, invoiceNo: id, ts, lines: [], total, profit: 0, payMode: 'cash', status, branchId });
const branches: any[] = [
  { id: 'b2', name: 'Janakpuri', code: 'JNK', active: true, createdAt: 1 },
  { id: 'b1', name: 'Main', code: 'MAIN', active: true, isDefault: true, createdAt: 1 },
  { id: 'b3', name: 'Band Branch', code: 'OLD', active: false, createdAt: 1 },
];

/* L3 — Consolidated dashboard: saare ankde maujooda sales se,
 * branch stamp ke hisaab se; unstamped imaandaari se alag. */
describe('L3 — overview hisaab (koi nayi ginti nahi)', () => {
  it('branch buckets: default pehle, aaj/kul alag, void bahar', () => {
    const sales = [
      sale('s1', 500, today, 'b1'), sale('s2', 300, yesterday, 'b1'),
      sale('s3', 200, today, 'b2'), sale('s4', 999, today, 'b1', 'void'),
    ];
    const rows = branchBuckets(sales, branches, today);
    expect(rows[0].branch?.id).toBe('b1'); // default pehle
    expect(rows[0]).toMatchObject({ todayTotal: 500, todayBills: 1, allTotal: 800, allBills: 2 });
    expect(rows[1]).toMatchObject({ todayTotal: 200, allTotal: 200 });
    // band branch bina bikri ke card nahi banti
    expect(rows.some((r) => r.branch?.id === 'b3')).toBe(false);
  });

  it('bina stamp wali bikri alag unstamped hisse me — kisi branch par nahi chipakti', () => {
    const sales = [sale('s1', 150, today), sale('s2', 50, today, 'ghost-branch')];
    const rows = branchBuckets(sales, branches, today);
    const un = rows.find((r) => r.branch === null);
    expect(un).toMatchObject({ todayTotal: 200, allTotal: 200, allBills: 2 });
    expect(rows[rows.length - 1].branch).toBeNull(); // unstamped hamesha aakhir me
  });

  it('overview totals Dashboard ke aaj-wale niyam se milte hain (void bahar)', () => {
    const sales = [sale('s1', 500, today, 'b1'), sale('s2', 300, yesterday), sale('s3', 999, today, 'b2', 'void')];
    expect(overviewTotals(sales, today)).toEqual({ todayTotal: 500, todayBills: 1, allTotal: 800, allBills: 2 });
  });

  it('wiring: route + nav + har system me uplabdh', () => {
    expect(src('App.tsx')).toContain('path="/overview"');
    const nav = src('components/layout/nav.ts');
    expect(nav).toContain("path: '/overview', label: 'All Branches'");
    expect(nav).toContain("'/overview', '/welcome'");
  });
});
