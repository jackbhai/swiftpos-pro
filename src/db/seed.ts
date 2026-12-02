import { db, uid } from './db';
import { hashPin } from '@/lib/pin';
import type { Product, Customer, Vendor, Coupon, Staff, Sale, Expense, Table, LedgerEntry, Order } from './types';

const CAT: Record<string, string> = {
  Grocery: 'icon:ShoppingCart', Beverages: 'icon:CupSoda', Snacks: 'icon:Popcorn', Dairy: 'icon:Milk', Bakery: 'icon:Croissant',
  Personal: 'icon:SprayCan', Household: 'icon:Brush', Stationery: 'icon:Pencil', Electronics: 'icon:Plug', Frozen: 'icon:Snowflake',
};

export const CATEGORY_EMOJI = CAT;

const RAW: [string, string, number, number, number, number, string?][] = [
  ['Basmati Rice', 'Grocery', 82, 115, 40, 5, 'kg'],
  ['Toor Dal', 'Grocery', 118, 152, 26, 5, 'kg'],
  ['Sunflower Oil', 'Grocery', 121, 149, 32, 5, 'l'],
  ['Wheat Atta', 'Grocery', 42, 53, 18, 5, 'kg'],
  ['Sugar', 'Grocery', 41, 52, 55, 5, 'kg'],
  ['Iodized Salt', 'Grocery', 18, 26, 70, 5, 'kg'],
  ['Tea Powder 500g', 'Beverages', 195, 260, 22, 5],
  ['Instant Coffee 100g', 'Beverages', 240, 315, 14, 18],
  ['Cola 750ml', 'Beverages', 30, 45, 60, 28],
  ['Orange Juice 1L', 'Beverages', 78, 110, 16, 12],
  ['Mineral Water 1L', 'Beverages', 12, 20, 96, 18],
  ['Energy Drink 250ml', 'Beverages', 82, 125, 24, 28],
  ['Potato Chips 52g', 'Snacks', 14, 20, 120, 12],
  ['Choco Cookies 200g', 'Snacks', 42, 60, 44, 18],
  ['Salted Peanuts 200g', 'Snacks', 38, 55, 30, 12],
  ['Instant Noodles', 'Snacks', 11, 15, 180, 18],
  ['Dark Chocolate 80g', 'Snacks', 95, 140, 26, 18],
  ['Full Cream Milk 1L', 'Dairy', 54, 68, 42, 0],
  ['Paneer 200g', 'Dairy', 72, 95, 18, 5],
  ['Butter 100g', 'Dairy', 48, 62, 25, 12],
  ['Curd 400g', 'Dairy', 30, 42, 20, 5],
  ['Cheese Slices 200g', 'Dairy', 110, 145, 12, 12],
  ['Brown Bread', 'Bakery', 32, 45, 15, 5],
  ['Croissant', 'Bakery', 28, 45, 12, 5],
  ['Cup Cake Pack', 'Bakery', 45, 65, 18, 18],
  ['Shampoo 340ml', 'Personal', 195, 269, 20, 18],
  ['Toothpaste 150g', 'Personal', 78, 105, 34, 18],
  ['Bath Soap 125g', 'Personal', 28, 40, 65, 18],
  ['Face Wash 100ml', 'Personal', 122, 175, 18, 18],
  ['Hand Sanitizer 200ml', 'Personal', 55, 85, 22, 12],
  ['Detergent Powder 1kg', 'Household', 96, 135, 28, 18],
  ['Dish Wash Gel 750ml', 'Household', 105, 149, 20, 18],
  ['Floor Cleaner 1L', 'Household', 88, 130, 16, 18],
  ['Garbage Bags 30pc', 'Household', 60, 95, 24, 18],
  ['Notebook A4 200pg', 'Stationery', 42, 65, 40, 12],
  ['Gel Pen Pack 5', 'Stationery', 50, 80, 35, 12],
  ['Sticky Notes', 'Stationery', 30, 50, 28, 12],
  ['LED Bulb 9W', 'Electronics', 68, 110, 22, 18],
  ['USB-C Cable 1m', 'Electronics', 82, 149, 18, 18],
  ['AA Battery 4pc', 'Electronics', 65, 99, 30, 18],
  ['Power Bank 10000mAh', 'Electronics', 720, 999, 8, 18],
  ['Frozen Peas 500g', 'Frozen', 62, 89, 20, 5],
  ['Veg Nuggets 400g', 'Frozen', 118, 165, 14, 12],
  ['Ice Cream Tub 700ml', 'Frozen', 175, 245, 10, 18],
];

const FIRST = ['Aarav','Vivaan','Diya','Ananya','Kabir','Ishaan','Meera','Riya','Arjun','Sara','Rohan','Neha','Aditya','Pooja','Karan','Simran','Manav','Tara','Yash','Zoya'];
const LAST = ['Sharma','Verma','Gupta','Singh','Khan','Patel','Reddy','Nair','Iyer','Bose'];

function rnd(n: number) { return Math.floor(Math.random() * n); }

/** Unique customer names — first-name cycles fast, surname advances every
 * full cycle, so no two seeded customers ever share a name. */
export function seedCustomerNames(count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`);
}

/**
 * POORA DEMO STORE bharata hai — ye function SIRF Settings ke "Poora demo
 * store load karo (purana wala)" button se chalta hai (aur tests me).
 * Wizard/starting me demo ka koi option NAHI hai — owner ka pakka niyam:
 * har dukaan 0 se shuru hoti hai. Boot par ya chup-chaap KABHI nahi,
 * taaki naye dukaan-daar ke reports pehle din se jhoothe na hon.
 */
export async function seedIfEmpty(force = false) {
  const count = await db.products.count();
  if (count > 0 && !force) return false;
  const now = Date.now();

  const vendors: Vendor[] = ['Metro Wholesale', 'FreshLine Distributors', 'DailyMart Supply', 'ElectroHub Traders']
    .map((name, i) => ({ id: uid('v_'), name, phone: `98${10000000 + i * 4321}`, gstin: `07AAACS${1000 + i}A1Z${i}`, payable: 0, address: 'Delhi, IN', createdAt: now }));

  const products: Product[] = RAW.map(([name, category, cost, price, stock, gst, unit], i) => ({
    id: uid('p_'), name, sku: 'SKU' + String(1001 + i),
    barcode: '890' + String(1000000000 + i * 7919).slice(0, 10),
    category, unit: unit || 'pc', cost, price, mrp: Math.round(price * 1.12), stock,
    lowStock: 10, gst, hsn: String(1000 + rnd(8999)),
    vendorId: vendors[i % vendors.length].id, brand: ['Fresho', 'DailyGood', 'Nova', 'Prime'][i % 4],
    favorite: i % 9 === 0, active: true, trackStock: true, kind: 'product' as const,
    image: CAT[category], tags: [category.toLowerCase()],
    expiry: i % 6 === 0 ? new Date(now + (rnd(80) - 10) * 864e5).toISOString().slice(0, 10) : undefined,
    rack: `R${1 + (i % 8)}-${1 + (i % 4)}`,
    createdAt: now, updatedAt: now,
  }));

  const names = seedCustomerNames(24);
  const customers: Customer[] = names.map((name, i) => ({
    id: uid('c_'), name, phone: `9${String(100000000 + rnd(899999999)).slice(0, 9)}`,
    email: name.toLowerCase().replace(' ', '.') + '@mail.com',
    // totalSpend / visits / points / lastVisit are filled in AFTER the sales
    // history is generated, computed from those actual sale records.
    points: 0, credit: i % 7 === 0 ? 500 + rnd(1800) : 0, creditLimit: 5000,
    totalSpend: 0, visits: 0, lastVisit: undefined,
    tags: i % 3 === 0 ? ['regular'] : [], createdAt: now - rnd(300) * 864e5,
  }));

  const coupons: Coupon[] = [
    { id: uid('cp_'), code: 'WELCOME10', type: 'percent', value: 10, minBill: 300, maxDiscount: 150, used: 0, active: true },
    { id: uid('cp_'), code: 'FLAT50', type: 'flat', value: 50, minBill: 500, used: 0, active: true },
    { id: uid('cp_'), code: 'BIG15', type: 'percent', value: 15, minBill: 1500, maxDiscount: 400, used: 0, active: true },
  ];

  // Default PINs (Owner 1234 / Manager 2222 / Cashier 1111) sirf hash
  // bankar store hote hain — plain kabhi disk par nahi. Ye mashhoor
  // defaults hain, isliye malik ko pehle login ke baad naya PIN rakhna
  // lazmi hai (LockScreen) — staff ke liye Staff page se badal sakte hain.
  const staff: Staff[] = [
    { id: uid('st_'), name: 'Owner', pin: '1234', role: 'owner', active: true, createdAt: now },
    { id: uid('st_'), name: 'Manager', pin: '2222', role: 'manager', active: true, commissionPct: 1, createdAt: now },
    { id: uid('st_'), name: 'Cashier 1', pin: '1111', role: 'cashier', active: true, commissionPct: 0.5, createdAt: now },
  ].map((m) => ({ ...m, pin: hashPin(m.pin, m.id) })) as Staff[];

  const tables: Table[] = Array.from({ length: 8 }, (_, i) => ({
    id: uid('t_'), name: `T${i + 1}`, area: i < 4 ? 'Indoor' : 'Terrace', seats: 2 + (i % 3) * 2, status: 'free' as const,
  }));

  const expenses: Expense[] = [
    { id: uid('e_'), title: 'Shop Rent', amount: 18000, category: 'Rent', ts: now - 5 * 864e5, payMode: 'upi', recurring: true },
    { id: uid('e_'), title: 'Electricity Bill', amount: 3400, category: 'Utilities', ts: now - 3 * 864e5, payMode: 'upi' },
    { id: uid('e_'), title: 'Staff Salary', amount: 26000, category: 'Salary', ts: now - 2 * 864e5, payMode: 'cash', recurring: true },
    { id: uid('e_'), title: 'Packaging Material', amount: 1750, category: 'Supplies', ts: now - 1 * 864e5, payMode: 'cash' },
  ];

  // 60 days of synthetic sales history
  const sales: Sale[] = [];
  let inv = 1;
  for (let d = 59; d >= 0; d--) {
    const dayBase = now - d * 864e5;
    const orders = 4 + rnd(9);
    for (let o = 0; o < orders; o++) {
      const lineCount = 1 + rnd(5);
      const lines = Array.from({ length: lineCount }, () => {
        const p = products[rnd(products.length)];
        const qty = 1 + rnd(3);
        return {
          id: uid('l_'), productId: p.id, name: p.name, qty, price: p.price, basePrice: p.price,
          cost: p.cost, gst: p.gst, unit: p.unit, discount: 0,
        };
      });
      const subTotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
      const gstAmount = lines.reduce((s, l) => s + (l.price * l.qty * l.gst) / (100 + l.gst), 0);
      const profit = lines.reduce((s, l) => s + (l.price - l.cost) * l.qty, 0);
      const total = Math.round(subTotal);
      const cust = rnd(10) > 5 ? customers[rnd(customers.length)] : undefined;
      const modes: Sale['payMode'][] = ['cash', 'upi', 'upi', 'card', 'cash', 'wallet'];
      sales.push({
        id: uid('sa_'), invoiceNo: 'INV-' + String(inv++).padStart(5, '0'),
        ts: dayBase - rnd(10) * 36e5, lines, subTotal, itemDiscount: 0, billDiscount: 0,
        couponValue: 0, taxable: subTotal - gstAmount, gstAmount: +gstAmount.toFixed(2),
        roundOff: +(total - subTotal).toFixed(2), total, profit: +profit.toFixed(2),
        payMode: modes[rnd(modes.length)], customerId: cust?.id, customerName: cust?.name,
        staffId: staff[rnd(staff.length)].id, staffName: staff[rnd(staff.length)].name,
        status: 'completed', channel: 'counter',
      });
    }
  }

  // Customer counters are DERIVED from the generated sales — never invented —
  // so cards, history and reports always agree with the sale records.
  for (const c of customers) {
    const mine = sales.filter((x) => x.customerId === c.id);
    c.totalSpend = +mine.reduce((t, x) => t + x.total, 0).toFixed(2);
    c.visits = mine.length;
    c.points = Math.floor(c.totalSpend / 100);
    c.lastVisit = mine.length ? Math.max(...mine.map((x) => x.ts)) : undefined;
  }

  // Every seeded credit due gets a matching khata entry, so the Ledger
  // "All entries" tab reconciles with Receivable / Customer dues.
  const ledger: LedgerEntry[] = customers.filter((c) => c.credit > 0).map((c) => ({
    id: uid('lg_'), ts: now - rnd(12) * 864e5 - rnd(8) * 36e5, party: 'customer', partyId: c.id, partyName: c.name,
    direction: 'out', amount: c.credit, mode: 'credit', ref: 'OPENING',
    note: 'Udhaar diya — credit balance', balanceAfter: c.credit,
  }));

  // Sample orders so the Orders board / KDS is alive in the demo store:
  // two live, one dispatched, three delivered earlier.
  const mkLines = (n: number) => Array.from({ length: n }, () => {
    const p = products[rnd(products.length)];
    const qty = 1 + rnd(3);
    return { id: uid('l_'), productId: p.id, name: p.name, qty, price: p.price, basePrice: p.price, cost: p.cost, gst: p.gst, unit: p.unit, discount: 0 };
  });
  const orderDefs: { channel: Order['channel']; status: Order['status']; ageMin: number }[] = [
    { channel: 'delivery', status: 'new', ageMin: 6 },
    { channel: 'online', status: 'preparing', ageMin: 14 },
    { channel: 'delivery', status: 'dispatched', ageMin: 32 },
    { channel: 'takeaway', status: 'delivered', ageMin: 95 },
    { channel: 'delivery', status: 'delivered', ageMin: 180 },
    { channel: 'online', status: 'delivered', ageMin: 26 * 60 },
  ];
  const orders: Order[] = orderDefs.map((d, i) => {
    const lines = mkLines(1 + rnd(3));
    const cust = customers[rnd(customers.length)];
    const ts = now - d.ageMin * 60000;
    return {
      id: uid('o_'), orderNo: 'ORD-' + String(904210 + i), ts, channel: d.channel, status: d.status,
      lines, total: +lines.reduce((t, l) => t + l.price * l.qty, 0).toFixed(2),
      customerId: cust.id, customerName: cust.name, phone: cust.phone,
      address: d.channel === 'delivery' ? 'MG Road, Delhi' : undefined,
      prepMinutes: 20, promisedAt: ts + 35 * 60000,
      deliveredAt: d.status === 'delivered' ? ts + 28 * 60000 : undefined,
      readyAt: ['ready', 'dispatched', 'delivered'].includes(d.status) ? ts + 15 * 60000 : undefined,
    };
  });

  await db.transaction('rw', [db.products, db.customers, db.vendors, db.coupons, db.staff, db.sales, db.expenses, db.restaurantTables, db.ledger, db.orders], async () => {
    await Promise.all([db.products.clear(), db.customers.clear(), db.vendors.clear(), db.coupons.clear(), db.staff.clear(), db.sales.clear(), db.expenses.clear(), db.restaurantTables.clear(), db.ledger.clear(), db.orders.clear()]);
    await db.products.bulkAdd(products);
    await db.customers.bulkAdd(customers);
    await db.vendors.bulkAdd(vendors);
    await db.coupons.bulkAdd(coupons);
    await db.staff.bulkAdd(staff);
    await db.sales.bulkAdd(sales);
    await db.expenses.bulkAdd(expenses);
    await db.restaurantTables.bulkAdd(tables);
    await db.ledger.bulkAdd(ledger);
    await db.orders.bulkAdd(orders);
  });
  return true;
}
