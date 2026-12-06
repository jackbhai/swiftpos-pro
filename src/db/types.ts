export type ID = string;

export type ItemKind = 'product' | 'service';

export interface Product {
  id: ID;
  name: string;
  sku: string;
  /** First-class item kind: 'product' is stock-tracked, 'service' is labour/
   * time (haircut, repair, job-card work) and never touches stock.
   * Optional for migration safety — itemKind() resolves legacy rows. */
  kind?: ItemKind;
  /** Service length in minutes (salon/spa/repair estimates). */
  durationMin?: number;
  /** Staff commission % earned on this service (salon stylists, mechanics). */
  commissionPct?: number;
  barcode?: string;
  /** Pharmacy: salt / composition (generic name). Searchable; drives
   * same-salt substitute suggestions. Legacy imports kept it in tags —
   * saltOf() in lib/pharmacy falls back to those. */
  salt?: string;
  /** Pharmacy: typical days one sale of this item lasts a patient —
   * default for the refill-reminder calculation (line meta overrides). */
  daysSupply?: number;
  /** Electronics: default warranty period in months (register view). */
  warrantyMonths?: number;
  /** Salon services: stock items consumed when this service is billed
   * (e.g. one facial uses 20ml serum) — auto-deducted at finalize. */
  consumables?: { productId: ID; qty: number }[];
  /** Salon packages: buying this item credits the customer with N visits
   * of `packageServiceId` (defaults to this item itself when it is a
   * service). Visits are redeemed at the POS against a PackageAccount. */
  packageVisits?: number;
  packageServiceId?: ID;
  /** Garage services: days after delivery when the next service falls
   * due — drives the service-due reminder (settings default otherwise). */
  serviceDueDays?: number;
  /** Live screens (Phase F): kis station/counter par ye item banta hai —
   * Kitchen, Tandoor, Mithai Counter, Packing… Khali ho to category
   * mapping, phir default station lagta hai (lib/live/stations). */
  station?: string;
  category: string;
  unit: string;
  cost: number;
  price: number;
  mrp?: number;
  stock: number;
  lowStock: number;
  gst: number;
  hsn?: string;
  vendorId?: ID;
  brand?: string;
  favorite?: boolean;
  active: boolean;
  trackStock: boolean;
  batch?: string;
  expiry?: string; // ISO date
  rack?: string;
  image?: string; // emoji or data-uri
  tags?: string[];
  /** Kis raaste se ye item aaya — 'seed100' = Settings ke testing-wale
   * 100 main items. Isi nishan se "seed wale items hatao" sirf unhi ko
   * chunta hai, user ke apne items ko kabhi nahi. */
  source?: string;
  variants?: { name: string; price: number; stock: number }[];
  /* RMS (restaurant) menu engineering — sab optional, sirf food
   * systems (rms/cafe) ke form me dikhte hain. */
  /** Veg / non-veg / egg chinh — guest menu aur POS grid par SVG chinh. */
  foodType?: 'veg' | 'nonveg' | 'egg';
  /** Mirch ka star 0–3 (0 = bilkul nahi). */
  spiceLevel?: 0 | 1 | 2 | 3;
  /** Banne ka andaaz samay (minute) — menu par aur KOT deri-chetaavni me. */
  prepMins?: number;
  /** Chef special chinh. */
  chefSpecial?: boolean;
  /** Aaj ke liye band (sold out) — POS par add nahi hoga, guest menu
   * par "Aaj khatam" dikhega. Stock se alag hai: haath se band. */
  soldOut?: boolean;
  /** Addons / modifiers — har addon ki apni keemat, line par judta hai. */
  addons?: { id: string; name: string; price: number }[];
  /** Combo / meal deal — kin items ke saath milkar banta hai (varnan). */
  comboNote?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CartLine {
  id: ID; // line id
  productId: ID;
  name: string;
  qty: number;
  price: number; // unit price after price-override
  basePrice: number;
  cost: number;
  gst: number;
  unit: string;
  discount: number; // absolute per-line discount
  note?: string;
  variant?: string;
  /** RMS: line par chune hue addons — keemat line ki unit price me
   * judti hai (lib/rms lineUnitPrice hi ek hisaab hai). */
  addons?: { name: string; price: number }[];
  /** RMS: course — starters/main/dessert/drinks; KOT course ke
   * hisaab se chhapta aur kitchen usi kram me banata hai. */
  course?: 'starter' | 'main' | 'dessert' | 'drink';
  /** Snapshot of the item kind at billing time — receipts group services
   * and products separately, and services never move stock. */
  kind?: ItemKind;
  /** Worker who performed this service line (Phase D worker-service). */
  workerId?: ID;
  workerName?: string;
  /** Service duration snapshot (minutes), printed on the bill. */
  durationMin?: number;
  /** Per-line capture values (pharmacy batch/expiry, salon stylist, garage labour…). */
  meta?: Record<string, string>;
  /** Stock snapshot at add time (stock-tracked product lines only):
   * the cart caps quantity at stockCap — out-of-stock items can
   * never be billed beyond what the shelf actually holds. */
  trackStock?: boolean;
  stockCap?: number;
}

export type PayMode = 'cash' | 'upi' | 'card' | 'credit' | 'wallet' | 'split';

export interface SplitPart { mode: Exclude<PayMode, 'split'>; amount: number }

export interface Sale {
  id: ID;
  invoiceNo: string;
  ts: number;
  lines: CartLine[];
  subTotal: number;
  itemDiscount: number;
  billDiscount: number;
  couponCode?: string;
  couponValue: number;
  taxable: number;
  gstAmount: number;
  roundOff: number;
  serviceCharge?: number;
  deliveryCharge?: number;
  packagingCharge?: number;
  tip?: number;
  total: number;
  profit: number;
  payMode: PayMode;
  splits?: SplitPart[];
  tendered?: number;
  change?: number;
  /** Customer Balance (khata) ke asar — teeno ka hisaab customer.credit
   * se hi chalta hai (credit>0 = baki, credit<0 = jama/advance):
   * balanceDeposit = change graahak ke khate me jama hua (cash wapas
   * nahi gaya); balanceUsed = graahak ki purani jama is bill me adjust
   * hui; khataAfter = is bill ke baad ka customer.credit (receipt par
   * kul haalat chhapne ke liye). */
  balanceDeposit?: number;
  balanceUsed?: number;
  khataAfter?: number;
  customerId?: ID;
  customerName?: string;
  /** Graahak ka phone sale ke samay ka snapshot — WhatsApp share
   * seedha usi number par khulta hai. Purani sales par nahi hai;
   * wahan customer record se nikaala jata hai. */
  customerPhone?: string;
  staffId?: ID;
  staffName?: string;
  note?: string;
  status: 'completed' | 'refunded' | 'partial-refund' | 'void';
  refundedAmount?: number;
  /** Sale void (delete) ka record — sale mit-ti nahi, VOID mark hoti
   * hai aur saara hisaab (stock/khata/points) ulta ho jata hai. */
  voidedAt?: number;
  voidReason?: string;
  pointsEarned?: number;
  pointsRedeemed?: number;
  /** Gift card / wallet se kata hua hissa — katauti finalizeSale ke
   * transaction ke ANDAR hoti hai (sale pakki hue bina paisa nahi
   * kat-ta) aur void/full-refund par yahi rakam card me wapas jati
   * hai. giftCardReturned = ab tak wapas gaya hissa (dohra wapas
   * kabhi nahi). */
  giftCard?: { id: ID; code: string; amount: number };
  giftCardReturned?: number;
  /** Exchange / buyback: an old item taken back against this bill. Its
   * value was deducted from the payable total (see computeTotals). */
  exchange?: { description: string; value: number };
  /** Phase G: online payment link is bill ke liye bana tha (gateway se). */
  payLink?: { provider: string; id: string; url: string; status: 'created' | 'paid' | 'expired'; ts: number };
  /** Phase G: GSP se bana e-invoice IRN (sirf B2B par). */
  irn?: string;
  /** Phase I: kis branch par bill kata (Settings me chuna hua current
   * branch) — franchise royalty report isi par tikti hai. Purani sales
   * par ye nahi hai, wo "Main / purani" bucket me jati hain. */
  branchId?: ID;
  branchName?: string;
  shiftId?: ID;
  channel?: 'counter' | 'delivery' | 'takeaway' | 'online';
  meta?: Record<string, any>; // system-specific capture (table, Rx, IMEI, vehicle…)
  synced?: boolean;
  updatedAt?: number;
}

export interface Customer {
  id: ID;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  gstin?: string;
  birthday?: string;
  anniversary?: string;
  notes?: string;
  tags?: string[];
  points: number;
  credit: number; // outstanding due
  creditLimit?: number;
  totalSpend: number;
  visits: number;
  lastVisit?: number;
  createdAt: number;
  updatedAt?: number;
  blocked?: boolean;
}

export interface Vendor {
  id: ID; name: string; phone?: string; email?: string; gstin?: string;
  address?: string; payable: number; notes?: string; createdAt: number;
  /** Pharmacy: drug licence (20B/21B) — receiving from an expired-licence
   * distributor only WARNS (Freedom First), kabhi block nahi karta. */
  licenceNo?: string;
  licenceValidTill?: string; // ISO date
}

export interface POItem { productId: ID; name: string; qty: number; cost: number; received: number }

export interface PurchaseOrder {
  id: ID; poNo: string; vendorId: ID; vendorName: string; items: POItem[];
  status: 'draft' | 'ordered' | 'partial' | 'received' | 'cancelled';
  total: number; paid: number; createdAt: number; expectedAt?: string; receivedAt?: number; note?: string;
}

export interface Expense {
  id: ID; title: string; amount: number; category: string; ts: number;
  payMode: PayMode; note?: string; recurring?: boolean;
}

export interface StockLog {
  id: ID; productId: ID; productName: string; type: 'sale' | 'purchase' | 'adjust' | 'return' | 'damage' | 'transfer';
  qty: number; before: number; after: number; ts: number; ref?: string; by?: string;
}

export interface Activity { id: ID; ts: number; type: string; message: string; by?: string }

/** RMS — ek KOT line ki haalat (local KOT board, bina database ke bhi). */
export type KotLineState = 'pending' | 'cooking' | 'ready' | 'served' | 'void';

export interface HeldBill {
  id: ID; label: string; lines: CartLine[]; customerId?: ID; ts: number; note?: string;
  /** RMS: ye hold asal me ek KOT hai — table par chala hua order. */
  tableId?: ID; tableName?: string;
  /** KOT number (din ke andar chalta kram, jaise KOT-7). */
  kotNo?: string;
  /** Table ki seva kar raha waiter (naam snapshot). */
  waiterName?: string;
  /** Order ka prakar — KOT aur bill par chhapta hai. */
  orderType?: 'dine-in' | 'takeaway' | 'delivery';
  /** Har line ki kitchen haalat; khaali = sab pending. */
  lineStates?: Record<string, KotLineState>;
  /** Void ki gayi lines ka kaaran (lineId → reason). */
  voidReasons?: Record<string, string>;
  /** Delivery order ka pata + rider (orderType = delivery par). */
  deliveryAddress?: string; riderName?: string;
}

export interface Coupon {
  id: ID; code: string; type: 'flat' | 'percent'; value: number; minBill: number;
  maxDiscount?: number; usageLimit?: number; used: number; active: boolean; expiry?: string;
}

export interface Staff {
  id: ID; name: string; pin: string; role: 'owner' | 'manager' | 'cashier';
  active: boolean; commissionPct?: number; createdAt: number;
  /* Phase I — statutory / bank details (PF ECR, ESI, bank disbursement
   * file ke liye; khali hon to export me warning list banti hai). */
  uan?: string; // PF Universal Account Number
  esiNo?: string; // ESI insurance number
  bankAccount?: string;
  bankIfsc?: string;
  /** Phase I — Full & Final settlement kab hua (staff exit). */
  fnfAt?: number;
  fnfNote?: string;
  /* Worker-service profile (Phase D) — the same record powers login staff
   * and service workers (stylist / mechanic / technician). */
  phone?: string;
  skill?: string; // trade role label, e.g. 'Senior Stylist'
  shiftIn?: string; // '10:00'
  shiftOut?: string; // '19:00'
  joinedAt?: string; // ISO date
  notes?: string;
}

/** One money movement for a service worker: commission earned on a bill
 * line, an advance taken, or a payout that settles what was due. */
export interface WorkerLedgerEntry {
  id: ID; ts: number;
  workerId: ID; workerName: string;
  type: 'commission' | 'advance' | 'payout' | 'adjustment';
  amount: number; // always positive; type gives direction
  saleId?: ID; invoiceNo?: string;
  serviceId?: ID; serviceName?: string;
  customerId?: ID; customerName?: string;
  lineAmount?: number; // bill-line total the commission came from
  pct?: number; // commission % applied
  period?: string; // YYYY-MM the entry settles (payouts)
  note?: string;
  /** Phase I — advance par EMI schedule: har mahine kitna katega aur
   * kul kitna katna baki hai. Sirf 'advance' entries par lagta hai;
   * payroll settle hone par emiRemaining ghat-ta hai. */
  emiMonthly?: number;
  emiRemaining?: number;
}

export interface Shift {
  id: ID; staffId?: ID; staffName?: string; openedAt: number; closedAt?: number;
  openingCash: number; closingCash?: number; expected?: number; variance?: number; note?: string;
}

export interface Table {
  id: ID; name: string; area: string; seats: number;
  status: 'free' | 'occupied' | 'billed' | 'reserved'; holdId?: ID;
  /** RMS: is table par baith kar kitna samay hua — session ki shuruaat. */
  since?: number;
  /** RMS: is table ki seva kar raha waiter (naam snapshot). */
  waiterName?: string;
  /** RMS: is table me mili hui (merged) tables ke naam — split par saaf. */
  mergedNames?: string[];
  /** RMS: jis reservation se ye table reserved hui. */
  reservationId?: ID;
}

export interface Reservation {
  id: ID; name: string; phone: string; ts: number; people: number; note?: string;
  status: 'booked' | 'seated' | 'cancelled';
  /** RMS: kaunsi table pakdi gayi hai is booking ke liye. */
  tableId?: ID; tableName?: string;
}

export interface CustomTemplate {
  id: ID; name: string; paper: '58mm' | '80mm' | 'A4'; html: string;
  desc?: string; createdAt: number; updatedAt: number;
}

export interface Quote {
  id: ID; quoteNo: string; ts: number; customerId?: ID; customerName?: string;
  lines: CartLine[]; total: number; validTill?: string; note?: string;
  status: 'open' | 'converted' | 'expired';
  /** Hardware/contractor flow: goods physically delivered against this
   * quote as an (unbilled) delivery challan at this timestamp. The quote
   * stays 'open' until it is converted to a bill. */
  challanAt?: number;
}

export interface LedgerEntry {
  id: ID; ts: number; party: 'customer' | 'vendor'; partyId: ID; partyName: string;
  direction: 'in' | 'out'; // in = money received, out = money paid
  amount: number; mode: PayMode; ref?: string; note?: string; by?: string;
  balanceAfter?: number;
}

export interface Order {
  id: ID; orderNo: string; ts: number; channel: 'dine-in' | 'takeaway' | 'delivery' | 'online' | 'pickup';
  status: 'new' | 'preparing' | 'ready' | 'dispatched' | 'delivered' | 'cancelled';
  lines: CartLine[]; total: number; customerId?: ID; customerName?: string; phone?: string;
  address?: string; tableId?: ID; rider?: string; note?: string; saleId?: ID;
  promisedAt?: number; readyAt?: number; deliveredAt?: number; prepMinutes?: number;
  /** Copy of the originating sale's capture meta (bakery order-for date,
   * advance paid, delivery slot…) so the board can sort and display it. */
  meta?: Record<string, any>;
}

export interface Attendance {
  id: ID; staffId: ID; staffName: string; date: string; // YYYY-MM-DD
  inTs?: number; outTs?: number; minutes: number; status: 'present' | 'half' | 'absent' | 'leave';
  note?: string;
  /** Phase I — selfie attendance (opt-in): punch par camera photo
   * (chhoti data-URL), malik Month sheet me dekh sakta hai. */
  photoIn?: string;
  photoOut?: string;
  /** Phase I — geo-fence (opt-in): punch ki dukaan se doori (metre) aur
   * flag. Bahar hona sirf FLAG hota hai; block sirf malik ke alag
   * toggle par. */
  geoInM?: number;
  geoOutM?: number;
  geoFlag?: 'inside' | 'outside';
}

export interface PayrollRule {
  id: ID; staffId: ID; monthlySalary: number; hourlyRate?: number; commissionPct?: number;
  paidTill?: string; note?: string;
}

export interface Recipe {
  id: ID; productId: ID; productName: string; yield: number;
  items: { productId: ID; name: string; qty: number; unit: string }[];
  labourCost?: number; note?: string; updatedAt: number;
}

/** A prepaid service package bought by a customer (salon memberships):
 * N visits of one service, drawn down one at a time at the POS. Created
 * by finalizeSale when a packageVisits product is sold; redemptions are
 * service lines whose meta.packageAccountId points here. */
export interface PackageAccount {
  id: ID; customerId: ID; customerName: string;
  packageProductId: ID; packageName: string;
  serviceId: ID; serviceName: string;
  totalVisits: number; usedVisits: number;
  saleId?: ID; invoiceNo?: string; ts: number;
  expiresAt?: number;
  /** Phase I — membership freeze: is date tak package ruka hua hai
   * (validity utne din aage badh jati hai). */
  frozenUntil?: number;
  frozenDays?: number;
  /** Phase I — package kisi aur customer se transfer hokar aaya hai. */
  transferredFrom?: string;
}

export interface Subscription {
  id: ID; customerId: ID; customerName: string; phone?: string; title: string;
  lines: CartLine[]; amount: number; every: 'day' | 'week' | 'month'; nextDue: string;
  active: boolean; lastBilled?: number; note?: string; createdAt: number;
}

export interface Branch {
  id: ID; name: string; code: string; address?: string; phone?: string;
  gstin?: string; active: boolean; isDefault?: boolean; createdAt: number;
}

export interface Transfer {
  id: ID; transferNo: string; ts: number; fromBranch: ID; fromName: string;
  toBranch: ID; toName: string; items: { productId: ID; name: string; qty: number; unit: string; cost: number }[];
  status: 'draft' | 'sent' | 'received' | 'cancelled'; note?: string; receivedAt?: number; value: number;
}

export interface ServiceJob {
  id: ID; jobNo: string; ts: number; customerId?: ID; customerName: string; phone?: string;
  item: string; brand?: string; serial?: string; issue: string; accessories?: string;
  status: 'received' | 'diagnosing' | 'awaiting-parts' | 'repairing' | 'ready' | 'delivered' | 'returned';
  estimate: number; finalAmount?: number; advance: number; technician?: string;
  promisedAt?: number; deliveredAt?: number; warrantyDays?: number; parts?: { name: string; qty: number; cost: number }[];
  /** Days after delivery when the next service is due (garage reminder).
   * Falls back to the shop-wide settings default when unset. */
  dueDays?: number;
  note?: string;
}

export interface Appointment {
  id: ID; ts: number; durationMin: number; customerId?: ID; customerName: string; phone?: string;
  service: string; staffId?: ID; staffName?: string; price: number;
  status: 'booked' | 'confirmed' | 'arrived' | 'done' | 'no-show' | 'cancelled'; note?: string; createdAt: number;
  /** Phase I — resource-aware booking: chair / room / bay jo is slot
   * ke liye pakda gaya. Staff ke saath-saath iska bhi takrao dekha
   * jata hai (warning; block sirf malik ke toggle par). */
  resourceId?: ID;
  resourceName?: string;
  /** Phase I — no-show protection (opt-in): booking par liya gaya
   * advance/deposit aur uski haalat. Default: koi deposit nahi. */
  deposit?: number;
  depositState?: 'none' | 'taken' | 'adjusted' | 'forfeited';
}

/** Phase I — bookable resources: salon chair, spa room, garage bay,
 * clinic cabin… Appointment staff ke saath inhe bhi pakadta hai. */
export interface Resource {
  id: ID; name: string; kind: 'chair' | 'room' | 'bay' | 'table' | 'other';
  active: boolean; createdAt: number;
}

/** Phase I — salon waitlist: slot khali ho to intezaar wale customer
 * ko 1-tap WhatsApp par offer jata hai. */
export interface WaitlistEntry {
  id: ID; createdAt: number; customerName: string; phone?: string;
  service: string; staffId?: ID; staffName?: string; note?: string;
  wantDate?: string; // YYYY-MM-DD (preferred day)
  status: 'waiting' | 'offered' | 'booked' | 'dropped';
  offeredSlotTs?: number;
  /** RMS: kitne log hain aur andaaz intezaar (minute) — restaurant
   * waitlist ke liye; salon par khaali rehta hai. */
  people?: number;
  estWaitMin?: number;
  /** RMS: allot ki gayi table. */
  tableId?: ID; tableName?: string;
}

/** Phase I — client profile par structured notes: colour formula,
 * allergy, pasand — tareekh + kis worker ne likha, ke saath. */
export interface CustomerNote {
  id: ID; customerId: ID; ts: number;
  kind: 'formula' | 'note';
  text: string; workerName?: string;
}

/** Phase I — staff leave ki arzi: malik approve/reject karta hai;
 * approved leave attendance me 'leave' bankar payroll LOP me
 * apne aap gin jati hai. */
export interface LeaveRequest {
  id: ID; staffId: ID; staffName: string;
  from: string; to: string; // ISO dates (inclusive)
  type: 'casual' | 'sick' | 'paid' | 'unpaid';
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number; decidedAt?: number;
}

export interface PriceList {
  id: ID; name: string; kind: 'percent' | 'fixed-margin' | 'manual'; value: number;
  customerTag?: string; items?: { productId: ID; price: number }[]; active: boolean; note?: string;
  updatedAt?: number;
}

export interface GiftCard {
  id: ID; code: string; kind: 'gift' | 'wallet' | 'voucher'; issuedTo?: ID; issuedName?: string;
  phone?: string; faceValue: number; balance: number; issuedAt: number; expiry?: string;
  active: boolean; note?: string; history: { ts: number; amount: number; type: 'issue' | 'redeem' | 'topup' | 'expire' | 'refund'; ref?: string }[];
  updatedAt?: number;
}

export interface WriteOff {
  id: ID; ts: number; productId: ID; productName: string; qty: number; unit: string;
  reason: 'damage' | 'expiry' | 'theft' | 'sample' | 'personal' | 'wastage' | 'other';
  cost: number; value: number; by?: string; note?: string; batch?: string;
}

export interface Target {
  id: ID; period: string; // YYYY-MM
  scope: 'shop' | 'staff' | 'category';
  refId?: ID; refName?: string;
  metric: 'revenue' | 'profit' | 'bills' | 'items' | 'customers';
  value: number; note?: string; createdAt: number;
}

export interface Task {
  id: ID; title: string; detail?: string; due?: string; done: boolean;
  priority: 'low' | 'normal' | 'high'; assignee?: string; tag?: string;
  repeat?: 'none' | 'daily' | 'weekly' | 'monthly'; createdAt: number; doneAt?: number;
}

export interface Feedback {
  id: ID; ts: number; customerId?: ID; customerName?: string; phone?: string;
  score: number; // 0-10 NPS
  rating: number; // 1-5 stars
  comment?: string; tags?: string[]; saleId?: ID; billNo?: string;
  resolved?: boolean; reply?: string; source: 'counter' | 'whatsapp' | 'qr' | 'phone';
}

/* ------------------------------------------------------------ Phase F live */
/** Ek live order ki ek line — station par banti hai, status wahi badalta hai. */
export interface LiveOrderLine {
  productId: ID;
  name: string;
  qty: number;
  unit?: string;
  note?: string;
  station: string;
  /** 'served' = pack ke baad table par pahunch gaya (RMS). Kitchen
   * flow ke liye terminal haalat hai — packed jaisa hi ginna jata hai. */
  status: 'new' | 'preparing' | 'ready' | 'packed' | 'served';
  workerName?: string;
  /** RMS: course (starter/main/dessert/drink) — kitchen kram ke liye. */
  course?: string;
  /** RMS: line par lage addons ke naam (kitchen ko dikhane ke liye). */
  addons?: string[];
  /** Veg/non-veg/egg chinh — card aur chef screen par har dish ke
   * saath asal Bharatiya nishan dikhane ke liye (data se hi ata hai;
   * na ho to chinh nahi banta, jhootha chinh kabhi nahi). */
  foodType?: 'veg' | 'nonveg' | 'egg';
  /** Line ki unit keemat (variant/addons samet) — counter card par
   * line ka hisaab aur guest order ka POS bill banane ke liye. */
  price?: number;
}

export type LiveOrderStatus = 'new' | 'preparing' | 'ready' | 'packed' | 'delivered' | 'cancelled';

/** Shared-DB par rehne wala live order. Billing device likhta hai,
 * kitchen/counter/TV devices padhte aur status badalte hain. Ye local
 * Dexie `orders` table se alag hai — wo hamesha ki tarah local chalta
 * hai; ye sirf tab banta hai jab database juda ho. */
export interface LiveOrder {
  id: ID;
  orderNo: string;
  ts: number;
  updatedAt: number;
  channel: string;
  status: LiveOrderStatus;
  lines: LiveOrderLine[];
  total: number;
  customerName?: string;
  phone?: string;
  tableLabel?: string;
  /** Bakery/sweets: order-for date, delivery slot, advance (Phase E meta). */
  meta?: Record<string, any>;
  saleId?: ID;
  deviceId?: string;
  deviceName?: string;
  /** Order pattern (Dec 2026): counter ne order chef ko bheja (KOT
   * bana) — is samay se pehle guest order kitchen screen par dikhta
   * hi nahi. Billing se bane orders par ye unke ts ke barabar hota
   * hai (wo paida hi KOT ke saath hote hain). */
  kotAt?: number;
  /** Payment ki haalat — order ki dhara se ALAG dhara hai:
   * 'due' = baki hai · 'claimed' = guest ne UPI/online chuna, pushti
   * baki · 'confirmed' = counter ne pakka kar diya (ya bill ke saath
   * paisa aa gaya). Na ho to derivePayState asal data se nikalta hai. */
  payState?: 'due' | 'claimed' | 'confirmed';
  /** Payment ka tareeka ('UPI', 'Counter cash', gateway ka naam…). */
  payMethod?: string;
  /** Guest order ka per-order gupt token (sirf qr_ orders par) —
   * guest apna order isi se padhta hai (x-order-token header).
   * POS ke paas bhi rehta hai taaki haalat wapas likhi ja sake. */
  guestToken?: string;
  payConfirmedAt?: number;
  payConfirmedBy?: string;
  /** Counter/waiter ne serve kar diya — stage 4 (Served) yahi se
   * banta hai, bill (stage 5) iske baad bhi baki reh sakta hai. */
  servedAt?: number;
  /** Mana (reject) karne ki wajah — status 'cancelled' ke saath
   * guest ko uske page par saaf dikhti hai. */
  rejectReason?: string;
}

export interface SyncState {
  table: string; lastPush: number; lastPull: number;
  pushed: number; pulled: number; failed: number; lastError?: string;
  /** cursorV=2 ka matlab: lastPull SERVER cursor hai. Iske bina wale purane
   * installs ka lastPull client-ghadi (Date.now) se bana tha — engine use
   * ek baar 0 par reset karke dobara pull karta hai (merge idempotent). */
  cursorV?: number;
}

/** Delete ka tombstone: syncable table se record delete ho to ye chhota sa
 * nishan reh jata hai, taaki delete dusri devices tak bhi pahunche. Push
 * hote hi saaf ho jata hai. id = "<table>:<rowId>". */
export interface Tombstone {
  id: string; table: string; rowId: string; updatedAt: number;
}
export interface SyncLog {
  id: ID; ts: number; level: 'info' | 'warn' | 'error' | 'fix';
  table?: string; code?: string; message: string; fix?: string; fixed?: boolean; attempt?: number;
}
export interface DeviceRec {
  id: ID; name: string; platform: string; version: string;
  lastSeen: number; pushes: number; pulls: number; owner?: string; current?: boolean;
}
