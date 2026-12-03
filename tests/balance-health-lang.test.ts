import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { finalizeSale, voidSale } from '../src/lib/sale';
import { computeTotals } from '../src/lib/calc';
import { khataLinesForSale, khataStateText } from '../src/lib/khata';
import { healthData, healthScore, healthNudges } from '../src/lib/health';
import { abcAnalysis, deadStock } from '../src/lib/abc';
import { receiptHTML, saleText } from '../src/lib/receipt';
import { amountInWordsHi } from '../src/lib/words';
import { t } from '../src/lib/i18n';
import { NAV } from '../src/components/layout/nav';
import { db } from '../src/db/db';
import { useCart } from '../src/store/cart';
import { useSettings } from '../src/store/settings';
import type { CartLine, Product, Sale } from '../src/db/types';

const fmt = (n: number) => `₹${n}`; // khata functions fmt-agnostic hain; receipt apna money() lagata hai

const rice: Product = {
  id: 'p_rice', name: 'Basmati Rice 5kg', sku: 'R1', category: 'Grocery', unit: 'pkt',
  cost: 300, price: 450, stock: 10, lowStock: 1, gst: 0, active: true, trackStock: true,
  kind: 'product', createdAt: 0, updatedAt: 0,
} as Product;
const salt: Product = {
  id: 'p_salt', name: 'Salt 1kg', sku: 'S1', category: 'Grocery', unit: 'pkt',
  cost: 80, price: 120, stock: 10, lowStock: 1, gst: 0, active: true, trackStock: true,
  kind: 'product', createdAt: 0, updatedAt: 0,
} as Product;
const line = (p: Product, over: Partial<CartLine> = {}): CartLine => ({
  id: 'l_' + p.id + Math.random(), productId: p.id, name: p.name, qty: 1, price: p.price,
  basePrice: p.price, cost: p.cost, gst: p.gst, unit: p.unit, discount: 0, kind: p.kind, ...over,
} as CartLine);

const TABLES = ['products', 'sales', 'customers', 'stockLogs', 'ledger', 'workerLedger', 'packageAccounts', 'coupons', 'activity'] as const;

beforeEach(async () => {
  for (const t of TABLES) await (db as any)[t].clear();
  useSettings.setState({
    systemId: 'kirana' as any, workerServiceEnabled: false, loyaltyEnabled: false,
    language: 'en', billLanguage: 'en', billLangSections: {}, currency: '₹',
  });
  await db.products.bulkAdd([rice, salt]);
  await db.customers.add({ id: 'c1', name: 'Ramesh', phone: '9811012345', points: 0, credit: 0, totalSpend: 0, visits: 0, createdAt: 0 } as any);
  useCart.setState({ lines: [], customerId: 'c1', customerName: 'Ramesh', coupon: null, billDiscount: 0, pointsRedeemed: 0, exchange: null });
});

const creditOf = async () => (await db.customers.get('c1'))!.credit;
const ledgerOf = async () => (await db.ledger.where('partyId').equals('c1').toArray())
  .sort((a: any, b: any) => a.ts - b.ts || a.amount - b.amount);

describe('Hissa 1 — Customer Balance: poora 4-step cycle', () => {
  it('(1) change jama → (2) adjust → (3) baki khata → (4) void se sab ulta', async () => {
    // STEP 1 — bill ₹450, ₹500 cash diye, ₹50 change khate me jama
    useCart.setState({ lines: [line(rice)] });
    const s1 = await finalizeSale({ payMode: 'cash', tendered: 500, balance: { depositChange: true } });
    expect(s1.total).toBe(450);
    expect(s1.balanceDeposit).toBe(50);
    expect(s1.change).toBe(0); // change haath me nahi, khate me gaya
    expect(s1.khataAfter).toBe(-50);
    expect(await creditOf()).toBe(-50); // − = jama
    let led = await ledgerOf();
    expect(led).toHaveLength(1);
    expect(led[0]).toMatchObject({ direction: 'in', amount: 50, balanceAfter: -50 });
    // Bill par line — teeno bhashaon me
    expect(khataLinesForSale(s1, fmt, 'en')[0]).toBe('Deposited in your account: ₹50 (total deposited: ₹50) — will be adjusted in your next bill');
    expect(khataLinesForSale(s1, fmt, 'hinglish')[0]).toBe('Khate me jama: ₹50 (kul jama: ₹50) — agle bill me adjust hoga');
    expect(khataLinesForSale(s1, fmt, 'hi')[0]).toContain('आपके खाते में जमा: ₹50');
    // Asli receipt (English bill) par bhi chhapi
    const html1 = receiptHTML(s1, useSettings.getState() as any);
    expect(html1).toContain('Deposited in your account: ₹50.00 (total deposited: ₹50.00)');

    // STEP 2 — wahi graahak, ₹120 ka bill, ₹50 balance se adjust, ₹70 cash
    useCart.setState({ lines: [line(salt)], customerId: 'c1', customerName: 'Ramesh' });
    const s2 = await finalizeSale({ payMode: 'cash', tendered: 70, balance: { useBalance: 50 } });
    expect(s2.total).toBe(120);
    expect(s2.balanceUsed).toBe(50);
    expect(s2.change).toBe(0);
    expect(await creditOf()).toBe(0); // jama khatm
    led = await ledgerOf();
    expect(led).toHaveLength(2);
    expect(led[1]).toMatchObject({ direction: 'out', amount: 50, balanceAfter: 0 });
    expect(khataLinesForSale(s2, fmt, 'en')[0]).toContain('Adjusted from your account balance: ₹50');

    // STEP 3 — ₹450 ka bill, sirf ₹400 diye → ₹50 khata baki (split: cash + credit)
    useCart.setState({ lines: [line(rice)], customerId: 'c1', customerName: 'Ramesh' });
    const s3 = await finalizeSale({ payMode: 'split', splits: [{ mode: 'cash', amount: 400 }, { mode: 'credit', amount: 50 }] });
    expect(s3.total).toBe(450);
    expect(await creditOf()).toBe(50); // + = baki
    led = await ledgerOf();
    expect(led).toHaveLength(3);
    expect(led[2]).toMatchObject({ direction: 'out', amount: 50, balanceAfter: 50 });
    expect(khataLinesForSale(s3, fmt, 'en')[0]).toBe('Balance due: ₹50 (total due: ₹50)');
    expect(khataLinesForSale(s3, fmt, 'hinglish')[0]).toBe('Khata baki: ₹50 (kul baki: ₹50)');
    expect(khataLinesForSale(s3, fmt, 'hi')[0]).toContain('खाता बाकी: ₹50');
    const html3 = receiptHTML(s3, useSettings.getState() as any);
    expect(html3).toContain('Balance due: ₹50.00 (total due: ₹50.00)');

    // STEP 4 — teesra bill VOID → saari entries ulti, balance pehle jaisa (0)
    await voidSale(s3.id);
    expect(await creditOf()).toBe(0);
    led = await ledgerOf();
    expect(led).toHaveLength(4);
    expect(led[3].direction).toBe('in');
    expect(led[3].amount).toBe(50);
    expect(led[3].note).toContain('void');
    expect(led[3].balanceAfter).toBe(0);
  });

  it('jama wale bill ka VOID jama bhi wapas karta hai (clamp nahi)', async () => {
    useCart.setState({ lines: [line(rice)] });
    const s1 = await finalizeSale({ payMode: 'cash', tendered: 500, balance: { depositChange: true } });
    expect(await creditOf()).toBe(-50);
    await voidSale(s1.id);
    expect(await creditOf()).toBe(0);
    const led = await ledgerOf();
    expect(led.map((e: any) => e.direction)).toEqual(['in', 'out']);
    expect(led[1].balanceAfter).toBe(0);
  });

  it('adjust wale bill ka VOID jama dobara khada kar deta hai', async () => {
    await db.customers.update('c1', { credit: -50 });
    useCart.setState({ lines: [line(salt)] });
    const s2 = await finalizeSale({ payMode: 'cash', tendered: 70, balance: { useBalance: 50 } });
    expect(await creditOf()).toBe(0);
    await voidSale(s2.id);
    expect(await creditOf()).toBe(-50); // jama wapas
  });

  it('live munafa: POS cart aur finalizeSale ka profit EK hi hisaab', async () => {
    const lines = [line(rice, { qty: 2 })];
    const expected = computeTotals(lines, {});
    useCart.setState({ lines });
    const sale = await finalizeSale({ payMode: 'cash', tendered: 900 });
    expect(sale.total).toBe(expected.total);
    expect(sale.profit).toBe(expected.profit);
    expect(sale.profit).toBe(300); // (450−300)×2
    expect(expected.margin).toBeCloseTo(33.33, 1); // POS cart yahi totals.margin dikhata hai
  });

  it('khataStateText teeno bhashaon me', () => {
    expect(khataStateText(-120, fmt, 'en')).toBe('total deposited: ₹120');
    expect(khataStateText(230, fmt, 'en')).toBe('total due: ₹230');
    expect(khataStateText(0, fmt, 'en')).toBe('account clear');
    expect(khataStateText(-120, fmt, 'hinglish')).toBe('kul jama: ₹120');
    expect(khataStateText(230, fmt, 'hinglish')).toBe('kul baki: ₹230');
    expect(khataStateText(-120, fmt, 'hi')).toBe('कुल जमा: ₹120');
  });
});

describe('Hissa 2.2 — Health score + nudges (lib/health)', () => {
  it('khaali dukaan: score crash nahi, 5–100 ke beech', () => {
    const d = healthData({ sales: [], products: [], customers: [], expenses: [], expiryAlertDays: 30 });
    const sc = healthScore(d);
    expect(sc).toBeGreaterThanOrEqual(5);
    expect(sc).toBeLessThanOrEqual(100);
    const nudges = healthNudges(d, { loyaltyEnabled: false, fmt, fmtShort: fmt });
    expect(Array.isArray(nudges)).toBe(true);
    expect(nudges.find((n) => n.id === 'loyalty')?.to).toBe('/loyalty');
  });

  it('sirf out-of-stock ki saza: 40 item out → score 80 (formula)', () => {
    const products = Array.from({ length: 40 }, (_, i) => ({
      id: 'p' + i, name: 'Item ' + i, active: true, trackStock: true, stock: 0, cost: 10, price: 20,
    })) as any;
    const d = healthData({ sales: [], products, customers: [], expenses: [], expiryAlertDays: 30 });
    expect(d.out.length).toBe(40);
    expect(healthScore(d)).toBe(80); // 100 − min(20, 40×0.5)
  });

  it('asal data par nudges: khata due + aaj ki bikri kam + low stock', () => {
    const now = Date.now();
    const mkSale = (ts: number, total: number): Sale => ({
      id: 's' + ts, invoiceNo: 'I', ts, lines: [], subTotal: total, itemDiscount: 0, billDiscount: 0,
      couponValue: 0, taxable: total, gstAmount: 0, roundOff: 0, total, profit: total * 0.3,
      payMode: 'cash', status: 'completed',
    } as Sale);
    // Bikri ke ts din-kinare se bandhe hain (aaj 01:00 / kal 23:00) — ghante-ke-hisab
    // wale offset (now-1h) aadhi-raat ke baad wali ghadi me "kal" me fisal jate the.
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const t0 = dayStart.getTime();
    const sales = [mkSale(t0 - 3600e3, 1000), mkSale(t0 + 3600e3, 200)]; // kal 1000, aaj 200
    const products = [{ id: 'p1', name: 'Oil', active: true, trackStock: true, stock: 1, lowStock: 3, cost: 50, price: 90 }] as any;
    const customers = [{ id: 'c1', name: 'Due Wala', credit: 5000, visits: 3 }] as any;
    const d = healthData({ sales, products, customers, expenses: [], expiryAlertDays: 30, now });
    expect(d.todayRev).toBe(200);
    expect(d.ydayRev).toBe(1000);
    const nudges = healthNudges(d, { loyaltyEnabled: true, fmt, fmtShort: fmt });
    const ids = nudges.map((n) => n.id);
    expect(ids).toContain('dues');
    expect(ids).toContain('today');
    expect(ids).toContain('low');
    expect(nudges.find((n) => n.id === 'dues')?.to).toBe('/reminders');
    expect(nudges.length).toBeLessThanOrEqual(6);
    expect(healthScore(d)).toBeLessThan(100);
  });
});

describe('Hissa 2.4 — ABC + Dead Stock (lib/abc)', () => {
  const mkSale = (lines: { productId: string; name: string; qty: number; price: number; cost: number }[], ts = Date.now(), status = 'completed'): Sale => ({
    id: 's' + Math.random(), invoiceNo: 'I', ts, status,
    lines: lines.map((l) => ({ ...l, discount: 0 })),
    subTotal: 0, itemDiscount: 0, billDiscount: 0, couponValue: 0, taxable: 0, gstAmount: 0,
    roundOff: 0, total: 0, profit: 0, payMode: 'cash',
  } as unknown as Sale);

  it('ABC: A/B/C shreni + har shreni ki revenue % (kul 100%)', () => {
    const sales = [mkSale([
      { productId: 'a', name: 'A-item', qty: 1, price: 800, cost: 500 },
      { productId: 'b', name: 'B-item', qty: 1, price: 150, cost: 90 },
      { productId: 'c', name: 'C-item', qty: 1, price: 50, cost: 30 },
    ])];
    const r = abcAnalysis(sales);
    expect(r.totalRevenue).toBe(1000);
    expect(r.rows.map((x) => x.cls)).toEqual(['A', 'B', 'C']);
    expect(r.classes.A.pct).toBeCloseTo(80, 5);
    expect(r.classes.B.pct).toBeCloseTo(15, 5);
    expect(r.classes.C.pct).toBeCloseTo(5, 5);
    expect(r.classes.A.pct + r.classes.B.pct + r.classes.C.pct).toBeCloseTo(100, 5);
    // void bill kabhi nahi ginta
    const withVoid = abcAnalysis([...sales, mkSale([{ productId: 'a', name: 'A-item', qty: 1, price: 9999, cost: 1 }], Date.now(), 'void')]);
    expect(withVoid.totalRevenue).toBe(1000);
  });

  it('Dead stock: 30/60/90 din ki khidki + fasa paisa', () => {
    const now = Date.now();
    const products = [
      { id: 'old', name: 'Purana', active: true, stock: 4, cost: 100, price: 150 },
      { id: 'never', name: 'KabhiNahi', active: true, stock: 2, cost: 250, price: 400 },
      { id: 'fresh', name: 'Taza', active: true, stock: 5, cost: 10, price: 20 },
      { id: 'zero', name: 'Khaali', active: true, stock: 0, cost: 10, price: 20 },
    ] as any;
    const sales = [
      mkSale([{ productId: 'old', name: 'Purana', qty: 1, price: 150, cost: 100 }], now - 45 * 864e5),
      mkSale([{ productId: 'fresh', name: 'Taza', qty: 1, price: 20, cost: 10 }], now - 2 * 864e5),
    ];
    const d30 = deadStock(products, sales, 30, now);
    expect(d30.items.map((i) => i.product.id).sort()).toEqual(['never', 'old']); // 45 din purana bhi dead (30d me)
    expect(d30.totalValue).toBe(4 * 100 + 2 * 250);
    expect(d30.items.find((i) => i.product.id === 'never')?.lastSoldTs).toBeUndefined();
    expect(d30.items.find((i) => i.product.id === 'old')?.lastSoldTs).toBe(now - 45 * 864e5);
    const d60 = deadStock(products, sales, 60, now);
    expect(d60.items.map((i) => i.product.id)).toEqual(['never']); // 45 din wala 60d khidki me bika hua mana gaya
  });
});

describe('Bhasha — bill teeno bhashaon me + hisse-wise chunav', () => {
  const billSale = (over: any = {}): Sale => ({
    id: 'sb1', invoiceNo: 'INV-00101', ts: Date.now(), customerName: 'Ramesh Kumar',
    lines: [{ id: 'l1', productId: 'p_rice', name: 'Basmati Rice 5kg', qty: 1, price: 450, basePrice: 450, cost: 300, gst: 0, unit: 'pkt', discount: 0 }],
    subTotal: 450, itemDiscount: 0, billDiscount: 0, couponValue: 0, taxable: 450, gstAmount: 0,
    roundOff: 0, total: 450, profit: 150, payMode: 'cash', tendered: 500, change: 0,
    balanceDeposit: 50, khataAfter: -50, status: 'completed', ...over,
  } as Sale);
  const shop = (over: any = {}) => ({
    ...useSettings.getState(), shopName: 'Sharma General Store', shopAddress: 'Main Market, Delhi',
    shopPhone: '9811012345', currency: '₹', ...over,
  });

  it('English bill: 100% English — Devanagari 0, Hinglish shabd 0, balance line English', () => {
    const html = receiptHTML(billSale(), shop({ billLanguage: 'en' }) as any);
    expect(html).toContain('Subtotal');
    expect(html).toContain('Deposited in your account: ₹50.00 (total deposited: ₹50.00)');
    expect(/[\u0900-\u097F]/.test(html)).toBe(false);
    const hinglishWords = ['khata', 'jama', 'baki', 'udhaar', 'graahak', 'munafa', 'bikri', 'kharcha', 'chahiye', 'karein', 'shukriya', 'dhanyavaad', 'kul'];
    for (const w of hinglishWords) {
      expect(new RegExp(`\\b${w}\\b`, 'i').test(html), `English bill me Hinglish shabd mila: ${w}`).toBe(false);
    }
    const wa = saleText(billSale(), shop({ billLanguage: 'en' }) as any);
    expect(wa).toContain('Deposited in your account: ₹50.00 (total deposited: ₹50.00)');
    expect(/[\u0900-\u097F]/.test(wa)).toBe(false);
  });

  it('Hindi bill: pura Devanagari labels + Hindi me rakam shabdon me', () => {
    const html = receiptHTML(billSale(), shop({ billLanguage: 'hi' }) as any);
    expect(html).toContain('कुल'); // TOTAL
    expect(html).toContain('सामान'); // Item header
    expect(html).toContain('आपके खाते में जमा: ₹50');
    const a4 = receiptHTML(billSale(), shop({ billLanguage: 'hi' }) as any, 'a4');
    expect(a4).toContain('रुपये'); // total in words — Hindi (A4 par shabdon me rakam)
    const wa = saleText(billSale(), shop({ billLanguage: 'hi' }) as any);
    expect(wa).toContain('आपके खाते में जमा: ₹50');
  });

  it('Hinglish bill: maujood style — Khate me jama line', () => {
    const html = receiptHTML(billSale(), shop({ billLanguage: 'hinglish' }) as any);
    expect(html).toContain('Khate me jama: ₹50.00 (kul jama: ₹50.00)');
    expect(html).toContain('agle bill me adjust hoga');
    const wa = saleText(billSale(), shop({ billLanguage: 'hinglish' }) as any);
    expect(wa).toContain('Khate me jama: ₹50.00');
  });

  it('Hisse-wise: bill English + sirf footer Hindi (mithai template)', () => {
    const html = receiptHTML(billSale(), shop({
      billLanguage: 'en', defaultTemplate: 'thermal-mithai', billLangSections: { footer: 'hi' },
    }) as any);
    expect(html).toContain('Description'); // item table English
    expect(html).toContain('Payable Amt'); // totals English
    expect(html).toContain('Deposited in your account'); // khata English (default)
    expect(html).toContain('आने के लिए धन्यवाद'); // footer Hindi — hisse-wise chunav kaam karta hai
    expect(html).toContain('टोकन दिखाकर'); // footer Hindi line 2
  });

  it('Hisse-wise: khata section alag se Hindi, baaki English', () => {
    const html = receiptHTML(billSale(), shop({
      billLanguage: 'en', billLangSections: { khata: 'hi' },
    }) as any);
    expect(html).toContain('Subtotal');
    expect(html).toContain('आपके खाते में जमा: ₹50');
  });

  it('amountInWordsHi — Devanagari rakam', () => {
    expect(amountInWordsHi(1250)).toBe('एक हज़ार दो सौ पचास रुपये मात्र');
    expect(amountInWordsHi(50)).toBe('पचास रुपये मात्र');
    expect(amountInWordsHi(100000)).toBe('एक लाख रुपये मात्र');
    expect(amountInWordsHi(0)).toBe('शून्य रुपये मात्र');
  });
});

describe('Bhasha — software UI shabdkosh', () => {
  it('saare nav labels Hindi me maujood hain (koi English fallback nahi)', () => {
    useSettings.setState({ language: 'hi' });
    for (const n of NAV) {
      expect(t(n.label), `Hindi anuvaad missing: ${n.label}`).not.toBe(n.label);
    }
    expect(t('Dashboard')).toBe('डैशबोर्ड');
    expect(t('Pay & Settle')).toBe('भुगतान करें');
    useSettings.setState({ language: 'hinglish' });
    expect(t('Customers')).toBe('Grahak');
    expect(t('Khata')).toBe('Khata');
    useSettings.setState({ language: 'en' });
    expect(t('Dashboard')).toBe('Dashboard');
  });
});
