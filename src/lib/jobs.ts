import type { Product, Sale, ServiceJob } from '@/db/types';
import { money } from './format';

/**
 * Service-pipeline depth (Phase E4) for garage + electronics: the
 * four-stage customer-facing pipeline over the existing ServiceJob
 * statuses, service-due reminders, and the electronics warranty register.
 */

/** Customer-facing stages: Received → In progress → Ready → Delivered. */
export const JOB_STAGES = ['Received', 'In progress', 'Ready', 'Delivered'] as const;

export function jobStage(status: ServiceJob['status']): number {
  switch (status) {
    case 'received': return 0;
    case 'diagnosing': case 'awaiting-parts': case 'repairing': return 1;
    case 'ready': return 2;
    case 'delivered': return 3;
    default: return -1; // returned
  }
}

export const jobStageLabel = (status: ServiceJob['status']) =>
  status === 'returned' ? 'Returned' : JOB_STAGES[Math.max(0, jobStage(status))];

export function jobWhatsApp(job: ServiceJob, shopName: string, currency = '₹'): string {
  const stage = jobStageLabel(job.status);
  const bal = Math.max(0, (job.finalAmount ?? job.estimate) - job.advance);
  if (job.status === 'ready') {
    return `Namaste ${job.customerName}, aapka ${job.item} (${job.jobNo}) taiyaar hai. Balance ${money(bal, currency)} — ${shopName} se collect kar lijiye.`;
  }
  if (job.status === 'delivered') {
    return `Namaste ${job.customerName}, aapka ${job.item} (${job.jobNo}) deliver ho gaya. ${shopName} ko chunne ke liye dhanyavaad!`;
  }
  return `Namaste ${job.customerName}, aapke ${job.item} (${job.jobNo}) ka status: ${stage}. — ${shopName}`;
}

export interface ServiceDue { job: ServiceJob; dueTs: number; overdueDays: number }

/** Delivered jobs whose next service falls due within the window
 *  (overdue included). Interval: job.dueDays → the billed service
 *  product's serviceDueDays is not tracked on jobs, so the shop default
 *  from settings is the fallback. */
export function serviceDueList(jobs: ServiceJob[], defaultDays: number, now = Date.now(), withinDays = 30): ServiceDue[] {
  const horizon = now + withinDays * 864e5;
  return jobs
    .filter((j) => j.status === 'delivered' && j.deliveredAt)
    .map((j) => {
      const days = j.dueDays && j.dueDays > 0 ? j.dueDays : defaultDays;
      const dueTs = (j.deliveredAt as number) + days * 864e5;
      return { job: j, dueTs, overdueDays: Math.max(0, Math.floor((now - dueTs) / 864e5)) };
    })
    .filter((d) => d.dueTs <= horizon)
    .sort((a, b) => a.dueTs - b.dueTs);
}

export function serviceDueMessage(d: ServiceDue, shopName: string): string {
  const j = d.job;
  return `Namaste ${j.customerName}, ${shopName} se reminder: aapke ${j.item} ki service due hai${d.overdueDays > 0 ? ` (${d.overdueDays} din pehle)` : ''}. Time par service se gaadi/item lambaa chalega — appointment ke liye reply kijiye.`;
}

/* ---------------- Warranty register (electronics) ---------------- */

export interface WarrantyRow {
  serial: string; productId: string; productName: string;
  customerName: string; invoiceNo: string; saleTs: number;
  months: number; tillTs: number; inWarranty: boolean;
}

/** Every serialised unit ever sold, with its warranty end date. Built
 *  from sale lines: the serial comes from the line capture (imei/serial),
 *  the period from the line capture, else the product default, else 12. */
export function warrantyRegister(sales: Sale[], products: Product[], now = Date.now()): WarrantyRow[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const out: WarrantyRow[] = [];
  for (const x of sales) {
    if (x.status === 'void') continue;
    for (const l of x.lines) {
      const serial = (l.meta?.imei || l.meta?.serial || '').trim();
      if (!serial) continue;
      const months = +(l.meta?.warranty ?? '') || byId.get(l.productId)?.warrantyMonths || 12;
      const till = new Date(x.ts);
      till.setMonth(till.getMonth() + months);
      out.push({
        serial, productId: l.productId, productName: l.name,
        customerName: x.customerName ?? 'Walk-in', invoiceNo: x.invoiceNo, saleTs: x.ts,
        months, tillTs: till.getTime(), inWarranty: till.getTime() >= now,
      });
    }
  }
  return out.sort((a, b) => b.saleTs - a.saleTs);
}
