/**
 * Phase G5 — Roles & permissions.
 * Staff record par role pehle se hai (owner/manager/cashier). Jab koi
 * staff PIN se login ho, usi role ke hisaab se routes aur khaas actions
 * band khulte hain. Koi login na ho (single-user dukaan) to Owner jaisa
 * poora access — purani aadat bilkul nahi badalti.
 */
export type Role = 'owner' | 'manager' | 'cashier';

export interface Perms {
  routes: string[] | '*';
  refund: boolean;
  settings: boolean;
  integrations: boolean;
  backup: boolean;
  staffManage: boolean;
  maxDiscountPct: number;
}

const CASHIER_ROUTES = ['/', '/pos', '/inventory', '/sales', '/customers', '/orders', '/tables', '/service', '/appointments', '/display', '/labels', '/ledger', '/dayclose', '/live/kitchen', '/live/counter', '/live/board', '/live/worker', '/live/queue', '/settings', '/help'];
const MANAGER_ROUTES = '*';

export const PERMS: Record<Role, Perms> = {
  owner: { routes: '*', refund: true, settings: true, integrations: true, backup: true, staffManage: true, maxDiscountPct: 100 },
  manager: { routes: MANAGER_ROUTES, refund: true, settings: true, integrations: false, backup: true, staffManage: false, maxDiscountPct: 50 },
  cashier: { routes: CASHIER_ROUTES, refund: false, settings: false, integrations: false, backup: false, staffManage: false, maxDiscountPct: 10 },
};

export function permsFor(role: Role | undefined | null): Perms {
  return PERMS[(role as Role) || 'owner'] ?? PERMS.owner;
}
export function roleCanRoute(role: Role | undefined | null, path: string): boolean {
  const p = permsFor(role);
  if (p.routes === '*') return true;
  // '/' sirf exact match hai — prefix match hota to har page khul jata.
  return p.routes.some((r) => r === path || (r !== '/' && path.startsWith(r + '/')));
}
export function roleLabel(role: Role): string {
  return role === 'owner' ? 'Malik (Owner)' : role === 'manager' ? 'Manager' : 'Cashier';
}
