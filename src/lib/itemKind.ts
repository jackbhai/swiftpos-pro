import type { ItemKind, Product } from '@/db/types';
import type { SystemId } from './systems';

/**
 * Item-kind resolution. New rows carry an explicit `kind`; legacy rows from
 * the per-mode catalogues marked services via `type: 'service'` or
 * `unit: 'service'`, and everything else is a stock product. This single
 * resolver is used by POS, cart, sale finalisation and receipts so the
 * meaning of "service" can never drift between screens.
 */
export function itemKind(p: Pick<Product, 'kind' | 'unit'> & { type?: string }): ItemKind {
  if (p.kind) return p.kind;
  if (p.type === 'service' || p.unit === 'service') return 'service';
  return 'product';
}

export const isServiceItem = (p: Pick<Product, 'kind' | 'unit'> & { type?: string }) =>
  itemKind(p) === 'service';

/** Systems whose counter sells services AND products side by side.
 *  Everyone else is product-only and never sees a Services tab. */
export const SERVICE_SYSTEMS: SystemId[] = ['salon', 'garage', 'electronics', 'bakery'];

export const systemHasServices = (id: string) => SERVICE_SYSTEMS.includes(id as SystemId);

/** Which catalogue segment the POS opens on for a service system. */
export function defaultKindTab(id: string): 'services' | 'all' {
  return id === 'salon' ? 'services' : 'all';
}
