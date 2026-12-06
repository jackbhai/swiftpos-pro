import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import type {
  Product, Customer, Sale, Vendor, PurchaseOrder, Expense, HeldBill, Coupon,
  Staff, Shift, Activity, StockLog, Table, LedgerEntry, Order, Attendance,
  PayrollRule, WorkerLedgerEntry, PackageAccount, Recipe, Subscription, Quote,
  Branch, Transfer, ServiceJob, Appointment, PriceList, GiftCard, WriteOff,
  Target, Task, Feedback, SyncState, SyncLog, DeviceRec, Resource,
  WaitlistEntry, CustomerNote, LeaveRequest, Reservation,
} from '@/db/types';

export const useProducts = () => useLiveQuery(() => db.products.toArray(), [], [] as Product[]);
export const useCustomers = () => useLiveQuery(() => db.customers.toArray(), [], [] as Customer[]);
export const useSales = () => useLiveQuery(() => db.sales.orderBy('ts').reverse().toArray(), [], [] as Sale[]);
export const useVendors = () => useLiveQuery(() => db.vendors.toArray(), [], [] as Vendor[]);
export const usePOs = () => useLiveQuery(() => db.purchaseOrders.orderBy('createdAt').reverse().toArray(), [], [] as PurchaseOrder[]);
export const useExpenses = () => useLiveQuery(() => db.expenses.orderBy('ts').reverse().toArray(), [], [] as Expense[]);
export const useHolds = () => useLiveQuery(() => db.holds.orderBy('ts').reverse().toArray(), [], [] as HeldBill[]);
export const useCoupons = () => useLiveQuery(() => db.coupons.toArray(), [], [] as Coupon[]);
export const useStaff = () => useLiveQuery(() => db.staff.toArray(), [], [] as Staff[]);
export const useShifts = () => useLiveQuery(() => db.shifts.orderBy('openedAt').reverse().toArray(), [], [] as Shift[]);
export const useActivity = () => useLiveQuery(() => db.activity.orderBy('ts').reverse().limit(200).toArray(), [], [] as Activity[]);
export const useStockLogs = () => useLiveQuery(() => db.stockLogs.orderBy('ts').reverse().limit(400).toArray(), [], [] as StockLog[]);
export const useTables = () => useLiveQuery(() => db.restaurantTables.toArray(), [], [] as Table[]);
export const useLedger = () => useLiveQuery(() => db.ledger.orderBy('ts').reverse().limit(500).toArray(), [], [] as LedgerEntry[]);
export const useOrders = () => useLiveQuery(() => db.orders.orderBy('ts').reverse().limit(300).toArray(), [], [] as Order[]);
export const useAttendance = () => useLiveQuery(() => db.attendance.toArray(), [], [] as Attendance[]);
export const usePayroll = () => useLiveQuery(() => db.payroll.toArray(), [], [] as PayrollRule[]);
export const useWorkerLedger = () => useLiveQuery(() => db.workerLedger.orderBy('ts').reverse().toArray(), [], [] as WorkerLedgerEntry[]);
export const usePackageAccounts = () => useLiveQuery(() => db.packageAccounts.orderBy('ts').reverse().toArray(), [], [] as PackageAccount[]);
export const useRecipes = () => useLiveQuery(() => db.recipes.toArray(), [], [] as Recipe[]);
export const useSubscriptions = () => useLiveQuery(() => db.subscriptions.toArray(), [], [] as Subscription[]);
export const useQuotes = () => useLiveQuery(() => db.quotes.orderBy('ts').reverse().toArray(), [], [] as Quote[]);
export const useBranches = () => useLiveQuery(() => db.branches.toArray(), [], [] as Branch[]);
export const useTransfers = () => useLiveQuery(() => db.transfers.orderBy('ts').reverse().limit(200).toArray(), [], [] as Transfer[]);
export const useServiceJobs = () => useLiveQuery(() => db.serviceJobs.orderBy('ts').reverse().limit(300).toArray(), [], [] as ServiceJob[]);
export const useAppointments = () => useLiveQuery(() => db.appointments.orderBy('ts').toArray(), [], [] as Appointment[]);
export const usePriceLists = () => useLiveQuery(() => db.priceLists.toArray(), [], [] as PriceList[]);
export const useGiftCards = () => useLiveQuery(() => db.giftCards.toArray(), [], [] as GiftCard[]);
export const useWriteOffs = () => useLiveQuery(() => db.writeOffs.orderBy('ts').reverse().limit(400).toArray(), [], [] as WriteOff[]);
export const useTargets = () => useLiveQuery(() => db.targets.toArray(), [], [] as Target[]);
export const useTasks = () => useLiveQuery(() => db.tasks.toArray(), [], [] as Task[]);
export const useFeedback = () => useLiveQuery(() => db.feedback.orderBy('ts').reverse().limit(400).toArray(), [], [] as Feedback[]);
export const useSyncState = () => useLiveQuery(() => db.syncState.toArray(), [], [] as SyncState[]);
export const useSyncLog = () => useLiveQuery(() => db.syncLog.orderBy('ts').reverse().limit(120).toArray(), [], [] as SyncLog[]);
export const useDevices = () => useLiveQuery(() => db.devices.orderBy('lastSeen').reverse().toArray(), [], [] as DeviceRec[]);
export const useResources = () => useLiveQuery(() => db.resources.toArray(), [], [] as Resource[]);
export const useWaitlist = () => useLiveQuery(() => db.waitlist.orderBy('createdAt').reverse().toArray(), [], [] as WaitlistEntry[]);
export const useReservations = () => useLiveQuery(() => db.reservations.orderBy('ts').toArray(), [], [] as Reservation[]);
export const useCustomerNotes = () => useLiveQuery(() => db.customerNotes.orderBy('ts').reverse().toArray(), [], [] as CustomerNote[]);
export const useLeaveRequests = () => useLiveQuery(() => db.leaveRequests.orderBy('createdAt').reverse().toArray(), [], [] as LeaveRequest[]);
export const useWriteOffList = () => useLiveQuery(() => db.writeOffs.orderBy('ts').reverse().toArray(), [], [] as WriteOff[]);
export const useStockLogList = () => useLiveQuery(() => db.stockLogs.orderBy('ts').reverse().limit(2000).toArray(), [], [] as StockLog[]);
