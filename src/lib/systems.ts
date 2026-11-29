/** Complete business systems.
 *  Choosing a system re-wires the whole app: screens, wording, POS capture fields,
 *  billing defaults, dashboard focus and workflow — not just the shop name. */
import type { ShopTypeId } from './shopProfiles';

export type SystemId =
  | 'rms' | 'pharmacy' | 'kirana' | 'retail' | 'electronics'
  | 'salon' | 'hardware' | 'bakery' | 'sweets' | 'cafe' | 'garage';

export type CapKey =
  | 'tables' | 'kot' | 'token' | 'courses' | 'modifiers' | 'delivery'
  | 'batchExpiry' | 'prescription' | 'scheduleH' | 'saltSearch' | 'substitutes'
  | 'weighScale' | 'mrpMode' | 'looseItems'
  | 'variants' | 'sizeColor' | 'serialNumbers' | 'warranty' | 'amc'
  | 'jobCards' | 'appointments' | 'stylists' | 'memberships' | 'packages'
  | 'vehicle' | 'labour' | 'recipes' | 'production' | 'subscriptions' | 'loyalty';

export interface CaptureField {
  key: string; label: string; hint?: string;
  type: 'text' | 'number' | 'date' | 'select' | 'phone';
  options?: string[]; required?: boolean; scope: 'bill' | 'line';
  printOnBill?: boolean;
}

export interface BusinessSystem {
  id: SystemId;
  base: ShopTypeId;              // wording profile reused from shopProfiles
  label: string; short: string; emoji: string; blurb: string;
  accent: 'cyan' | 'mint' | 'violet' | 'amber' | 'rose' | 'lime';
  caps: CapKey[];                // capabilities switched ON
  screens: string[];             // navigation whitelist (paths)
  home: string[];                // quick-action tiles on dashboard
  capture: CaptureField[];       // extra fields captured at billing
  defaults: Record<string, any>; // settings applied on activation
  workflow: string[];            // how a day runs in this system
  highlights: string[];          // what makes it a *complete* system
}

/**
 * Screen composition: every system gets CORE, plus only the module packs its
 * trade genuinely uses daily. A screen that is not in a system's list is
 * hidden from navigation AND blocked at the router (see routeAllowed in
 * components/layout/nav.ts) — a salon never sees the kitchen, a kirana
 * never sees the restaurant floor.
 */
const CORE = [
  '/', '/pos', '/inventory', '/sales', '/returns', '/customers', '/ledger',
  '/reports', '/tax', '/dayclose', '/expenses', '/settings', '/backup',
  '/activity', '/help', '/features', '/cloud', '/cleanup',
];
/** Horizontal tools every trade uses: analytics companion, to-dos, staff/HR. */
const HORIZON = ['/insights', '/tasks', '/staff', '/attendance'];
/** Dining floor + kitchen: restaurants and cafes only. */
const KITCHEN = ['/tables', '/orders', '/menu', '/recipes'];
/** Production side of the kitchen pack (order board, menu, recipes — no floor). */
const PRODUCTION = ['/orders', '/menu', '/recipes'];
/** Supply chain for stock-heavy trades. */
const SUPPLY = ['/vendors', '/purchases', '/autopo'];

export const SYSTEMS: BusinessSystem[] = [
  {
    id: 'rms', base: 'restaurant', label: 'Restaurant Management System (RMS)', short: 'Restaurant', emoji: '🍽️',
    blurb: 'Table floor, KOT to kitchen, courses, modifiers, delivery channels, recipe costing.',
    accent: 'amber',
    caps: ['tables', 'kot', 'token', 'courses', 'modifiers', 'delivery', 'variants', 'recipes', 'production', 'loyalty'],
    screens: [...CORE, ...HORIZON, ...KITCHEN, '/display', '/offers', '/loyalty', '/campaigns', '/feedback', '/targets'],
    home: ['/pos', '/tables', '/orders', '/menu'],
    capture: [
      { key: 'tableNo', label: 'Table / Token', type: 'text', scope: 'bill', printOnBill: true, hint: 'Dine-in table ya token number' },
      { key: 'guests', label: 'Guests (pax)', type: 'number', scope: 'bill' },
      { key: 'waiter', label: 'Steward / Waiter', type: 'text', scope: 'bill', printOnBill: true },
      { key: 'course', label: 'Course', type: 'select', scope: 'line', options: ['Starter', 'Main', 'Dessert', 'Beverage'] },
      { key: 'cooking', label: 'Cooking note', type: 'text', scope: 'line', hint: 'Kam mirchi, jain, extra cheese…' },
    ],
    defaults: {
      restaurantMode: true, serviceChargeEnabled: true, serviceChargePct: 5, autoPrintKot: true,
      defaultGst: 5, posLayout: 'grid', printPaper: '80mm', kotTemplate: 'kot-kitchen', taxInclusive: false,
      footerNote: 'Thank you! Visit again 🙏', packagingCharge: 10,
    },
    workflow: ['Table select ya token', 'Dish add + cooking note', 'KOT kitchen ko auto print', 'Course-wise serve', 'Bill + service charge', 'Table free + feedback'],
    highlights: [
      'Floor plan with live table status, guest count and running bill',
      'KOT printing per order and per course, with modifier notes',
      'Dine-in / takeaway / delivery / online channels on the same bill screen',
      'Kitchen Display (KDS) board with order ageing',
      'Recipe/BOM costing so every dish shows real margin',
      'Menu engineering: stars, plough-horses, dogs from real sales',
    ],
  },
  {
    id: 'pharmacy', base: 'pharmacy', label: 'Medical Store / Pharmacy System', short: 'Pharmacy', emoji: '💊',
    blurb: 'Batch + expiry, Rx capture, schedule-H register, salt search, substitutes, distributor returns.',
    accent: 'mint',
    caps: ['batchExpiry', 'prescription', 'scheduleH', 'saltSearch', 'substitutes', 'mrpMode', 'subscriptions', 'loyalty'],
    screens: [...CORE, ...HORIZON, '/subscriptions', ...SUPPLY, '/labels', '/writeoff', '/stocktake', '/branches', '/offers', '/loyalty', '/reminders'],
    home: ['/pos', '/inventory', '/writeoff', '/autopo'],
    capture: [
      { key: 'doctor', label: 'Doctor name', type: 'text', scope: 'bill', printOnBill: true, hint: 'Prescribing doctor' },
      { key: 'rxNo', label: 'Prescription no.', type: 'text', scope: 'bill', printOnBill: true },
      { key: 'patientAge', label: 'Patient age', type: 'number', scope: 'bill' },
      { key: 'batch', label: 'Batch', type: 'text', scope: 'line', printOnBill: true },
      { key: 'expiry', label: 'Expiry', type: 'date', scope: 'line', printOnBill: true },
      { key: 'daysSupply', label: 'Days supply', type: 'number', scope: 'line', hint: 'Refill reminder ke liye — kitne din chalegi' },
    ],
    defaults: {
      defaultGst: 12, posLayout: 'list', expiryAlertDays: 90, showHsn: true, taxInclusive: true,
      negativeStock: false, printPaper: '80mm', termsText: 'Drugs sold once are not returnable. Keep out of reach of children.',
    },
    workflow: ['Patient + doctor entry', 'Salt/brand se search', 'Batch & expiry pick', 'Schedule-H flag', 'Bill + Rx number print', 'Expiry register update'],
    highlights: [
      'Batch-wise stock with expiry, near-expiry alerts at 90 days',
      'Prescription capture: doctor, Rx number, patient age on the bill',
      'Schedule-H / narcotic flag with a printable register',
      'Salt / composition search and cheaper substitute suggestions',
      'MRP-based billing with distributor rate and margin tracking',
      'Expiry write-off register for distributor credit notes',
    ],
  },
  {
    id: 'kirana', base: 'grocery', label: 'Kirana / Supermarket System', short: 'Kirana', emoji: '🛒',
    blurb: 'Barcode speed billing, loose weight, monthly khata, home delivery, repeat baskets.',
    accent: 'cyan',
    caps: ['weighScale', 'looseItems', 'batchExpiry', 'mrpMode', 'delivery', 'subscriptions', 'loyalty'],
    screens: [...CORE, ...HORIZON, '/subscriptions', ...SUPPLY, '/labels', '/writeoff', '/stocktake', '/branches', '/pricing', '/display', '/offers', '/loyalty', '/campaigns', '/reminders'],
    home: ['/pos', '/inventory', '/ledger', '/autopo'],
    capture: [
      { key: 'delivery', label: 'Home delivery', type: 'select', scope: 'bill', options: ['No', 'Yes — today', 'Yes — tomorrow'] },
      { key: 'area', label: 'Delivery area', type: 'text', scope: 'bill' },
      { key: 'weight', label: 'Weight (kg)', type: 'number', scope: 'line' },
    ],
    defaults: { defaultGst: 5, posLayout: 'grid', taxInclusive: true, allowCredit: true, quickCash: [50, 100, 200, 500, 2000] },
    workflow: ['Barcode scan / weigh', 'Loose item quantity', 'Monthly khata customer', 'UPI ya cash', 'Home delivery slip', 'Din ka hisaab'],
    highlights: [
      'Fast barcode billing tuned for 25,000+ SKUs',
      'Loose / weighed items with kg-g conversion at the counter',
      'Monthly khata (udhaar) with statement and WhatsApp reminders',
      'Repeat basket: last order dobara ek tap me',
      'Home-delivery slips and delivery-area tagging',
      'MRP vs selling price control across the whole catalogue',
    ],
  },
  {
    id: 'retail', base: 'fashion', label: 'Retail / Fashion Store System', short: 'Retail', emoji: '👗',
    blurb: 'Size-colour matrix, barcode tags, exchange window, seasonal pricing, wholesale rates.',
    accent: 'rose',
    caps: ['variants', 'sizeColor', 'mrpMode', 'memberships', 'loyalty'],
    screens: [...CORE, ...HORIZON, ...SUPPLY, '/labels', '/stocktake', '/branches', '/pricing', '/display', '/offers', '/loyalty', '/campaigns', '/feedback', '/simulator', '/targets'],
    home: ['/pos', '/inventory', '/labels', '/pricing'],
    capture: [
      { key: 'size', label: 'Size', type: 'select', scope: 'line', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free'] },
      { key: 'colour', label: 'Colour', type: 'text', scope: 'line' },
      { key: 'salesman', label: 'Salesman', type: 'text', scope: 'bill', printOnBill: true },
    ],
    defaults: { defaultGst: 5, posLayout: 'grid', showImages: true, labelShowMrp: true, taxInclusive: true },
    workflow: ['Style + size pick', 'Trial & exchange note', 'Salesman tag', 'Discount / offer', 'Bill + exchange terms', 'Season-end pricing'],
    highlights: [
      'Size × colour variant matrix per style with separate stock',
      'Barcode/price tag printing in sheets for the whole rack',
      'Exchange window rules printed on every bill',
      'Salesman-wise sales and commission reporting',
      'Wholesale / retail rate cards for the same catalogue',
      'Season-end markdown planning in the What-if lab',
    ],
  },
  {
    id: 'electronics', base: 'electronics', label: 'Electronics / Mobile Shop System', short: 'Electronics', emoji: '📱',
    blurb: 'IMEI & serial tracking, warranty register, EMI bills, repair job cards, AMC.',
    accent: 'violet',
    caps: ['serialNumbers', 'warranty', 'amc', 'jobCards', 'variants', 'loyalty'],
    screens: [...CORE, ...HORIZON, '/service', '/appointments', ...SUPPLY, '/stocktake', '/pricing', '/offers', '/loyalty', '/quotes', '/simulator'],
    home: ['/pos', '/service', '/inventory', '/ledger'],
    capture: [
      { key: 'imei', label: 'IMEI / Serial no.', type: 'text', scope: 'line', printOnBill: true, required: true },
      { key: 'warranty', label: 'Warranty (months)', type: 'number', scope: 'line', printOnBill: true },
      { key: 'finance', label: 'Payment plan', type: 'select', scope: 'bill', options: ['Full payment', 'EMI - Bajaj', 'EMI - Card', 'Exchange'] },
    ],
    defaults: { defaultGst: 18, posLayout: 'list', showHsn: true, taxInclusive: true, printPaper: 'A4', a4Template: 'a4-tax-invoice' },
    workflow: ['Model select', 'IMEI scan', 'Warranty months', 'EMI / exchange', 'A4 GST invoice', 'Service job card baad me'],
    highlights: [
      'Repair labour service ke roop me aur accessories product ke roop me — ek hi bill par, service stock-free',
      'IMEI / serial captured per unit and printed on the invoice',
      'Warranty register searchable by IMEI, with expiry dates',
      'Repair job cards: intake, estimate, parts, delivery',
      'AMC and extended-warranty tracking',
      'EMI / exchange payment plans recorded on the bill',
      'A4 GST tax invoice as the default print format',
    ],
  },
  {
    id: 'salon', base: 'salon', label: 'Salon / Spa / Clinic System', short: 'Salon', emoji: '💇',
    blurb: 'Appointments, stylist commission, service packages, memberships, client history.',
    accent: 'violet',
    caps: ['appointments', 'stylists', 'memberships', 'packages', 'variants', 'loyalty'],
    screens: [...CORE, ...HORIZON, '/appointments', '/service', '/subscriptions', '/purchases', '/offers', '/loyalty', '/campaigns', '/feedback', '/reminders', '/targets'],
    home: ['/appointments', '/pos', '/customers', '/loyalty'],
    capture: [
      { key: 'stylist', label: 'Stylist / therapist', type: 'text', scope: 'line', printOnBill: true, required: true },
      { key: 'duration', label: 'Duration (min)', type: 'number', scope: 'line' },
      { key: 'membership', label: 'Membership used', type: 'select', scope: 'bill', options: ['None', 'Silver', 'Gold', 'Platinum', 'Package session'] },
    ],
    defaults: { defaultGst: 18, posLayout: 'list', loyaltyEnabled: true, taxInclusive: true, serviceChargeEnabled: false },
    workflow: ['Appointment book', 'Client check-in', 'Service + stylist', 'Package session deduct', 'Bill + tip', 'Next visit reminder'],
    highlights: [
      'Services + retail products ek hi counter par: haircut/spa service hai, shampoo/oil product — dono ek bill par, service ka stock kabhi nahi katata',
      'Appointment calendar with slots, reminders and no-show tracking',
      'Stylist-wise revenue and commission calculation',
      'Prepaid service packages with session-by-session deduction',
      'Membership tiers with automatic pricing',
      'Client history: last service, formula, allergies in notes',
      'Automatic "time for next visit" WhatsApp campaigns',
    ],
  },
  {
    id: 'hardware', base: 'hardware', label: 'Hardware / Building Material System', short: 'Hardware', emoji: '🔩',
    blurb: 'Bulk units, cut-length billing, contractor rates, site delivery, credit khata.',
    accent: 'amber',
    caps: ['weighScale', 'looseItems', 'variants', 'warranty', 'delivery', 'labour'],
    screens: [...CORE, ...HORIZON, ...SUPPLY, '/stocktake', '/pricing', '/quotes', '/reminders'],
    home: ['/pos', '/quotes', '/ledger', '/pricing'],
    capture: [
      { key: 'site', label: 'Site / project', type: 'text', scope: 'bill', printOnBill: true },
      { key: 'vehicle', label: 'Vehicle no.', type: 'text', scope: 'bill', printOnBill: true },
      { key: 'length', label: 'Length / size', type: 'text', scope: 'line' },
    ],
    defaults: { defaultGst: 18, posLayout: 'list', allowCredit: true, showHsn: true, taxInclusive: false, printPaper: 'A4' },
    workflow: ['Contractor rate list', 'Bulk qty / cut length', 'Site + vehicle detail', 'Challan + GST bill', 'Credit khata', 'Monthly settlement'],
    highlights: [
      'Contractor / builder rate cards separate from counter rates',
      'Bulk units: bag, quintal, ton, running feet, cut lengths',
      'Site and vehicle details printed on delivery challans',
      'Heavy credit khata with ageing and statement WhatsApp',
      'Quotation → delivery challan → invoice flow',
      'Labour / freight charge lines on any bill',
    ],
  },
  {
    id: 'bakery', base: 'bakery', label: 'Bakery / Cake Shop System', short: 'Bakery', emoji: '🧁',
    blurb: 'Cakes, pastries and breads — per-kg cakes, custom messages, production batches.',
    accent: 'rose',
    caps: ['weighScale', 'looseItems', 'batchExpiry', 'recipes', 'production', 'delivery', 'variants', 'loyalty'],
    screens: [...CORE, ...HORIZON, ...PRODUCTION, ...SUPPLY, '/labels', '/writeoff', '/stocktake', '/display', '/offers', '/loyalty', '/campaigns', '/feedback'],
    home: ['/pos', '/orders', '/recipes', '/menu'],
    capture: [
      { key: 'orderFor', label: 'Order for (date/time)', type: 'date', scope: 'bill', printOnBill: true },
      { key: 'advance', label: 'Advance received (₹)', type: 'number', scope: 'bill', printOnBill: true },
      { key: 'slot', label: 'Delivery slot', type: 'select', scope: 'bill', printOnBill: true, options: ['Morning 9–12', 'Afternoon 12–4', 'Evening 4–8', 'Night 8–10'] },
      { key: 'message', label: 'Cake message', type: 'text', scope: 'line', printOnBill: true },
      { key: 'weight', label: 'Weight (kg)', type: 'number', scope: 'line' },
    ],
    defaults: { defaultGst: 5, posLayout: 'grid', expiryAlertDays: 7, taxInclusive: true, packagingCharge: 20 },
    workflow: ['Counter ya advance order', 'Weight / piece billing', 'Cake message + delivery date', 'Advance payment', 'Production batch', 'Pickup / delivery'],
    highlights: [
      'Custom cake order ek service hai — advance aur delivery date ke saath book hoti hai, shelf stock se nahi katati',
      'Weight-based billing with per-kg and per-piece pricing',
      'Advance / pre-booking orders with delivery date and token',
      'Custom cake message and design notes on the kitchen slip',
      'Production batches from recipes with raw-material deduction',
      'Short shelf-life expiry alerts (default 7 days)',
      'Festival pre-booking list with a pickup schedule',
    ],
  },
  {
    id: 'sweets', base: 'sweets', label: 'Sweets / Mithai Shop System', short: 'Sweets / Mithai', emoji: '🍬',
    blurb: 'Per-kg mithai billing, 250g / 500g / 750g / 1kg packs, festival boxes, short shelf-life.',
    accent: 'rose',
    caps: ['weighScale', 'looseItems', 'batchExpiry', 'recipes', 'production', 'delivery', 'variants', 'loyalty'],
    screens: [...CORE, ...HORIZON, ...PRODUCTION, ...SUPPLY, '/labels', '/writeoff', '/stocktake', '/display', '/offers', '/loyalty', '/campaigns', '/feedback'],
    home: ['/pos', '/orders', '/recipes', '/menu'],
    capture: [
      { key: 'orderFor', label: 'Pickup / delivery date', type: 'date', scope: 'bill', printOnBill: true },
      { key: 'advance', label: 'Advance received (₹)', type: 'number', scope: 'bill', printOnBill: true },
      { key: 'slot', label: 'Delivery slot', type: 'select', scope: 'bill', printOnBill: true, options: ['Morning 9–12', 'Afternoon 12–4', 'Evening 4–8', 'Night 8–10'] },
      { key: 'boxType', label: 'Box / packing', type: 'select', scope: 'bill', options: ['Loose', 'Plain box', 'Gift box', 'Premium', 'Tray'] },
      { key: 'weight', label: 'Weight (kg)', type: 'number', scope: 'line' },
    ],
    defaults: { defaultGst: 5, posLayout: 'grid', expiryAlertDays: 5, taxInclusive: true, packagingCharge: 20, quickCash: [50, 100, 200, 500, 1000] },
    workflow: ['Mithai tap', '250g / 500g / 750g / 1kg ya custom wazan', 'Gift box choose', 'Festival pre-order', 'UPI / cash', 'Pickup slip'],
    highlights: [
      'Tap a mithai and pick 250 gram, 500 gram, 750 gram, 1 kg — or type any custom weight',
      'Price is always per kg; pack buttons convert grams automatically',
      'Festival pre-booking with pickup date printed on the token',
      'Gift-box / tray packing charge on the bill',
      'Short shelf-life expiry alerts (default 5 days)',
      'Namkeen and dry-fruit mix billed the same loose-weight way',
    ],
  },
  {
    id: 'cafe', base: 'cafe', label: 'Cafe / QSR / Food Court System', short: 'Cafe', emoji: '☕',
    blurb: 'Token counter service, size variants, add-on modifiers, combo deals, quick settle.',
    accent: 'lime',
    caps: ['token', 'kot', 'modifiers', 'variants', 'delivery', 'recipes', 'loyalty', 'tables'],
    screens: [...CORE, ...HORIZON, ...KITCHEN, '/display', '/offers', '/loyalty', '/campaigns', '/feedback', '/targets'],
    home: ['/pos', '/orders', '/menu', '/display'],
    capture: [
      { key: 'token', label: 'Token no.', type: 'number', scope: 'bill', printOnBill: true },
      { key: 'size', label: 'Size', type: 'select', scope: 'line', options: ['Regular', 'Medium', 'Large'] },
      { key: 'addons', label: 'Add-ons', type: 'text', scope: 'line', hint: 'Extra shot, no sugar…' },
    ],
    defaults: { defaultGst: 5, posLayout: 'grid', autoPrint: true, taxInclusive: true, printPaper: '58mm', askTender: false },
    workflow: ['Item tap', 'Size + add-on', 'Token generate', 'Instant pay', 'Counter display call', 'Combo upsell'],
    highlights: [
      'Token-number service flow with a customer-facing display',
      'One-tap size variants and add-on modifiers with price deltas',
      'Combo / meal deals with automatic pricing',
      '58mm quick receipts with auto-print for speed',
      'Peak-hour analytics to plan staffing',
      'Recipe costing for every drink and add-on',
    ],
  },
  {
    id: 'garage', base: 'general', label: 'Auto Garage / Service Centre System', short: 'Garage', emoji: '🛠️',
    blurb: 'Vehicle history, job cards, labour + parts billing, estimates, service reminders.',
    accent: 'cyan',
    caps: ['vehicle', 'jobCards', 'labour', 'warranty', 'amc', 'appointments', 'serialNumbers'],
    screens: [...CORE, ...HORIZON, '/service', '/appointments', '/quotes', '/reminders'],
    home: ['/service', '/pos', '/quotes', '/appointments'],
    capture: [
      { key: 'vehicleNo', label: 'Vehicle number', type: 'text', scope: 'bill', printOnBill: true, required: true },
      { key: 'odometer', label: 'Odometer (km)', type: 'number', scope: 'bill', printOnBill: true },
      { key: 'model', label: 'Make / model', type: 'text', scope: 'bill', printOnBill: true },
      { key: 'labour', label: 'Labour charge', type: 'number', scope: 'line' },
    ],
    defaults: { defaultGst: 18, posLayout: 'list', printPaper: 'A4', taxInclusive: false, allowCredit: true },
    workflow: ['Vehicle intake + photos note', 'Job card + estimate', 'Parts issue', 'Labour lines', 'Final invoice', 'Next service reminder'],
    highlights: [
      'Labour service hai, spare part product hai — job card par dono ek saath bill hote hain, stock sirf parts ka katata hai',
      'Vehicle-wise service history by registration number',
      'Job cards: complaint → estimate → approval → delivery',
      'Separate labour and parts lines with different GST rates',
      'Odometer logging and automatic next-service reminders',
      'Estimate → invoice conversion without re-typing',
      'Warranty / AMC tracking on parts and jobs',
    ],
  },
];

/** Welcome / switcher order — Sweets + Restaurant sit at the top so they are not missed. */
export const SYSTEM_PICKER_ORDER: SystemId[] = [
  'rms', 'sweets', 'kirana', 'pharmacy', 'bakery', 'cafe', 'retail', 'electronics', 'salon', 'hardware', 'garage',
];

export const systemsForPicker = (): BusinessSystem[] => {
  const seen = new Set<string>();
  const ordered: BusinessSystem[] = [];
  for (const id of SYSTEM_PICKER_ORDER) {
    const sys = SYSTEMS.find((s) => s.id === id);
    if (sys) { ordered.push(sys); seen.add(sys.id); }
  }
  for (const sys of SYSTEMS) if (!seen.has(sys.id)) ordered.push(sys);
  return ordered;
};

export const getSystem = (id?: string): BusinessSystem =>
  SYSTEMS.find((x) => x.id === id) ?? SYSTEMS[0];

export const hasCap = (sys: BusinessSystem, cap: CapKey) => sys.caps.includes(cap);

/** Screens a system does not use are hidden from navigation (user can force-show all). */
export const screenAllowed = (sys: BusinessSystem, path: string) => sys.screens.includes(path);
