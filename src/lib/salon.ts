import type { Appointment, Customer, PackageAccount, Sale } from '@/db/types';

/**
 * Salon depth (Phase I) — resource-aware booking, waitlist, membership
 * extras, win-back. Sab pure functions; pages inhe UI se jodti hain.
 * Freedom First: takrao hamesha WARNING hai — block sirf malik ke
 * `blockResourceConflict` toggle par (lib/freedom.conflictGate).
 */

export interface Conflict { kind: 'staff' | 'resource'; withName: string; service: string; ts: number }

/** Ek naye/edit appointment ke takrao: wahi staff YA wahi resource,
 *  overlapping samay par, kisi aur active booking ke saath. */
export function appointmentConflicts(
  appts: Appointment[], cand: Pick<Appointment, 'ts' | 'durationMin' | 'staffId' | 'resourceId' | 'id'>,
): Conflict[] {
  const start = cand.ts, end = cand.ts + Math.max(5, cand.durationMin || 30) * 60000;
  const out: Conflict[] = [];
  for (const a of appts) {
    if (a.id === cand.id || ['cancelled', 'no-show'].includes(a.status)) continue;
    const aEnd = a.ts + Math.max(5, a.durationMin || 30) * 60000;
    if (!(start < aEnd && a.ts < end)) continue;
    if (cand.staffId && a.staffId === cand.staffId) out.push({ kind: 'staff', withName: a.staffName ?? 'Staff', service: a.service, ts: a.ts });
    if (cand.resourceId && a.resourceId === cand.resourceId) out.push({ kind: 'resource', withName: a.resourceName ?? 'Resource', service: a.service, ts: a.ts });
  }
  return out;
}

/** Package abhi band (frozen) hai? */
export const packageFrozen = (a: PackageAccount, now = Date.now()) => !!a.frozenUntil && a.frozenUntil > now;

/** Freeze ke baad ki nayi expiry — validity utne hi din aage badhti hai. */
export function freezeResult(a: PackageAccount, days: number, now = Date.now()): Partial<PackageAccount> {
  const until = now + days * 864e5;
  return {
    frozenUntil: until,
    frozenDays: (a.frozenDays ?? 0) + days,
    expiresAt: a.expiresAt ? a.expiresAt + days * 864e5 : undefined,
  };
}

/** Package transfer: bachi hui visits naye customer ke naam — purana
 *  account band (0 visits), naya account utni visits ke saath. */
export function transferPackage(
  a: PackageAccount, to: { id: string; name: string }, newId: string, now = Date.now(),
): { closeOld: PackageAccount; createNew: PackageAccount } {
  const remaining = Math.max(0, a.totalVisits - a.usedVisits);
  return {
    closeOld: { ...a, usedVisits: a.totalVisits },
    createNew: {
      id: newId, customerId: to.id, customerName: to.name,
      packageProductId: a.packageProductId, packageName: a.packageName,
      serviceId: a.serviceId, serviceName: a.serviceName,
      totalVisits: remaining, usedVisits: 0,
      saleId: a.saleId, invoiceNo: a.invoiceNo, ts: now,
      expiresAt: a.expiresAt, transferredFrom: a.customerName,
    },
  };
}

/** Dunning — package liya, visits bachi hain, par customer arse se
 *  aaya nahi: reminder list (packages yahan manual-payment hain, isliye
 *  ye "payment fail" ki jagah due-visit reminder hai). */
export interface PackageDue { account: PackageAccount; daysSince: number; remaining: number }
export function packageDunning(accounts: PackageAccount[], sales: Sale[], inactiveDays = 30, now = Date.now()): PackageDue[] {
  const lastVisit = new Map<string, number>();
  for (const x of sales) if (x.customerId) lastVisit.set(x.customerId, Math.max(lastVisit.get(x.customerId) ?? 0, x.ts));
  return accounts
    .filter((a) => a.totalVisits > a.usedVisits && !packageFrozen(a, now))
    .map((a) => {
      const lv = Math.max(lastVisit.get(a.customerId) ?? 0, a.ts);
      return { account: a, daysSince: Math.floor((now - lv) / 864e5), remaining: a.totalVisits - a.usedVisits };
    })
    .filter((d) => d.daysSince >= inactiveDays)
    .sort((a, b) => b.daysSince - a.daysSince);
}

export type WinbackBucket = 30 | 60 | 90;
export interface WinbackRow { customer: Customer; days: number; bucket: WinbackBucket }

/** Win-back segments: 30/60/90+ din se gayab customers, bucket-wise.
 *  Bucket = sabse bada milestone jo paar ho gaya (90 > 60 > 30). */
export function winbackSegments(customers: Customer[], sales: Sale[], now = Date.now()): WinbackRow[] {
  const lastVisit = new Map<string, number>();
  for (const x of sales) if (x.customerId) lastVisit.set(x.customerId, Math.max(lastVisit.get(x.customerId) ?? 0, x.ts));
  const out: WinbackRow[] = [];
  for ( const c of customers) {
    if (c.blocked || !c.phone) continue;
    const lv = lastVisit.get(c.id) || c.lastVisit || 0;
    if (!lv) continue;
    const days = Math.floor((now - lv) / 864e5);
    if (days < 30) continue;
    out.push({ customer: c, days, bucket: days >= 90 ? 90 : days >= 60 ? 60 : 30 });
  }
  return out.sort((a, b) => b.days - a.days);
}

/** Win-back WhatsApp text — bucket ke hisaab se gehra hota offer. */
export function winbackMessage(r: WinbackRow, shopName: string): string {
  const offer = r.bucket === 90 ? 'aapke liye khaas 20% off rakha hai' : r.bucket === 60 ? 'aapke liye 15% off rakha hai' : 'aapke liye ek chhota sa welcome-back offer hai';
  return `Namaste ${r.customer.name}, ${shopName} se — ${r.days} din ho gaye aap aaye nahi, hum aapko yaad kar rahe hain! Is hafte aaiye, ${offer}. Appointment ke liye bas reply kar dijiye.`;
}

/** Review funnel ka WhatsApp text (bill/appointment ke baad, opt-in). */
export function reviewMessage(customerName: string, shopName: string, reviewLink: string): string {
  return `Namaste ${customerName}, ${shopName} aane ke liye dhanyavaad! Agar seva achhi lagi to ek chhota sa review humein bahut madad karega: ${reviewLink}`;
}
