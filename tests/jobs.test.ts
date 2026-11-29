import { describe, it, expect } from 'vitest';
import { jobStage, jobStageLabel, serviceDueList, warrantyRegister } from '../src/lib/jobs';
import type { Product, Sale, ServiceJob } from '../src/db/types';

const job = (over: Partial<ServiceJob> = {}): ServiceJob => ({
  id: 'j1', jobNo: 'JOB-1', ts: 0, customerName: 'Ramesh', item: 'Swift Dzire', issue: 'Oil leak',
  status: 'received', estimate: 2000, advance: 0, ...over,
} as ServiceJob);

describe('job pipeline stages', () => {
  it('maps the seven workshop statuses onto four customer stages', () => {
    expect(jobStage('received')).toBe(0);
    expect(jobStage('diagnosing')).toBe(1);
    expect(jobStage('awaiting-parts')).toBe(1);
    expect(jobStage('repairing')).toBe(1);
    expect(jobStage('ready')).toBe(2);
    expect(jobStage('delivered')).toBe(3);
    expect(jobStage('returned')).toBe(-1);
    expect(jobStageLabel('repairing')).toBe('In progress');
    expect(jobStageLabel('returned')).toBe('Returned');
  });
});

describe('service-due reminders', () => {
  const now = 100 * 864e5;
  it('delivered jobs surface when deliveredAt + interval enters the window', () => {
    const due = serviceDueList([
      job({ id: 'a', status: 'delivered', deliveredAt: now - 80 * 864e5 }),          // due in 10d (default 90)
      job({ id: 'b', status: 'delivered', deliveredAt: now - 120 * 864e5 }),         // overdue 30d
      job({ id: 'c', status: 'delivered', deliveredAt: now - 10 * 864e5 }),          // not due
      job({ id: 'd', status: 'ready', deliveredAt: now - 200 * 864e5 }),             // not delivered
      job({ id: 'e', status: 'delivered', deliveredAt: now - 40 * 864e5, dueDays: 30 }), // per-job interval → overdue
    ], 90, now, 30);
    expect(due.map((d) => d.job.id)).toEqual(['b', 'e', 'a']);
    expect(due[0].overdueDays).toBe(30);
    expect(due[2].overdueDays).toBe(0);
  });
});

describe('warranty register', () => {
  const saleWith = (meta: Record<string, string>, ts: number, over: Partial<Sale> = {}): Sale => ({
    id: 's' + ts, invoiceNo: 'INV-' + ts, ts, lines: [{
      id: 'l1', productId: 'ph1', name: 'Galaxy M15', qty: 1, price: 15000, basePrice: 15000,
      cost: 12000, gst: 18, unit: 'pc', discount: 0, meta,
    }], total: 15000, profit: 3000, payMode: 'cash', status: 'completed', customerName: 'Aman', ...over,
  } as unknown as Sale);
  const products = [{ id: 'ph1', warrantyMonths: 24 } as Product];

  it('builds rows from serial captures with product-default warranty', () => {
    const rows = warrantyRegister([saleWith({ imei: '356789104567890' }, Date.UTC(2026, 0, 15))], products, Date.UTC(2026, 6, 1));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ serial: '356789104567890', months: 24, inWarranty: true });
    expect(new Date(rows[0].tillTs).toISOString().slice(0, 10)).toBe('2028-01-15');
  });
  it('line-capture warranty beats the product default; expired units flagged', () => {
    const rows = warrantyRegister([saleWith({ serial: 'SN-1', warranty: '6' }, Date.UTC(2025, 0, 15))], products, Date.UTC(2026, 6, 1));
    expect(rows[0].months).toBe(6);
    expect(rows[0].inWarranty).toBe(false);
  });
  it('lines without a serial and void sales are skipped; default period is 12 months', () => {
    const rows = warrantyRegister([
      saleWith({}, Date.UTC(2026, 0, 1)),
      saleWith({ imei: 'X1' }, Date.UTC(2026, 0, 1), { status: 'void' }),
      saleWith({ imei: 'X2' }, Date.UTC(2026, 0, 1)),
    ], [], Date.UTC(2026, 6, 1));
    expect(rows).toHaveLength(1);
    expect(rows[0].months).toBe(12);
  });
});
