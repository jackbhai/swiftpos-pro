import Dexie, { Table as DexTable } from 'dexie';
import type {
  Product, Sale, Customer, Vendor, PurchaseOrder, Expense, StockLog,
  Activity, HeldBill, Coupon, Staff, Shift, Table, Reservation, CustomTemplate, Quote,
  LedgerEntry, Order, Attendance, PayrollRule, Recipe, Subscription,
  Branch, Transfer, ServiceJob, Appointment, PriceList, GiftCard, WriteOff, Target, Task,
  Feedback, SyncState, SyncLog, DeviceRec, WorkerLedgerEntry, PackageAccount,
  Resource, WaitlistEntry, CustomerNote, LeaveRequest, Tombstone,
} from './types';

/** Cloud sync me jaane wali tables — ek hi canonical list. Sync engine
 * (lib/cloud/engine) yahi SYNC_TABLES naam se re-export karta hai, aur
 * neeche ke delete-hooks bhi sirf inhi tables par lagte hain. */
export const SYNC_TABLE_NAMES = [
  'products', 'sales', 'customers', 'vendors', 'purchaseOrders', 'expenses', 'stockLogs',
  'coupons', 'staff', 'shifts', 'restaurantTables', 'quotes', 'ledger', 'orders',
  'attendance', 'recipes', 'subscriptions', 'branches', 'transfers', 'serviceJobs',
  'appointments', 'priceLists', 'giftCards', 'writeOffs', 'targets', 'tasks', 'feedback',
] as const;

/* ---------------------------------------------------------- tombstones
 * Syncable table se local delete hote hi ek tombstone queue hota hai
 * (deleting hook). Queue microtask/setTimeout par flush hokar `tombstones`
 * table me jaati hai — hook ke andar transaction ke bahar ki table me
 * seedha likhna Dexie me surakshit nahi, isliye ye deferred rasta hai.
 * Engine push se pehle flushPendingTombstones() bula kar pakka karta hai
 * ki koi tombstone queue me na reh jaye. */
const pendingTombstones: Tombstone[] = [];
let tombFlushTimer: any = null;
let tombDb: SwiftDB | null = null;
let flushInFlight: Promise<void> | null = null;

export async function flushPendingTombstones(): Promise<void> {
  if (flushInFlight) await flushInFlight;
  if (!pendingTombstones.length || !tombDb) return;
  const batch = pendingTombstones.splice(0, pendingTombstones.length);
  const p = (async () => {
    try { await tombDb!.tombstones.bulkPut(batch); } catch { /* agla sync phir koshish karega — batch wapas queue me */ pendingTombstones.unshift(...batch); }
  })().finally(() => { if (flushInFlight === p) flushInFlight = null; });
  flushInFlight = p;
  await p;
}
function queueTombstone(table: string, rowId: string) {
  pendingTombstones.push({ id: `${table}:${rowId}`, table, rowId, updatedAt: Date.now() });
  if (!tombFlushTimer) {
    tombFlushTimer = setTimeout(() => { tombFlushTimer = null; flushPendingTombstones().catch(() => {}); }, 0);
  }
}

export class SwiftDB extends Dexie {
  products!: DexTable<Product, string>;
  sales!: DexTable<Sale, string>;
  customers!: DexTable<Customer, string>;
  vendors!: DexTable<Vendor, string>;
  purchaseOrders!: DexTable<PurchaseOrder, string>;
  expenses!: DexTable<Expense, string>;
  stockLogs!: DexTable<StockLog, string>;
  activity!: DexTable<Activity, string>;
  holds!: DexTable<HeldBill, string>;
  coupons!: DexTable<Coupon, string>;
  staff!: DexTable<Staff, string>;
  shifts!: DexTable<Shift, string>;
  restaurantTables!: DexTable<Table, string>;
  reservations!: DexTable<Reservation, string>;
  templates!: DexTable<CustomTemplate, string>;
  quotes!: DexTable<Quote, string>;
  ledger!: DexTable<LedgerEntry, string>;
  orders!: DexTable<Order, string>;
  attendance!: DexTable<Attendance, string>;
  payroll!: DexTable<PayrollRule, string>;
  recipes!: DexTable<Recipe, string>;
  subscriptions!: DexTable<Subscription, string>;
  branches!: DexTable<Branch, string>;
  transfers!: DexTable<Transfer, string>;
  serviceJobs!: DexTable<ServiceJob, string>;
  appointments!: DexTable<Appointment, string>;
  priceLists!: DexTable<PriceList, string>;
  giftCards!: DexTable<GiftCard, string>;
  writeOffs!: DexTable<WriteOff, string>;
  targets!: DexTable<Target, string>;
  tasks!: DexTable<Task, string>;
  feedback!: DexTable<Feedback, string>;
  syncState!: DexTable<SyncState, string>;
  syncLog!: DexTable<SyncLog, string>;
  devices!: DexTable<DeviceRec, string>;
  workerLedger!: DexTable<WorkerLedgerEntry, string>;
  packageAccounts!: DexTable<PackageAccount, string>;
  resources!: DexTable<Resource, string>;
  waitlist!: DexTable<WaitlistEntry, string>;
  customerNotes!: DexTable<CustomerNote, string>;
  leaveRequests!: DexTable<LeaveRequest, string>;
  tombstones!: DexTable<Tombstone, string>;

  /** true ho to deleting-hooks tombstone NAHI banate — cloud se aaya
   * tombstone apply karte waqt engine ise set karta hai, warna delete
   * ping-pong ki tarah devices ke beech ghumta rahega. */
  suppressTombstones = false;

  constructor() {
    super('swiftpos-pro-v7');
    this.version(1).stores({
      products: 'id, name, sku, barcode, category, stock, active, favorite, vendorId, expiry, updatedAt',
      sales: 'id, invoiceNo, ts, customerId, payMode, status, staffId, shiftId',
      customers: 'id, name, phone, points, credit, lastVisit, totalSpend',
      vendors: 'id, name, phone',
      purchaseOrders: 'id, poNo, vendorId, status, createdAt',
      expenses: 'id, ts, category',
      stockLogs: 'id, productId, ts, type',
      activity: 'id, ts, type',
      holds: 'id, ts',
      coupons: 'id, code, active',
      staff: 'id, name, role, active',
      shifts: 'id, openedAt, closedAt',
      restaurantTables: 'id, name, area, status',
      reservations: 'id, ts, status',
    });
    this.version(2).stores({
      templates: 'id, name, paper, createdAt',
      quotes: 'id, ts, customerId, status',
    });
    this.version(3).stores({
      ledger: 'id, ts, party, partyId, direction',
      orders: 'id, orderNo, ts, status, channel, customerId',
      attendance: 'id, staffId, date, status',
      payroll: 'id, staffId',
      recipes: 'id, productId, updatedAt',
      subscriptions: 'id, customerId, nextDue, active',
    });
    this.version(4).stores({
      branches: 'id, name, code, active',
      transfers: 'id, ts, fromBranch, toBranch, status',
      serviceJobs: 'id, jobNo, ts, status, customerId',
      appointments: 'id, ts, status, staffId, customerId',
      priceLists: 'id, name, active',
    });
    this.version(5).stores({
      giftCards: 'id, code, kind, active, issuedTo',
      writeOffs: 'id, ts, productId, reason',
      targets: 'id, period, scope, refId',
      tasks: 'id, done, due, priority',
    });

    this.version(6).stores({
      feedback: 'id, ts, score, resolved, customerId',
    });

    this.version(7).stores({
      syncState: 'table',
      syncLog: 'id, ts, level, table',
      devices: 'id, lastSeen',
    });

    // v8: first-class item kind. Backfill `kind` on every product that lacks
    // it — legacy mode-catalogue services were marked type/unit 'service',
    // everything else becomes 'product'. No rows are added or removed.
    this.version(8).stores({
      products: 'id, name, sku, barcode, category, stock, active, favorite, vendorId, expiry, updatedAt',
    }).upgrade((tx) =>
      tx.table('products').toCollection().modify((p: any) => {
        if (!p.kind) p.kind = p.type === 'service' || p.unit === 'service' ? 'service' : 'product';
        if (p.kind === 'service') p.trackStock = false;
      }),
    );

    // v9: worker-service ledger (commission / advance / payout per worker).
    // Purely additive — no existing table changes, nothing to backfill.
    this.version(9).stores({
      workerLedger: 'id, workerId, ts, type, saleId',
    });

    // v10: prepaid service-package accounts (salon memberships). Purely
    // additive; all Phase-E product/sale fields are optional and unindexed,
    // so no other table needs a migration.
    this.version(10).stores({
      packageAccounts: 'id, customerId, serviceId, ts',
    });

    // v11 (Phase I): bookable resources (chair/room/bay), salon waitlist,
    // client formula notes, staff leave requests. Purely additive —
    // saare Phase-I record fields optional + unindexed hain.
    this.version(11).stores({
      resources: 'id, name, kind, active',
      waitlist: 'id, createdAt, status',
      customerNotes: 'id, customerId, ts',
      leaveRequests: 'id, staffId, status, createdAt',
    });

    // v12: delete tombstones — syncable tables ke delete dusri devices tak
    // pahunchane ke liye. Purely additive, koi purana data nahi badalta.
    this.version(12).stores({
      tombstones: 'id, table, updatedAt',
    });

    // Syncable tables par deleting hook: local delete → tombstone queue.
    // Note: table.clear() par ye hook nahi chalta (Dexie ka bartav) —
    // clear sirf seed/reset jaise poora-saaf wale raaston par hota hai,
    // wahan full re-sync hi sahi ilaaj hai.
    tombDb = this;
    for (const name of SYNC_TABLE_NAMES) {
      const tbl: any = (this as any)[name];
      if (!tbl || typeof tbl.hook !== 'function') continue;
      tbl.hook('creating', (_primKey: any, obj: any) => {
        if (this.suppressTombstones || !obj || typeof obj !== 'object') return;
        if (!obj.updatedAt) obj.updatedAt = Date.now();
      });
      tbl.hook('updating', (mods: any) => {
        if (this.suppressTombstones || !mods || typeof mods !== 'object') return;
        if (!('updatedAt' in mods)) return { updatedAt: Date.now() };
      });
      tbl.hook('deleting', (primKey: any) => {
        if (this.suppressTombstones || primKey == null) return;
        queueTombstone(name, String(primKey));
      });
    }
  }
}

export const db = new SwiftDB();

export const uid = (p = '') =>
  p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function logActivity(type: string, message: string, by?: string) {
  await db.activity.add({ id: uid('a_'), ts: Date.now(), type, message, by });
  const count = await db.activity.count();
  if (count > 800) {
    const old = await db.activity.orderBy('ts').limit(count - 800).toArray();
    await db.activity.bulkDelete(old.map((o) => o.id));
  }
}

export async function addStockLog(
  productId: string, productName: string,
  type: StockLog['type'], qty: number, before: number, after: number, ref?: string,
) {
  await db.stockLogs.add({ id: uid('s_'), productId, productName, type, qty, before, after, ts: Date.now(), ref });
}
