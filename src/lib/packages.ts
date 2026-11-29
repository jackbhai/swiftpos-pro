import type { PackageAccount, Product, Sale } from '@/db/types';
import { uid } from '@/db/db';

/**
 * Prepaid service packages (salon memberships / session packs).
 *
 * Buy side: a product with `packageVisits > 0` is a package. Selling it
 * credits the attached customer with that many visits of one service
 * (`packageServiceId`, or the item itself when it is a service).
 * Redeem side: a service cart line whose meta.packageAccountId points at
 * an account is billed at ₹0 by the POS and draws the account down at
 * finalize. All functions here are pure — sale.ts does the persistence.
 */

/** Visits still available across a customer's accounts for one service. */
export function packageBalance(accounts: PackageAccount[], customerId?: string, serviceId?: string): number {
  if (!customerId) return 0;
  return accounts
    .filter((a) => a.customerId === customerId && (!serviceId || a.serviceId === serviceId))
    .reduce((t, a) => t + Math.max(0, a.totalVisits - a.usedVisits), 0);
}

/** Accounts with visits left for a customer (+ optional service), oldest first. */
export function usableAccounts(accounts: PackageAccount[], customerId?: string, serviceId?: string): PackageAccount[] {
  if (!customerId) return [];
  return accounts
    .filter((a) => a.customerId === customerId && a.totalVisits > a.usedVisits && (!serviceId || a.serviceId === serviceId))
    .sort((a, b) => a.ts - b.ts);
}

/** Package accounts a completed sale creates (one per package line). */
export function accountsForSale(sale: Sale, productById: Map<string, Product>): PackageAccount[] {
  if (!sale.customerId) return [];
  const out: PackageAccount[] = [];
  for (const l of sale.lines) {
    const p = productById.get(l.productId);
    if (!p || !(p.packageVisits && p.packageVisits > 0)) continue;
    const serviceId = p.packageServiceId || p.id;
    const svc = productById.get(serviceId);
    out.push({
      id: uid('pk_'), customerId: sale.customerId, customerName: sale.customerName ?? 'Customer',
      packageProductId: p.id, packageName: p.name,
      serviceId, serviceName: svc?.name ?? p.name,
      totalVisits: Math.round(p.packageVisits * l.qty), usedVisits: 0,
      saleId: sale.id, invoiceNo: sale.invoiceNo, ts: sale.ts,
    });
  }
  return out;
}

/** Visit draw-downs a completed sale performs (redemption lines). */
export function redemptionsForSale(sale: Sale): { accountId: string; visits: number }[] {
  const m = new Map<string, number>();
  for (const l of sale.lines) {
    const accId = l.meta?.packageAccountId;
    if (!accId) continue;
    m.set(accId, (m.get(accId) || 0) + Math.max(1, Math.round(l.qty)));
  }
  return [...m.entries()].map(([accountId, visits]) => ({ accountId, visits }));
}

/** Stock a service line consumes (its product's BOM-lite list × qty). */
export function consumablesForLine(
  product: Product | undefined, qty: number,
): { productId: string; qty: number }[] {
  if (!product?.consumables?.length) return [];
  return product.consumables
    .filter((c) => c.productId && c.qty > 0)
    .map((c) => ({ productId: c.productId, qty: +(c.qty * qty).toFixed(3) }));
}
