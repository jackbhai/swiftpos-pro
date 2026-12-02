import {
  LayoutDashboard, ShoppingCart, Package, Users, ReceiptText, Truck,
  Wallet, BarChart3, Ticket, UserCog, Settings, Boxes, Clock, HelpCircle, Utensils, Tag,
  Undo2, FileText, CalendarCheck, ClipboardList, MessageCircle,
  BookUser, ChefHat, CalendarClock, CookingPot, Repeat, Sparkles,
  Store, Wrench, CalendarDays, FileSpreadsheet, Stethoscope,
  Boxes as BoxesIcon, CloudCog, HeartPulse, Scale, ListChecks, Star, FlaskConical, Megaphone, Gift, IndianRupee, PackageX, Target, CheckSquare, Monitor, BookOpen, Wand2,
} from 'lucide-react';

export interface NavItem { path: string; label: string; icon: any; group: string; hint?: string }

export const NAV: NavItem[] = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard, group: 'Main', hint: 'KPIs & live overview' },
  { path: '/overview', label: 'All Branches', icon: Store, group: 'Main', hint: 'Consolidated — every branch on one screen' },
  { path: '/pos', label: 'Billing', icon: ShoppingCart, group: 'Main', hint: 'Point of sale terminal' },
  { path: '/inventory', label: 'Inventory', icon: Package, group: 'Main', hint: 'Products & stock' },
  { path: '/sales', label: 'Sales', icon: ReceiptText, group: 'Main', hint: 'Invoice history' },
  { path: '/returns', label: 'Returns', icon: Undo2, group: 'Main', hint: 'Refunds & exchange' },
  { path: '/orders', label: 'Orders', icon: ChefHat, group: 'Main', hint: 'Delivery & kitchen display' },
  { path: '/insights', label: 'Insights', icon: Sparkles, group: 'Main', hint: 'What to fix next' },
  { path: '/customers', label: 'Customers', icon: Users, group: 'Relations', hint: 'CRM & loyalty' },
  { path: '/vendors', label: 'Vendors', icon: Boxes, group: 'Relations', hint: 'Suppliers & payables' },
  { path: '/purchases', label: 'Purchases', icon: Truck, group: 'Relations', hint: 'Purchase orders' },
  { path: '/ledger', label: 'Khata', icon: BookUser, group: 'Money', hint: 'Dues, payables & statements' },
  { path: '/subscriptions', label: 'Subscriptions', icon: Repeat, group: 'Money', hint: 'Repeat & recurring orders' },
  { path: '/expenses', label: 'Expenses', icon: Wallet, group: 'Money', hint: 'Costs & cash out' },
  { path: '/tax', label: 'Tax Centre', icon: FileSpreadsheet, group: 'Money', hint: 'GSTR-1, HSN & filings' },
  { path: '/reports', label: 'Reports', icon: BarChart3, group: 'Money', hint: 'Analytics & GST' },
  { path: '/quotes', label: 'Quotes', icon: FileText, group: 'Money', hint: 'Estimates & proforma' },
  { path: '/dayclose', label: 'Day Close', icon: CalendarCheck, group: 'Money', hint: 'Z-report & cash count' },
  { path: '/offers', label: 'Offers', icon: Ticket, group: 'Money', hint: 'Coupons & loyalty' },
  { path: '/feedback', label: 'Feedback', icon: Star, group: 'Relations', hint: 'Ratings, NPS & complaints' },
  { path: '/campaigns', label: 'Campaigns', icon: Megaphone, group: 'Relations', hint: 'WhatsApp marketing & segments' },
  { path: '/loyalty', label: 'Gift & Wallet', icon: Gift, group: 'Money', hint: 'Gift cards, wallets & vouchers' },
  { path: '/pricing', label: 'Price Lists', icon: IndianRupee, group: 'Money', hint: 'Rate cards & customer pricing' },
  { path: '/simulator', label: 'What-if Lab', icon: FlaskConical, group: 'Money', hint: 'Pricing, margin & breakeven simulator' },
  { path: '/targets', label: 'Targets', icon: Target, group: 'Money', hint: 'Monthly & staff goals' },
  { path: '/autopo', label: 'Auto Reorder', icon: Wand2, group: 'Relations', hint: 'Smart purchase suggestions' },
  { path: '/menu', label: 'Digital Menu', icon: BookOpen, group: 'Ops', hint: 'QR menu & price card' },
  { path: '/display', label: 'Customer Screen', icon: Monitor, group: 'Ops', hint: 'Second display for customers' },
  { path: '/writeoff', label: 'Write-off', icon: PackageX, group: 'Ops', hint: 'Damage, expiry & wastage' },
  { path: '/tasks', label: 'Tasks', icon: CheckSquare, group: 'Ops', hint: 'To-do & reminders' },
  { path: '/labels', label: 'Labels', icon: Tag, group: 'Ops', hint: 'Barcode & price tags' },
  { path: '/stocktake', label: 'Stock Take', icon: ClipboardList, group: 'Ops', hint: 'Physical count & audit' },
  { path: '/reminders', label: 'Reminders', icon: MessageCircle, group: 'Ops', hint: 'Bulk WhatsApp dues' },
  { path: '/tables', label: 'Tables', icon: Utensils, group: 'Ops', hint: 'Restaurant floor' },
  { path: '/service', label: 'Service Jobs', icon: Wrench, group: 'Ops', hint: 'Repairs & job cards' },
  { path: '/appointments', label: 'Appointments', icon: CalendarDays, group: 'Ops', hint: 'Slot bookings' },
  { path: '/branches', label: 'Branches', icon: Store, group: 'Ops', hint: 'Outlets & stock transfer' },
  { path: '/recipes', label: 'Recipes', icon: CookingPot, group: 'Ops', hint: 'BOM, combos & production' },
  { path: '/attendance', label: 'Attendance', icon: CalendarClock, group: 'Ops', hint: 'Punch in/out & payroll' },
  { path: '/staff', label: 'Staff', icon: UserCog, group: 'Ops', hint: 'Users, shifts & PINs' },
  { path: '/activity', label: 'Activity', icon: Clock, group: 'Ops', hint: 'Audit log' },
  { path: '/systems', label: 'Business System', icon: BoxesIcon, group: 'System', hint: '10 ready systems — restaurant, pharmacy…' },
  { path: '/cloud', label: 'Cloud & Devices', icon: CloudCog, group: 'System', hint: 'Firebase/Supabase sync, multi-device' },
  { path: '/cleanup', label: 'Data Doctor', icon: Stethoscope, group: 'System', hint: 'Find & fix catalogue issues' },
  { path: '/settings', label: 'Settings', icon: Settings, group: 'System', hint: 'Store & preferences' },
  { path: '/features', label: 'Feature Index', icon: ListChecks, group: 'System', hint: 'All 850+ features, searchable' },
  { path: '/diagnostics', label: 'Diagnostics', icon: HeartPulse, group: 'System', hint: 'Build info, storage, self-repair, support report' },
  { path: '/legal', label: 'Legal & Privacy', icon: Scale, group: 'System', hint: 'Privacy policy, terms, licence' },
  { path: '/help', label: 'Help', icon: HelpCircle, group: 'System', hint: 'Shortcuts & guide' },
];

export const BOTTOM_NAV = ['/', '/pos', '/inventory', '/customers', '/reports'];

/** Phase F — live multi-screen routes. Ye NAV me nahi hain: database
 * judne par hi sidebar me dikhte hain (AppShell alag se jodta hai),
 * aur bina DB ke URL khule to screen khud "locked" haalat dikhati hai. */
export const LIVE_NAV: NavItem[] = [
  { path: '/live/kitchen', label: 'Kitchen Screen', icon: ChefHat, group: 'Live', hint: 'Banane wali screen — station ke orders' },
  { path: '/live/counter', label: 'Counter Screen', icon: CookingPot, group: 'Live', hint: 'Apne station ki queue' },
  { path: '/live/board', label: 'TV Board', icon: Monitor, group: 'Live', hint: 'Badi screen — Ban raha / Taiyaar / Pack' },
  { path: '/live/worker', label: 'Worker Screen', icon: UserCog, group: 'Live', hint: 'Stylist / mechanic ke apne kaam' },
  { path: '/live/queue', label: 'Token Board', icon: ListChecks, group: 'Live', hint: 'Taiyaar orders ke number bade aksharon me' },
];

/** Screens allowed by the active business system (System screen can force-show all). */
export function visibleNav(screens: string[], showAll: boolean) {
  if (showAll) return NAV;
  const allow = new Set([...screens, '/systems', '/settings', '/help', '/features', '/cloud', '/diagnostics', '/legal', '/', '/overview']);
  return NAV.filter((n) => allow.has(n.path));
}

/** Routes that stay reachable in every system (shell, help, system switcher). */
export const ALWAYS_ALLOWED = ['/systems', '/settings', '/help', '/features', '/cloud', '/diagnostics', '/legal', '/', '/overview', '/welcome'];

/**
 * Router-level whitelist: a module outside the active system's screens is
 * not just hidden from the menu — opening its URL directly shows the
 * "not in this system" state instead of the module. Unknown paths fall
 * through to the router's own catch-all.
 */
export function routeAllowed(pathname: string, screens: string[], showAll: boolean): boolean {
  if (showAll) return true;
  if (pathname.startsWith('/live/')) return true; // live screens apna lock khud dikhati hain
  if (ALWAYS_ALLOWED.includes(pathname)) return true;
  if (!NAV.some((n) => n.path === pathname)) return true;
  return screens.includes(pathname);
}
