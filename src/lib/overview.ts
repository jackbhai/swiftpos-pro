/** L3 — Consolidated (All Branches) view ka hisaab.
 * Koi NAYI ginti nahi: Dashboard/Reports jo sales padhte hain, wahi
 * sales yahan branch ke hisaab se baanti jati hain. Sale par branch
 * stamp `branchId` se aata hai (finalizeSale currentBranchId lagata
 * hai); jis sale par stamp nahi (purani bikri / branch banne se pehle
 * ki) wo imaandaari se alag "unstamped" hisse me dikhti hai — kisi
 * branch ke naam par chup-chaap nahi jodti. Void sale kahin nahi ginti. */
import type { Branch, Sale } from '@/db/types';

export interface BranchBucket {
  branch: Branch | null; // null = unstamped bucket
  todayTotal: number;
  todayBills: number;
  allTotal: number;
  allBills: number;
}

const live = (x: Sale) => x.status !== 'void';

export function startOfToday(now = Date.now()): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Har branch ka bucket + (zarurat ho to) unstamped bucket.
 * Order: default branch pehle, phir baaki naam ke hisaab se,
 * unstamped hamesha aakhir me. Bina bikri wali inactive branch
 * card nahi banti (shor nahi), par uski bikri ho to dikhegi. */
export function branchBuckets(sales: Sale[], branches: Branch[], now = Date.now()): BranchBucket[] {
  const t0 = startOfToday(now);
  const byId = new Map<string, BranchBucket>();
  const ordered = [...branches].sort((a, b) =>
    Number(b.isDefault ?? false) - Number(a.isDefault ?? false) || a.name.localeCompare(b.name));
  for (const b of ordered) byId.set(b.id, { branch: b, todayTotal: 0, todayBills: 0, allTotal: 0, allBills: 0 });
  let unstamped: BranchBucket | null = null;

  for (const x of sales) {
    if (!live(x)) continue;
    let bucket = x.branchId ? byId.get(x.branchId) : undefined;
    if (!bucket) {
      if (!unstamped) unstamped = { branch: null, todayTotal: 0, todayBills: 0, allTotal: 0, allBills: 0 };
      bucket = unstamped;
    }
    bucket.allTotal += x.total;
    bucket.allBills += 1;
    if (x.ts >= t0) {
      bucket.todayTotal += x.total;
      bucket.todayBills += 1;
    }
  }

  const out = ordered
    .map((b) => byId.get(b.id)!)
    .filter((b) => b.branch!.active || b.allBills > 0);
  if (unstamped && unstamped.allBills > 0) out.push(unstamped);
  return out;
}

/** Poori dukaan ke kul ankde (sab branches mila kar) — Dashboard ke
 * aaj-wale hisaab se mile hue (wahi sales, wahi void-niyam). */
export function overviewTotals(sales: Sale[], now = Date.now()) {
  const t0 = startOfToday(now);
  let todayTotal = 0, todayBills = 0, allTotal = 0, allBills = 0;
  for (const x of sales) {
    if (!live(x)) continue;
    allTotal += x.total;
    allBills += 1;
    if (x.ts >= t0) {
      todayTotal += x.total;
      todayBills += 1;
    }
  }
  return { todayTotal, todayBills, allTotal, allBills };
}
