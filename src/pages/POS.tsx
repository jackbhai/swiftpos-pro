import { useEffect, useMemo, useRef, useState } from 'react';
import { ScanLine, ScanBarcode, Trash2, Plus, Minus, User, Tag, Pause, Play, Percent, StickyNote, ShoppingCart, X, Grid3x3, List, Star, Truck, Store, Globe, Sparkles, Banknote, Smartphone, ChevronDown } from 'lucide-react';
import { useHolds, useCoupons, useCustomers, useStaff } from '@/hooks/useData';
import { useT, tf } from '@/lib/i18n';
import { useCatalog, useDebounced, searchProducts } from '@/hooks/useCatalog';
import { VirtualList } from '@/components/ui/Virtual';
import { useCart } from '@/store/cart';
import { useSettings, useShop } from '@/store/settings';
import { useSession } from '@/store/session';
import { db, uid } from '@/db/db';
import { computeTotals } from '@/lib/calc';
import { money, cx } from '@/lib/format';
import { finalizeSale } from '@/lib/sale';
import { toast } from '@/store/ui';
import { permsFor } from '@/lib/roles';
import { beep, clickSound, successSound, errorSound, buzz } from '@/lib/sound';
import { useHotkeys } from '@/hooks/useKeys';
import { Modal, Field, Input, Empty, SearchBar, Select, Textarea } from '@/components/ui';
import { ProductCard, ProductRow } from '@/components/pos/ProductGrid';
import PaymentModal from '@/components/pos/PaymentModal';
import ReceiptModal from '@/components/pos/ReceiptModal';
import CustomerPicker from '@/components/pos/CustomerPicker';
import SystemFields from '@/components/pos/SystemFields';
import { useBillMeta } from '@/store/billMeta';
import Scanner from '@/components/pos/Scanner';
import VoiceCartButton from '@/components/pos/VoiceCartButton';
import SaleDetailModal from '@/components/pos/SaleDetailModal';
import WeightPicker from '@/components/pos/WeightPicker';
import { needsWeightPopup, weightPresets } from '@/lib/weight';
import { loadModeCatalog, modeCatalogItems, modeTag, posModeOnlyKey, sortModeFirst } from '@/lib/modeCatalog';
import { itemKind, systemHasServices, defaultKindTab } from '@/lib/itemKind';
import { workerServiceOn, workerTerm } from '@/lib/workers';
import { fefoPick, findSubstitutes, scheduleOf, rxGate } from '@/lib/pharmacy';
import { stockGate } from '@/lib/freedom';
import LiveChips from '@/components/LiveChips';
import { usePackageAccounts } from '@/hooks/useData';
import { packageBalance, usableAccounts } from '@/lib/packages';
import { creditCheck, productForWeighCode } from '@/lib/kirana';
import { convertToProductUnit } from '@/lib/weight';
import { creditPortionOf } from '@/lib/sale';
import { advanceOf } from '@/lib/khata';
import { expectedBalanceUse, amountDue } from '@/lib/payDue';
import { nextKotNo, splitByItems, stageFromKot, kotAge, kotIsLate, kotHTML, toggleAddon, lineUnitPrice, COURSES, ORDER_TYPE_LABEL, KOT_FLOW } from '@/lib/rms';
import { printHTML } from '@/lib/receipt';
import OrderProgress from '@/components/pos/OrderProgress';
import type { Product, Sale, HeldBill, KotLineState } from '@/db/types';

const VOID_REASONS = ['Customer cancelled', 'Wrong item', 'Out of stock', 'Changed mind', 'Quality issue', 'Other'];

const CHANNELS = [
  { id: 'counter', label: 'Counter', icon: Store },
  { id: 'takeaway', label: 'Takeaway', icon: ShoppingCart },
  { id: 'delivery', label: 'Delivery', icon: Truck },
  { id: 'online', label: 'Online', icon: Globe },
] as const;

export default function POS() {
  const tt = useT();
  const { products, loading: catLoading } = useCatalog();
  const holds = useHolds() || [];
  const coupons = useCoupons() || [];
  const customers = useCustomers() || [];
  const pkgAccounts = usePackageAccounts() || [];
  const staffList = useStaff() || [];
  const cart = useCart();
  const s = useSettings();
  const { terms, modules, system, profile } = useShop();
  const workerOn = workerServiceOn(s, system.id);
  const term = workerTerm(system.id);
  const workers = staffList.filter((w: any) => w.active);
  const billMeta = useBillMeta();
  const session = useSession();

  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const [favOnly, setFavOnly] = useState(false);
  const [recentOnly, setRecentOnly] = useState(false);
  const [layout, setLayout] = useState<'grid' | 'list'>(s.posLayout);
  const [cartOpen, setCartOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [billScanOpen, setBillScanOpen] = useState(false);
  const [billSale, setBillSale] = useState<Sale | null>(null);
  const [custOpen, setCustOpen] = useState(false);
  // L7 — bill ke kam-istemal chips (Charges/Note/Exchange/Clear) "View more"
  // ke peeche; roz ke Discount + Hold upar hi rehte hain (owner ki shart).
  const [moreChips, setMoreChips] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [holdOpen, setHoldOpen] = useState(false);
  const [kotOpenId, setKotOpenId] = useState<string | null>(null);
  const [splitSel, setSplitSel] = useState<Set<string>>(new Set());
  const [voidLineId, setVoidLineId] = useState<string | null>(null);
  const delAddr = cart.deliveryAddr || '';
  const riderName = cart.riderName || '';
  const setDelAddr = (v: string) => cart.setDeliveryMeta({ deliveryAddr: v });
  const setRiderName = (v: string) => cart.setDeliveryMeta({ riderName: v });
  const [discOpen, setDiscOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [exchOpen, setExchOpen] = useState(false);
  const [chargeOpen, setChargeOpen] = useState(false);
  const [lineEdit, setLineEdit] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [weigh, setWeigh] = useState<Product | null>(null);
  const [variantFor, setVariantFor] = useState<Product | null>(null);
  // Billing scope: DEFAULT = saare active items (owner ka pakka niyam —
  // pehle mode-catalogue hote hi baaki items chhup jate the, seed wale
  // 100 items billing par gayab the). "Sirf mode items" sirf tab jab
  // dukaan-daar khud chune; pasand per-system localStorage me yaad
  // rehti hai, par pehli baar hamesha SAB dikhta hai.
  const [modeOnly, setModeOnly] = useState<boolean>(() => {
    try { return localStorage.getItem(posModeOnlyKey(system.id)) === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { setModeOnly(localStorage.getItem(posModeOnlyKey(system.id)) === '1'); } catch { setModeOnly(false); }
  }, [system.id]);
  const toggleModeOnly = (v: boolean) => {
    setModeOnly(v);
    try { localStorage.setItem(posModeOnlyKey(system.id), v ? '1' : '0'); } catch { /* private mode */ }
  };
  const [catalogPromptOff, setCatalogPromptOff] = useState(false);
  const hasServices = systemHasServices(system.id);
  const [kindTab, setKindTab] = useState<'all' | 'services' | 'products'>(() => defaultKindTab(system.id));
  useEffect(() => { setKindTab(defaultKindTab(system.id)); }, [system.id]);
  const searchRef = useRef<HTMLInputElement>(null);
  const dq = useDebounced(q, 130);
  const scanBuf = useRef({ text: '', t: 0 });

  useEffect(() => setLayout(s.posLayout), [s.posLayout]);

  // Mode catalogue scoping is computed before the category bar (below).
  const modeItems = useMemo(
    () => products.filter((p) => p.active && p.tags?.includes(modeTag(system.id))),
    [products, system.id],
  );
  const modeScoped = modeItems.length > 0 && modeOnly;
  const activeTotal = useMemo(() => products.filter((p) => p.active).length, [products]);
  const showCatalogPrompt = !catalogPromptOff && modeItems.length === 0 && products.length > 0
    && modeCatalogItems(system.id).length > 0;

  const categories = useMemo(() => {
    const src = modeScoped ? modeItems : products;
    const m = new Map<string, number>();
    src.forEach((p: Product) => p.active && m.set(p.category, (m.get(p.category) || 0) + 1));
    return ['All', ...[...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)];
  }, [products, modeScoped, modeItems]);

  const filtered = useMemo(() => {
    let list = products.filter((p) => p.active);
    if (modeScoped) list = list.filter((p) => p.tags?.includes(modeTag(system.id)));
    if (hasServices && kindTab !== 'all') {
      const want = kindTab === 'services' ? 'service' : 'product';
      list = list.filter((p) => itemKind(p) === want);
    }
    if (favOnly) list = list.filter((p) => p.favorite);
    if (recentOnly && session.recentProductIds.length) {
      const recentSet = new Set(session.recentProductIds);
      const rank = new Map(session.recentProductIds.map((id, i) => [id, i]));
      list = list.filter((p) => recentSet.has(p.id)).sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
    }
    if (!recentOnly && cat !== 'All') list = list.filter((p) => p.category === cat);
    if (dq.trim()) return searchProducts(list as any, dq, 400) as any[];
    if (recentOnly) return list;
    // Trade ke apne items pehle/upar, baaki saare uske baad — default
    // view me kuch chhupa nahi (ginati Inventory se milti hai).
    return sortModeFirst(list, system.id);
  }, [products, dq, cat, favOnly, recentOnly, session.recentProductIds, modeScoped, system.id, kindTab, hasServices]);

  const totals = computeTotals(cart.lines, {
    billDiscount: cart.billDiscount,
    billDiscountType: cart.billDiscountType,
    coupon: cart.coupon,
    taxInclusive: s.taxInclusive,
    roundOff: s.roundOff,
    roundMode: s.roundMode,
    pointsRedeemed: cart.pointsRedeemed,
    pointValue: s.pointValue,
    serviceChargePct: cart.serviceChargePct || (s.serviceChargeEnabled ? s.serviceChargePct : 0),
    deliveryCharge: cart.deliveryCharge || (cart.channel === 'delivery' ? s.deliveryCharge : 0),
    packagingCharge: cart.packagingCharge || (cart.channel !== 'counter' ? s.packagingCharge : 0),
    tip: cart.tip,
    exchangeValue: cart.exchange?.value ?? 0,
  });

  const customer = customers.find((c: any) => c.id === cart.customerId);

  // Customer payable (owner ne live par pakda): jama wale graahak par
  // upar wali strip wada karti hai "will be adjusted in this bill",
  // par neeche Total Payable ab bhi pura bill dikhata tha — modal ke
  // Amount Due wali hi jad, ek screen pehle. Ab cart ka payable bhi
  // wahi payDue helper se: jama poori adjust (bill tak) ghat kar.
  const custAdvance = customer ? advanceOf(customer.credit) : 0;
  const cartAdjUsed = expectedBalanceUse(custAdvance, totals.total);
  const custPayable = amountDue(totals.total, cartAdjUsed);

  const [vw, setVw] = useState(typeof window === 'undefined' ? 1200 : window.innerWidth);
  useEffect(() => {
    const onR = () => setVw(window.innerWidth);
    window.addEventListener('resize', onR);
    return () => window.removeEventListener('resize', onR);
  }, []);
  const inCartQtyById = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of cart.lines) m.set(l.productId, +((m.get(l.productId) || 0) + l.qty).toFixed(3));
    return m;
  }, [cart.lines]);

  const upsellItems = useMemo(() => {
    if (!cart.lines.length || !products.length) return [];
    const inCart = new Set(cart.lines.map((l) => l.productId));
    const cats = new Set(cart.lines.map((l) => products.find((p) => p.id === l.productId)?.category).filter(Boolean));
    return products
      .filter((p) => p.active && !inCart.has(p.id) && !p.soldOut && (!p.trackStock || p.stock > 0))
      .sort((a, b) => (Number(b.favorite) - Number(a.favorite)) + (cats.has(a.category) ? 0 : 1) - (cats.has(b.category) ? 0 : 1))
      .slice(0, 4);
  }, [cart.lines, products]);

  const cols = vw >= 1536 ? 5 : vw >= 1280 ? 4 : vw >= 768 ? 4 : s.gridCols;

  /** Line-scope capture values that live on the product itself — pharmacy
   * batch/expiry are prefilled onto the bill line so they print on the bill
   * and can be corrected per line in the Line Editor. */
  const lineMetaFor = (p: Product) => {
    const meta: Record<string, string> = {};
    for (const f of system.capture) {
      if (f.scope !== 'line') continue;
      if (f.key === 'batch' && p.batch) meta.batch = p.batch;
      if (f.key === 'expiry' && p.expiry) meta.expiry = p.expiry;
      if (f.key === 'daysSupply' && p.daysSupply) meta.daysSupply = String(p.daysSupply);
    }
    return Object.keys(meta).length ? meta : undefined;
  };

  const addProduct = (input: Product) => {
    let p = input;
    // Pharmacy FEFO: when the same medicine sits in several batch rows,
    // bill from the batch that expires first — never a later batch while
    // an earlier one is still on the shelf.
    if (system.id === 'pharmacy') {
      const f = fefoPick(products as Product[], input);
      if (f.isBatchPick) {
        p = f.pick;
        toast(`FEFO batch: ${p.batch ?? ''} · expiry ${p.expiry ?? '—'} (pehle expire hone wala batch)`);
      }
    }
    // Fashion/retail: size-colour variant quick-pick before the item lands.
    if (p.variants?.length && (system.caps.includes('variants') || profile.modules.variants)) {
      setVariantFor(p);
      clickSound();
      return false;
    }
    // OWNER RULE: stock khatam = Out of Stock — add NAHI hoga.
    // Cart me pehle se pada qty bhi gin kar faisla hota hai.
    const inCartQty = cart.lines
      .filter((l) => l.productId === p.id)
      .reduce((a, l) => a + l.qty, 0);
    if (stockGate(p, inCartQty) === 'block') {
      errorSound();
      buzz('warning');
      toast(tf('{name} — Out of Stock', { name: p.name }), 'err');
      return false;
    }
    if (!s.oneTapAdd && needsWeightPopup(system.id, profile.id, p.unit)) {
      setWeigh(p);
      clickSound();
      return false;
    }
    const r = cart.add(p, 1, undefined, lineMetaFor(p));
    if (r === 'out') {
      errorSound();
      buzz('warning');
      toast(tf('{name} — Out of Stock', { name: p.name }), 'err');
      return false;
    }
    if (r === 'capped') toast(`Bas itna hi stock bacha tha — cart me utna hi add hua`);
    else {
      // Owner bug (2026-11-30): add par koi popup nahi aata tha — item
      // chup-chaap background me jud jata tha. Ab har add par saaf
      // feedback, cart ki kul ginati ke saath.
      const qtyNow = useCart.getState().lines
        .filter((l) => l.productId === p.id)
        .reduce((a, l) => a + l.qty, 0);
      toast(tf('✓ {name} added — {qty} {unit} in cart', { name: p.name, qty: qtyNow, unit: p.unit || 'pcs' }));
    }
    session.pushRecent(p.id);
    clickSound();
    buzz('light');
    return true;
  };

  const confirmWeight = (qty: number) => {
    if (!weigh || !(qty > 0)) return;
    const r = cart.add(weigh, qty, undefined, lineMetaFor(weigh));
    if (r === 'out') {
      errorSound();
      buzz('warning');
      toast(tf('{name} — Out of Stock', { name: weigh.name }), 'err');
      setWeigh(null);
      return;
    }
    session.pushRecent(weigh.id);
    clickSound();
    buzz('light');
    toast(r === 'capped' ? tf('{name} — only that much stock was left, only that much was added', { name: weigh.name }) : tf('Added {name}', { name: weigh.name }));
    setWeigh(null);
  };

  const confirmVariant = (p: Product, variantName: string) => {
    const r = cart.add(p, 1, variantName, lineMetaFor(p));
    setVariantFor(null);
    if (r === 'out') {
      errorSound();
      buzz('warning');
      return toast(tf('{name} ({variant}) — Out of Stock', { name: p.name, variant: variantName }), 'err');
    }
    if (r === 'capped') toast(`Bas itna hi stock bacha tha — cart me utna hi add hua`);
    else toast(tf('✓ {name} ({variant}) added', { name: p.name, variant: variantName }));
    session.pushRecent(p.id);
    clickSound();
    buzz('light');
  };

  const onScan = (code: string) => {
    // Weigh-scale PLU label (kirana loose items): "21 + PLU + weight".
    // A real weight in the code bills directly; 00000 means weigh now.
    const w = productForWeighCode(products as Product[], code);
    if (w) {
      beep();
      if (w.weightGrams > 0) {
        const qty = convertToProductUnit(w.weightGrams, 'g', w.product.unit);
        const r = cart.add(w.product, qty, undefined, lineMetaFor(w.product));
        if (r === 'out') {
          errorSound();
          buzz('warning');
          return toast(tf('{name} — Out of Stock', { name: w.product.name }), 'err');
        }
        session.pushRecent(w.product.id);
        toast(r === 'capped'
          ? `${w.product.name} — bas itna hi stock bacha tha, utna hi add hua`
          : `Added: ${w.product.name} · ${w.weightGrams}g`);
      } else {
        setWeigh(w.product);
        toast(`${w.product.name} — counter par wazan daaliye`);
      }
      return;
    }
    const p = products.find((x: Product) => x.barcode === code || x.sku === code);
    if (p) {
      // Feedback addProduct ke andar hi hai (✓ jud gaya) — yahan dobara
      // toast karne se ek hi scan par do popup aate the.
      addProduct(p);
      beep();
    } else {
      errorSound();
      buzz('warning');
      toast(tf('No {product} for barcode: {code}', { product: terms.product.toLowerCase(), code }), 'err');
    }
  };

  // Bill ke neeche chhape barcode se wahi bill kholo — return /
  // exchange ke samay. invoiceNo par index hai, match exact hai;
  // haath se type kiye number ke liye case maaf (equalsIgnoreCase).
  const onBillScan = async (code: string) => {
    const c = code.trim();
    if (!c) return;
    const hit = (await db.sales.where('invoiceNo').equals(c).first())
      ?? (await db.sales.where('invoiceNo').equalsIgnoreCase(c).first());
    if (hit) {
      beep();
      setBillSale(hit as Sale);
    } else {
      errorSound();
      buzz('warning');
      toast(tf('No bill found for invoice {code}', { code: c }), 'err');
    }
  };

  const doHold = async () => {
    if (!cart.lines.length) {
      errorSound();
      return toast(tt('Cart is empty'), 'err');
    }
    // Table wala order = asal KOT: number, table, waiter, order type aur
    // har line ki kitchen haalat (pending) ke saath hold banta hai.
    const isKot = !!cart.tableId || !!modules.tables;
    await db.holds.add({
      id: uid('h_'),
      label: cart.customerName || tf('Hold {n}', { n: holds.length + 1 }),
      lines: cart.lines,
      customerId: cart.customerId,
      ts: Date.now(),
      note: cart.note,
      tableId: cart.tableId,
      tableName: cart.tableName,
      kotNo: isKot ? nextKotNo(holds as HeldBill[]) : undefined,
      waiterName: cart.waiterName,
      orderType: cart.tableId ? 'dine-in' : cart.channel === 'delivery' ? 'delivery' : cart.channel === 'takeaway' ? 'takeaway' : 'dine-in',
      lineStates: Object.fromEntries(cart.lines.map((l) => [l.id, 'pending' as KotLineState])),
      deliveryAddress: cart.channel === 'delivery' ? delAddr.trim() || undefined : undefined,
      riderName: cart.channel === 'delivery' ? riderName.trim() || undefined : undefined,
    });
    cart.clear();
    setDelAddr(''); setRiderName('');
    clickSound();
    buzz('medium');
    toast(isKot ? tt('KOT sent to kitchen') : tt('Bill held successfully'));
    setCartOpen(false);
  };

  /* ---- KOT board actions (holds modal) ---- */
  const prodById = useMemo(() => new Map((products as Product[]).map((p) => [p.id, p])), [products]);
  const patchHold = async (h: HeldBill, patch: Partial<HeldBill>) => { await db.holds.update(h.id, patch as any); };
  const advanceKotLine = async (h: HeldBill, lineId: string) => {
    const cur = h.lineStates?.[lineId] ?? 'pending';
    const idx = KOT_FLOW.indexOf(cur);
    if (idx < 0 || idx >= KOT_FLOW.length - 1) return;
    await patchHold(h, { lineStates: { ...(h.lineStates ?? {}), [lineId]: KOT_FLOW[idx + 1] } });
    clickSound();
  };
  const voidKotLine = async (h: HeldBill, lineId: string, reason: string) => {
    await patchHold(h, {
      lineStates: { ...(h.lineStates ?? {}), [lineId]: 'void' },
      voidReasons: { ...(h.voidReasons ?? {}), [lineId]: reason },
    });
    setVoidLineId(null);
    toast(tt('Item voided'));
  };
  const splitKot = async (h: HeldBill) => {
    const picked = h.lines.filter((l) => splitSel.has(l.id));
    if (!picked.length || picked.length === h.lines.length) return;
    const amounts = splitByItems(h.lines, splitSel);
    const rest = h.lines.filter((l) => !splitSel.has(l.id));
    await db.holds.add({
      id: uid('h_'), label: tf('{label} (split)', { label: h.label }), lines: picked, customerId: h.customerId,
      ts: Date.now(), note: h.note, tableId: h.tableId, tableName: h.tableName,
      kotNo: nextKotNo([...(holds as HeldBill[]), h]), waiterName: h.waiterName, orderType: h.orderType,
      lineStates: Object.fromEntries(picked.map((l) => [l.id, h.lineStates?.[l.id] ?? 'pending'])),
    });
    await patchHold(h, { lines: rest });
    setSplitSel(new Set());
    toast(tf('Bill split — new KOT {amount}', { amount: money(amounts.picked, s.currency) }));
  };
  const mergeKot = async (h: HeldBill) => {
    const others = (holds as HeldBill[]).filter((x) => x.id !== h.id && x.tableId && x.tableId === h.tableId);
    if (!others.length) return;
    const lines = [...h.lines, ...others.flatMap((o) => o.lines)];
    const lineStates = { ...(h.lineStates ?? {}), ...Object.assign({}, ...others.map((o) => o.lineStates ?? {})) };
    await patchHold(h, { lines, lineStates });
    for (const o of others) await db.holds.delete(o.id);
    toast(tt('KOTs merged'));
  };

  const missingBillFields = () =>
    system.capture.filter((f) => f.scope === 'bill' && f.required && !billMeta.values[f.key]);

  const openPay = () => {
    if (s.customerRequired && !cart.customerId) {
      errorSound();
      buzz('warning');
      setCustOpen(true);
      return toast(tt('Customer required'), 'err');
    }
    const need = missingBillFields();
    if (need.length) {
      errorSound();
      buzz('warning');
      return toast(tf('{fields} required before payment', { fields: need.map((f) => f.label).join(', ') }), 'err');
    }
    clickSound();
    buzz('light');
    setPayOpen(true);
  };

  /* L2 — Turant bill: sabse aam do raaste (Cash exact / UPI) bina
   * PaymentModal khole — modal ka poora flow (split, khata,
   * balance-adjust) Pay & Settle par waisa hi rehta hai. Customer ki
   * jama (deposit, credit < 0) lagi ho to turant-raasta modal par hi
   * bhejta hai, taaki balance adjustment chup-chaap skip na ho jaye. */
  const quickPay = (mode: 'cash' | 'upi') => {
    if (!cart.lines.length) return;
    if (s.customerRequired && !cart.customerId) {
      errorSound();
      buzz('warning');
      setCustOpen(true);
      return toast(tt('Customer required'), 'err');
    }
    if (customer && customer.credit < 0) return openPay();
    const need = missingBillFields();
    if (need.length) {
      errorSound();
      buzz('warning');
      return toast(tf('{fields} required before payment', { fields: need.map((f) => f.label).join(', ') }), 'err');
    }
    void pay(mode, mode === 'cash' ? totals.total : undefined);
  };

  /** Cheapest same-salt alternative for a pharmacy cart line (E1). */
  const bestSub = (l: (typeof cart.lines)[number]) => {
    if (system.id !== 'pharmacy') return null;
    const prod = (products as Product[]).find((p) => p.id === l.productId);
    if (!prod) return null;
    const cheaper = findSubstitutes(products as Product[], prod).filter((x) => x.saving > 0);
    return cheaper.length ? cheaper[0] : null;
  };

  const payingRef = useRef(false);
  const pay = async (mode: any, tendered?: number, splits?: any, balance?: { depositChange?: boolean; useBalance?: number }, giftCard?: { id: string; amount: number }) => {
    // UI-star ka double-tap lock (lib finalizeSale me bhi dedupe
    // lock hai — ye dusri parat hai taaki button dabte hi pratikriya
    // dikhe aur dohra prayas yahi ruk jaye).
    if (payingRef.current) return;
    payingRef.current = true;
    try { await payInner(mode, tendered, splits, balance, giftCard); } finally { payingRef.current = false; }
  };

  const payInner = async (mode: any, tendered?: number, splits?: any, balance?: { depositChange?: boolean; useBalance?: number }, giftCard?: { id: string; amount: number }) => {
    // Pharmacy Schedule-H/H1 (Phase I): DEFAULT me koi rok nahi — sirf
    // badge. Malik ne Settings me "Rx zaroori" ON kiya ho tabhi doctor +
    // patient bina bill rukta hai.
    if (system.id === 'pharmacy') {
      const byId = new Map((products as Product[]).map((p) => [p.id, p]));
      const gate = rxGate(cart.lines as any, byId, billMeta.values, !!cart.customerId, s.requireRxForScheduleH);
      if (gate.blocked) {
        errorSound(); buzz('warning');
        return toast(`Schedule-H/H1 dawai par ${gate.missing.join(' + ')} zaroori hai (Settings me Rx rule ON hai)`, 'err');
      }
      if (gate.h1Count > 0 && gate.missing.length) {
        toast(`ℹ Schedule-H/H1 dawai — ${gate.missing.join(' + ')} khali hai (sirf sujhav, bill ban raha hai)`);
      }
    }
    // Khata guard (E2): a credit sale that crosses the customer's limit
    // warns by default, and blocks when the owner turned blocking on.
    const cp = creditPortionOf(mode, totals.total, splits);
    if (cp > 0 && customer) {
      const chk = creditCheck(customer, cp);
      if (chk.exceeds) {
        if (s.creditLimitBlock) {
          errorSound(); buzz('warning');
          return toast(`Khata limit cross: total udhaar ${money(chk.projected, s.currency)} > limit ${money(chk.limit, s.currency)}`, 'err');
        }
        toast(` Khata limit cross hoga — udhaar ${money(chk.projected, s.currency)} / limit ${money(chk.limit, s.currency)}`);
      }
    }
    const billedTableId = cart.tableId;
    try {
      const sale = await finalizeSale({ payMode: mode, tendered, splits, balance, giftCard });
      setPayOpen(false);
      setCartOpen(false);
      setReceipt(sale);
      // Cart kisi live (QR) order se load hua tha to sale usi order
      // se jud jaye — guest ko 'Bill ban gaya' (stage 5) dikhega.
      import('@/lib/live/engine').then((m) => m.linkSaleToLiveOrder(sale.id)).catch(() => {});
      // Bill ban gaya → table ki haalat 'billed' (floor par rang badalta hai).
      if (billedTableId) { try { await db.restaurantTables.update(billedTableId, { status: 'billed' } as any); } catch { /* table row na ho to bill phir bhi sahi hai */ } }
      successSound();
      buzz('success');
      if (s.autoPrint) {
        setTimeout(() => document.getElementById('auto-print-trigger')?.click(), 100);
      }
    } catch (e: any) {
      errorSound();
      buzz('warning');
      toast(e.message ?? tt('Payment failed'), 'err');
    }
  };

  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (s.autoFocusSearch) {
      setTimeout(() => searchRef.current?.focus(), 60);
    }
  }, [s.autoFocusSearch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement;
      const typingInSearch = el === searchRef.current;
      if (el && ['INPUT', 'TEXTAREA'].includes(el.tagName) && !typingInSearch) return;
      const now = Date.now();
      const b = scanBuf.current;
      if (now - b.t > 90) b.text = '';
      b.t = now;
      if (e.key === 'Enter') {
        if (b.text.length >= 4) {
          onScanRef.current(b.text);
          if (typingInSearch) setQ('');
          b.text = '';
          e.preventDefault();
        }
        return;
      }
      if (e.key.length === 1) b.text += e.key;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useHotkeys({
    'mod+enter': (e) => {
      e.preventDefault();
      cart.lines.length && openPay();
    },
    f8: (e) => {
      e.preventDefault();
      setScanOpen(true);
    },
    f9: (e) => {
      e.preventDefault();
      doHold();
    },
    f10: (e) => {
      e.preventDefault();
      setCustOpen(true);
    },
    '/': (e) => {
      if (document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    },
  });

  const CartBody = (
    <div className="flex h-full flex-col bg-surface/90">
      {/* Customer + Channel Bar */}
      <div className="space-y-2 border-b border-line p-3">
        <div className="flex gap-2">
          <button
            onClick={() => { clickSound(); setCustOpen(true); }}
            className={cx(
              'flex flex-1 items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition active:scale-95',
              cart.customerId
                ? 'border-brand/60 bg-brand/10 text-brand shadow-sm'
                : 'border-line bg-surface2/60 text-ink2 hover:border-brand/40',
            )}
          >
            <User size={15} />
            <span className="min-w-0 flex-1 truncate">
              {cart.customerName ?? tf('Walk-in {customer}', { customer: terms.customer })}
            </span>
            {customer && (
              <span className="shrink-0 rounded-md bg-brand/20 px-1.5 py-0.5 text-[10px] font-extrabold text-brand">
                {tf('{points} pts', { points: customer.points })}
              </span>
            )}
            {customer && customer.credit < 0 && (
              <span className="shrink-0 rounded-md bg-ok/20 px-1.5 py-0.5 text-[10px] font-extrabold text-ok">
                {tf('{amount} deposited — will be adjusted in this bill', { amount: money(-customer.credit, s.currency) })}
              </span>
            )}
            {customer?.creditLimit ? (
              <span className={cx('shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold',
                customer.credit >= customer.creditLimit ? 'bg-bad/20 text-bad' : 'bg-surface2 text-ink2')}>
                {tf('Khata {amount}/{limit}', { amount: money(customer.credit, s.currency), limit: money(customer.creditLimit, s.currency) })}
              </span>
            ) : customer && customer.credit > 0 ? (
              <span className="shrink-0 rounded-md bg-warn/20 px-1.5 py-0.5 text-[10px] font-extrabold text-warn">
                {tf('Khata {amount} due', { amount: money(customer.credit, s.currency) })}
              </span>
            ) : null}
          </button>
          {cart.customerId && cart.lines.length === 0 && (
            <button
              type="button"
              onClick={async () => {
                const prev = (await db.sales.where('customerId').equals(cart.customerId!).reverse().toArray())
                  .find((x) => x.status === 'completed' && x.lines?.length);
                if (!prev) return toast(tt('No previous bill found'), 'info');
                let added = 0;
                for (const l of prev.lines) {
                  const prod = products.find((p) => p.id === l.productId);
                  if (prod) {
                    const r = cart.add(prod, l.qty, l.variant, l.meta);
                    if (r !== 'out') added++;
                  }
                }
                toast(added ? tf('{count} items added', { count: added }) : tt('Items unavailable'), added ? 'ok' : 'warn');
              }}
              className="btn-soft px-2.5 py-2 text-[11px] shrink-0"
              title={tt('Repeat last bill')}
            >
              {tt('Repeat')}
            </button>
          )}
          <button
            onClick={() => { clickSound(); setHoldOpen(true); }}
            className="btn-ghost relative px-3 text-xs"
            title={tt('Held Bills (F9)')}
          >
            <Pause size={15} />
            {holds.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-extrabold text-black">
                {holds.length}
              </span>
            )}
          </button>
        </div>

        {/* Order Channel Selector */}
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {CHANNELS.map((c) => {
            const Icon = c.icon;
            // In table-service modes the counter IS the dining room.
            const label = tt(c.id === 'counter' && modules.tables ? 'Dine-in' : c.label);
            return (
              <button
                key={c.id}
                onClick={() => { clickSound(); cart.setChannel(c.id); }}
                className={cx('chip flex items-center gap-1.5 py-1 text-xs', cart.channel === c.id && 'chip-on')}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* RMS: table + waiter + delivery details */}
        {(modules.tables || cart.channel === 'delivery') && (
          <div className="flex flex-wrap items-center gap-1.5">
            {cart.tableName && (
              <span className="chip chip-on py-1 text-xs">{tf('Table {name}', { name: cart.tableName })}</span>
            )}
            {modules.tables && (
              <Select
                value={cart.waiterName ?? ''}
                onChange={(e) => cart.setWaiter(e.target.value || undefined)}
                className="w-auto py-1.5 text-xs"
                aria-label={tt('Waiter')}
              >
                <option value="">{tt('Waiter select karein')}</option>
                {workers.map((w: any) => <option key={w.id} value={w.name}>{w.name}</option>)}
                {session.staff?.name && !workers.some((w: any) => w.name === session.staff.name) && (
                  <option value={session.staff.name}>{session.staff.name}</option>
                )}
              </Select>
            )}
            {cart.channel === 'delivery' && (
              <>
                <Input value={delAddr} onChange={(e) => setDelAddr(e.target.value)} placeholder={tt('Delivery address')} className="min-w-[150px] flex-1 py-1.5 text-xs" />
                <Input value={riderName} onChange={(e) => setRiderName(e.target.value)} placeholder={tt('Rider name')} className="w-28 py-1.5 text-xs" />
              </>
            )}
          </div>
        )}
      </div>

      {/* Cart Items List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        <SystemFields compact />
        {cart.lines.length === 0 ? (
          <Empty
            title={tt('Cart is empty')}
            sub={tf('Tap any {product} or scan barcode to add to bill.', { product: terms.product.toLowerCase() })}
            icon={<ShoppingCart size={28} className="text-ink3" />}
          />
        ) : (
          <div className="space-y-2">
            {cart.lines.map((l) => (
              <div
                key={l.id}
                className="rounded-2xl border border-line bg-surface2/60 p-3 hover:border-brand/40 transition"
              >
                <div className="flex items-start gap-2">
                  <button
                    onClick={() => { clickSound(); setLineEdit(l.id); }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-bold text-ink">{l.name}
                      {system.id === 'pharmacy' && (() => { const sch = scheduleOf((products as Product[]).find((p) => p.id === l.productId) ?? ({} as any)); return sch ? <span className="ml-1.5 rounded bg-warn/20 px-1 py-0.5 align-middle text-[9px] font-extrabold text-warn">Sch {sch}</span> : null; })()}
                    </p>
                    <p className="text-[11px] text-ink3 font-medium">
                      {money(l.price, s.currency)} × {l.qty} {l.unit || 'pcs'}
                      {l.discount > 0 && (
                        <span className="text-ok font-bold"> · −{money(l.discount, s.currency)}</span>
                      )}
                      {l.cost > 0 && (
                        <span className="font-bold text-ok"> · {tf('profit {amount}', { amount: money((l.price - l.cost) * l.qty - (l.discount || 0), s.currency) })}</span>
                      )}
                      {l.price !== l.basePrice && (
                        <span className="text-warn font-bold"> · {tt('custom price')}</span>
                      )}
                    </p>
                    {l.note && <p className="truncate text-[11px] font-semibold text-brand italic">“{l.note}”</p>}
                    {l.kind === 'service' && (
                      <p className="text-[11px] font-bold text-brand">
                        {tt('Service')}{l.durationMin ? ` · ${l.durationMin} min` : ''} · {tt('no stock deducted')}
                      </p>
                    )}
                    {l.meta && Object.keys(l.meta).length > 0 && (
                      <p className="truncate text-[11px] font-semibold text-ink2">
                        {Object.entries(l.meta).filter(([, v]) => v).map(([k, v]) => `${system.capture.find((f) => f.key === k)?.label ?? k}: ${v}`).join(' · ')}
                      </p>
                    )}
                  </button>

                  <span className="shrink-0 font-mono text-sm font-extrabold text-ink">
                    {money(l.price * l.qty - l.discount, s.currency)}
                  </span>

                  <button
                    onClick={() => {
                      cart.remove(l.id);
                      clickSound();
                      buzz('light');
                      toast(tf('{name} removed from cart', { name: l.name }), 'info');
                    }}
                    className="shrink-0 rounded-lg p-2.5 text-ink3 hover:text-bad hover:bg-bad/10 transition"
                    aria-label={tf('Remove {name}', { name: l.name })}
                  >
                    <X size={17} />
                  </button>
                </div>

                {/* Stepper + Quick Edit — L2: touch targets 28px -> 40px,
                    counter par ungli se aaram se lagein (Square/Loyverse star) */}
                <div className="mt-2.5 flex items-center gap-2 border-t border-line/50 pt-2">
                  <button
                    onClick={() => {
                      cart.inc(l.id, -1);
                      clickSound();
                      buzz('light');
                    }}
                    className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface text-ink hover:border-brand/50 active:scale-95"
                    aria-label={tt('Less')}
                  >
                    <Minus size={16} />
                  </button>
                  <input
                    value={l.qty}
                    onChange={(e) => cart.setQty(l.id, parseFloat(e.target.value) || 0)}
                    inputMode="decimal"
                    className="h-10 w-16 rounded-xl border border-line bg-surface text-center font-mono text-sm font-bold text-ink outline-none focus:border-brand"
                  />
                  <button
                    onClick={() => {
                      cart.inc(l.id, 1);
                      clickSound();
                      buzz('light');
                    }}
                    className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface text-ink hover:border-brand/50 active:scale-95"
                    aria-label={tt('More')}
                  >
                    <Plus size={16} />
                  </button>

                  <button
                    onClick={() => { clickSound(); setLineEdit(l.id); }}
                    className="ml-auto rounded-lg px-3 py-2.5 text-[11px] font-extrabold text-brand hover:bg-brand/10 transition"
                  >
                    {tt('Edit Line')}
                  </button>
                </div>

                {/* Pharmacy: 1-tap swap to the cheapest same-salt brand. */}
                {bestSub(l) && (
                  <div className="mt-2 flex items-center gap-2 border-t border-line/50 pt-2">
                    <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-ink2">
                      {tf('Cheaper same salt:', {})} <b className="text-ink">{bestSub(l)!.product.name}</b> · {money(bestSub(l)!.product.price, s.currency)} · {tf('margin {margin}%', { margin: bestSub(l)!.marginPct })}
                    </span>
                    <button
                      className="btn-primary shrink-0 px-2 py-1 text-[11px]"
                      onClick={() => {
                        const sub = bestSub(l)!;
                        cart.swapLineProduct(l.id, sub.product, lineMetaFor(sub.product));
                        toast(tf('Substitute applied: {name} — saved {amount}', { name: sub.product.name, amount: money(sub.saving, s.currency) }));
                        clickSound();
                      }}
                    >
                      {tf('Swap · −{amount}', { amount: money(bestSub(l)!.saving, s.currency) })}
                    </button>
                  </div>
                )}

                {/* Salon packages: redeem a prepaid visit against this
                    service line (₹0 line, account draws down at billing). */}
                {l.kind === 'service' && cart.customerId && (
                  l.meta?.packageAccountId ? (
                    <div className="mt-2 flex items-center gap-2 border-t border-line/50 pt-2">
                      <span className="flex-1 text-[11px] font-bold text-ok">{tt(' Package visit — this session is prepaid (₹0)')}</span>
                      <button className="btn-ghost px-2 py-1 text-[11px]" onClick={() => {
                        cart.setPrice(l.id, l.basePrice);
                        cart.setLineMeta(l.id, 'packageAccountId', '');
                      }}>{tt('Undo')}</button>
                    </div>
                  ) : packageBalance(pkgAccounts as any, cart.customerId, l.productId) > 0 ? (
                    <div className="mt-2 flex items-center gap-2 border-t border-line/50 pt-2">
                      <span className="flex-1 text-[11px] font-semibold text-ink2">
                        {tf(' Package: {count} visits left', { count: packageBalance(pkgAccounts as any, cart.customerId, l.productId) })}
                      </span>
                      <button className="btn-primary px-2 py-1 text-[11px]" onClick={() => {
                        const acc = usableAccounts(pkgAccounts as any, cart.customerId, l.productId)[0];
                        if (!acc) return;
                        cart.setPrice(l.id, 0);
                        cart.setLineMeta(l.id, 'packageAccountId', acc.id);
                        toast(tf('Package visit applied — {name}', { name: acc.packageName }));
                        clickSound();
                      }}>{tt('Use package')}</button>
                    </div>
                  ) : null
                )}

                {/* Worker picker — service lines only, and only when the
                    worker-service module is on for this shop. Unassigned is
                    allowed but stays visibly flagged. */}
                {l.kind === 'service' && workerOn && (
                  <div className="mt-2 flex items-center gap-2 border-t border-line/50 pt-2">
                    <span className="shrink-0 text-[11px] font-bold text-ink3">{term}:</span>
                    {workers.length === 0 ? (
                      <span className="text-[11px] font-semibold text-warn">{tf('First add a {term} from the Staff page', { term: term.toLowerCase() })}</span>
                    ) : (
                      <>
                        <Select
                          className="h-8 min-w-0 flex-1 text-xs"
                          value={l.workerId ?? ''}
                          onChange={(e) => {
                            const w = workers.find((x: any) => x.id === e.target.value);
                            cart.setLineWorker(l.id, w?.id, w?.name);
                          }}
                        >
                          <option value="">{tt('— Unassigned —')}</option>
                          {workers.map((w: any) => <option key={w.id} value={w.id}>{w.name}{w.skill ? ` · ${w.skill}` : ''}</option>)}
                        </Select>
                        {!l.workerId && <span className="shrink-0 text-[11px] font-extrabold text-warn"> {tt('not selected')}</span>}
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cart Summary & Checkout Footer */}
      <div className="safe-b border-t border-line bg-surface2/60 p-3 space-y-2.5">
        {/* Quick action chips — roz ke (Discount, Hold) upar; kam-istemal
            wale (Charges, Note, Exchange, Clear) View more ke peeche (L7) */}
        <div className="flex flex-wrap gap-1.5">
          <button className="chip" onClick={() => { clickSound(); setDiscOpen(true); }}>
            <Percent size={12} className="mr-1 inline text-brand" />{tt('Discount')}
          </button>
          <button className="chip" onClick={doHold}>
            <Pause size={12} className="mr-1 inline text-brand" />{tt('Hold')}
          </button>
          <button className="chip" onClick={() => { clickSound(); setMoreChips((v) => !v); }} aria-expanded={moreChips}>
            {moreChips ? tt('View less') : tt('View more')} <ChevronDown size={12} className={moreChips ? 'ml-0.5 inline rotate-180 transition-transform' : 'ml-0.5 inline transition-transform'} />
          </button>
          {/* Exchange laga ho to chip hamesha dikhe (hatane ka rasta band na ho) */}
          {!!cart.exchange && !moreChips && (
            <button className="chip chip-on" onClick={() => { clickSound(); setExchOpen(true); }}>
              <Tag size={12} className="mr-1 inline text-brand" />{tt('Exchange')}{` · ${money(cart.exchange.value, s.currency)}`}
            </button>
          )}
          {moreChips && (
            <>
              <button className="chip" onClick={() => { clickSound(); setChargeOpen(true); }}>
                <Plus size={12} className="mr-1 inline text-brand" />{tt('Charges')}
              </button>
              <button className="chip" onClick={() => { clickSound(); setNoteOpen(true); }}>
                <StickyNote size={12} className="mr-1 inline text-brand" />{tt('Note')}
              </button>
              <button className={cx('chip', cart.exchange && 'chip-on')} onClick={() => { clickSound(); setExchOpen(true); }}>
                <Tag size={12} className="mr-1 inline text-brand" />{tt('Exchange')}{cart.exchange ? ` · ${money(cart.exchange.value, s.currency)}` : ''}
              </button>
              <button
                className="chip text-bad hover:border-bad/50"
                onClick={() => {
                  if (!s.confirmClearCart || cart.lines.length === 0 || confirm(tt('Clear the current cart?'))) {
                    cart.clear();
                    clickSound();
                    buzz('medium');
                    toast(tt('Cart cleared'));
                  }
                }}
              >
                <Trash2 size={12} className="mr-1 inline" />{tt('Clear')}
              </button>
            </>
          )}
        </div>

        {/* Calculated Breakdown (collapsible so cart items stay visible) */}
        <div className="space-y-1 text-xs">
          <button
            type="button"
            onClick={() => setBreakdownOpen((v) => !v)}
            className="flex w-full items-center justify-between text-ink2 hover:text-ink"
          >
            <span className="flex items-center gap-1 font-semibold">
              {tt('Subtotal')} · {money(totals.subTotal, s.currency)}
              {totals.gstAmount > 0 && <span className="text-ink3">· {tt('Tax')} {money(totals.gstAmount, s.currency)}</span>}
            </span>
            <ChevronDown size={13} className={cx('text-ink3 transition-transform', breakdownOpen && 'rotate-180')} />
          </button>
          {breakdownOpen && (
            <div className="space-y-1 pt-1">
              <Row label={tt('Subtotal')} value={money(totals.subTotal, s.currency)} />
              {totals.itemDiscount > 0 && (
                <Row label={tt('Item discount')} value={'−' + money(totals.itemDiscount, s.currency)} tone="ok" />
              )}
              {totals.billDiscount > 0 && (
                <Row label={tt('Bill discount')} value={'−' + money(totals.billDiscount, s.currency)} tone="ok" />
              )}
              {totals.couponValue > 0 && (
                <Row
                  label={cart.coupon ? tf('Coupon {code}', { code: cart.coupon.code }) : tt('Points redeemed')}
                  value={'−' + money(totals.couponValue, s.currency)}
                  tone="ok"
                />
              )}
              {totals.exchange > 0 && (
                <Row
                  label={`${tt('Exchange')}${cart.exchange?.description ? ' · ' + cart.exchange.description : ' ' + tt('(old item)')}`}
                  value={'−' + money(totals.exchange, s.currency)}
                  tone="ok"
                />
              )}
              {totals.serviceCharge > 0 && (
                <Row label={tt('Service charge')} value={money(totals.serviceCharge, s.currency)} />
              )}
              {totals.packagingCharge > 0 && (
                <Row label={tt('Packaging')} value={money(totals.packagingCharge, s.currency)} />
              )}
              {totals.deliveryCharge > 0 && (
                <Row label={tt('Delivery')} value={money(totals.deliveryCharge, s.currency)} />
              )}
            </div>
          )}
          {totals.tip > 0 && <Row label={tt('Tip')} value={money(totals.tip, s.currency)} />}
          <Row
            label={tt(s.taxInclusive ? 'GST (incl.)' : 'GST (extra)')}
            value={money(totals.gstAmount, s.currency)}
          />
          {!!totals.roundOff && <Row label={tt('Round off')} value={money(totals.roundOff, s.currency)} />}
          {cartAdjUsed > 0 && (
            <Row label={tt('Khata balance adjust')} value={'−' + money(cartAdjUsed, s.currency)} tone="ok" />
          )}
          {cart.lines.length > 0 && (
            <Row
              label={tt('Profit (live)')}
              value={`${money(totals.profit, s.currency)} · ${totals.margin}%`}
              tone={totals.profit >= 0 ? 'ok' : 'bad'}
            />
          )}
        </div>

        {/* Total & Charge Button */}
        <div className="pt-2 border-t border-line flex items-end justify-between">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-ink3">{tt('Total Payable')}</span>
            <p className="text-[11px] text-ink2">{tf('{count} items', { count: totals.qty })}</p>
          </div>
          <span className="font-mono text-3xl font-extrabold tracking-tight text-brand drop-shadow-sm">
            {money(custPayable, s.currency)}
          </span>
        </div>

        {/* L2 — turant bill: Cash / UPI ek tap me (modal nahi khulta) */}
        <div className="flex gap-2">
          <button
            disabled={!cart.lines.length}
            onClick={() => quickPay('cash')}
            className="btn-soft flex-1 py-3 text-sm font-extrabold"
          >
            <Banknote size={16} /> {tt('Cash (instant)')}
          </button>
          <button
            disabled={!cart.lines.length}
            onClick={() => quickPay('upi')}
            className="btn-soft flex-1 py-3 text-sm font-extrabold"
          >
            <Smartphone size={16} /> {tt('UPI (instant)')}
          </button>
        </div>

        <button
          disabled={!cart.lines.length}
          onClick={openPay}
          className="btn-primary w-full py-3.5 text-base flex items-center justify-center gap-2 shadow-glow active:scale-[0.98]"
        >
          <span>{tt('Pay & Settle')}</span>
          <span className="font-mono font-extrabold">({money(custPayable, s.currency)})</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex gap-3 h-[calc(100dvh-5rem)]">
      {/* Catalogue column */}
      <div className="min-w-0 flex-1 flex flex-col space-y-2.5">
        <LiveChips />
        {/* Search and control bar */}
        <div className="flex gap-2">
          <div
            className="flex-1"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && q) { e.preventDefault(); setQ(''); }
              else if (e.key === 'Enter' && q.trim() && filtered.length > 0 && scanBuf.current.text.length < 4) {
                e.preventDefault();
                addProduct(filtered[0]);
                setQ('');
              }
            }}
          >
            <SearchBar
              ref={searchRef}
              value={q}
              onChange={setQ}
              placeholder={system.caps.includes('saltSearch')
                ? tf('Search {products}, salt, brand, barcode… (Press /)', { products: terms.products.toLowerCase() })
                : system.id === 'salon'
                  ? tt('Search services, packages, SKU… (Press /)')
                  : tf('Search {products}, barcode, SKU, brand… (Press /)', { products: terms.products.toLowerCase() })}
            />
          </div>
          <button
            onClick={() => { clickSound(); setScanOpen(true); }}
            className="btn-primary px-3.5"
            title={tt('Camera Barcode Scanner (F8)')}
          >
            <ScanLine size={18} />
          </button>
          <VoiceCartButton products={products} onAdd={(p, qty = 1) => {
            if (qty === 1) { addProduct(p); return; }
            const r = cart.add(p, qty);
            if (r === 'out') return toast(tf('{name} — Out of Stock', { name: p.name }), 'err');
            toast(tf('✓ {name} added — {qty} {unit} in cart', { name: p.name, qty, unit: p.unit }));
          }} />
          <button
            onClick={() => { clickSound(); setBillScanOpen(true); }}
            className="btn-ghost px-3"
            title={tt('Scan bill — open a bill from its barcode')}
          >
            <ScanBarcode size={18} />
          </button>
          <button
            onClick={() => { clickSound(); setLayout(layout === 'grid' ? 'list' : 'grid'); }}
            className="btn-ghost px-3"
            title={tt('Toggle View Mode')}
          >
            {layout === 'grid' ? <List size={18} /> : <Grid3x3 size={18} />}
          </button>
        </div>

        {/* Mode catalogue prompt / scope bar */}
        {showCatalogPrompt && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand/40 bg-brand/10 px-3 py-2 text-xs text-ink2">
            <Sparkles size={14} className="shrink-0 text-brand" />
            <span className="min-w-0 flex-1">{tf('Catalogue is still showing items from the previous mode. Load sample items for {shop}?', { shop: system.short })}</span>
            <button className="btn-primary px-2.5 py-1.5 text-xs" onClick={async () => {
              const n = await loadModeCatalog(system.id);
              toast(n ? tf('{count} {shop} items loaded', { count: n, shop: system.short }) : tt('Items already present'));
            }}>{tf('Load {shop} items', { shop: system.short })}</button>
            <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => setCatalogPromptOff(true)}>{tt('Keep mine')}</button>
          </div>
        )}
        {modeItems.length > 0 && (
          <div className="flex items-center gap-2 text-[11px] text-ink3">
            <span>{modeScoped ? tf('{shop} catalogue ({count} items)', { shop: system.short, count: modeItems.length }) : tf('Showing all items ({count})', { count: activeTotal })}</span>
            <button className="chip py-0.5 text-[11px]" onClick={() => toggleModeOnly(!modeOnly)}>
              {modeScoped ? tt('Show all items') : tf('Only {shop} items', { shop: system.short })}
            </button>
          </div>
        )}

        {/* Services / Products segmented view — only in systems that sell both
            (salon, garage, electronics, bakery). Product-only trades never see it. */}
        {hasServices && (
          <div className="flex w-fit gap-1 rounded-2xl border border-line bg-surface2/60 p-1" role="tablist" aria-label={tt('Item kind')}>
            {([
              { id: 'services', label: 'Services' },
              { id: 'products', label: 'Products' },
              { id: 'all', label: 'All' },
            ] as const).map((t) => {
              const src = modeScoped ? modeItems : products.filter((p) => p.active);
              const n = t.id === 'all' ? src.length : src.filter((p) => itemKind(p) === (t.id === 'services' ? 'service' : 'product')).length;
              return (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={kindTab === t.id}
                  onClick={() => { clickSound(); setKindTab(t.id); }}
                  className={cx(
                    'rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition active:scale-95',
                    kindTab === t.id ? 'bg-brand text-black shadow-glow' : 'text-ink2 hover:text-ink',
                  )}
                >
                  {tt(t.label)} <span className="font-mono text-[10px] opacity-70">{n}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Categories Bar */}
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          <button
            onClick={() => { clickSound(); setFavOnly(!favOnly); if (!favOnly) setRecentOnly(false); }}
            className={cx('chip flex items-center gap-1 font-bold', favOnly && 'chip-on')}
          >
            <Star size={12} className={favOnly ? 'fill-brand text-brand' : ''} />
            <span>{tt('Favourites')}</span>
          </button>
          {session.recentProductIds.length > 0 && (
            <button
              onClick={() => { clickSound(); setRecentOnly(!recentOnly); if (!recentOnly) setFavOnly(false); }}
              className={cx('chip flex items-center gap-1 font-bold', recentOnly && 'chip-on')}
            >
              <Sparkles size={12} className={recentOnly ? 'text-brand' : ''} />
              <span>{tt('Recent')}</span>
            </button>
          )}
          {categories.slice(0, 30).map((c) => (
            <button
              key={c}
              onClick={() => { clickSound(); setCat(c); setRecentOnly(false); }}
              className={cx('chip font-bold', cat === c && !recentOnly && 'chip-on')}
            >
              {c === 'All' ? tt('All') : c}
            </button>
          ))}
        </div>

        {/* Smart Upsell Strip */}
        {upsellItems.length > 0 && (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wider text-brand">{tt('Pairs well with')}:</span>
            {upsellItems.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => addProduct(u)}
                className="chip shrink-0 py-1 text-[11px] hover:border-brand"
              >
                + {u.name} · <span className="font-mono text-brand">{money(u.price, s.currency)}</span>
              </button>
            ))}
          </div>
        )}

        {/* Product Items Area */}
        <div className="flex-1 min-h-0">
          {catLoading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="skeleton h-32 rounded-2xl" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <Empty
              title={tf('No {products} found', { products: terms.products.toLowerCase() })}
              sub={tt('Try another search, or import items from Settings → JSON Data.')}
            />
          ) : (
            <VirtualList
              items={filtered}
              columns={layout === 'list' ? 1 : cols}
              rowHeight={layout === 'list' ? 68 : s.showImages ? 176 : 118}
              gap={10}
              height="100%"
              render={(p: any) =>
                layout === 'list' ? (
                  <ProductRow p={p} onPick={addProduct} inCartQty={inCartQtyById.get(p.id) || 0} />
                ) : (
                  <ProductCard p={p} onPick={addProduct} inCartQty={inCartQtyById.get(p.id) || 0} />
                )
              }
            />
          )}
        </div>
      </div>

      {/* Cart — Desktop Column */}
      <aside className="hidden w-[390px] shrink-0 xl:block">
        <div className="h-full overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {CartBody}
        </div>
      </aside>

      {/* Cart — Mobile Floating Bottom Sheet Bar */}
      <button
        onClick={() => { clickSound(); buzz('light'); setCartOpen(true); }}
        className="no-print safe-b fixed inset-x-3 bottom-[64px] z-30 flex items-center justify-between rounded-2xl bg-brand px-4 py-3 text-black shadow-glow-lg active:scale-98 lg:bottom-3 xl:hidden"
      >
        <span className="flex items-center gap-2 text-sm font-extrabold">
          <ShoppingCart size={18} />
          <span>{totals.qty === 1 ? tt('1 item in cart') : tf('{count} items in cart', { count: totals.qty })}</span>
        </span>
        <span className="font-mono text-base font-extrabold">
          {money(totals.total, s.currency)}
        </span>
      </button>

      {/* Cart — Mobile Full Drawer */}
      {cartOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tf('Current {sale}', { sale: terms.sale })}
          className="fixed inset-0 z-[70] xl:hidden"
          onKeyDown={(e) => { if (e.key === 'Escape') setCartOpen(false); }}
          onMouseDown={(e) => e.target === e.currentTarget && setCartOpen(false)}
        >
          <div className="absolute inset-0 bg-black/80 backdrop-blur-md" />
          <div className="absolute inset-x-0 bottom-0 top-12 animate-slideup overflow-hidden rounded-t-3xl border border-line bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3 bg-surface2/80">
              <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                <ShoppingCart size={16} className="text-brand" /> {tf('Current {sale}', { sale: terms.sale })}
              </h3>
              <button
                onClick={() => setCartOpen(false)}
                className="rounded-xl p-1.5 text-ink3 hover:bg-surface hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>
            <div className="h-[calc(100%-49px)]">{CartBody}</div>
          </div>
        </div>
      )}

      {/* All POS Modals */}
      <PaymentModal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        total={totals.total}
        hasCustomer={!!cart.customerId}
        customerCredit={customer ? customer.credit : null}
        customerName={cart.customerName}
        onCustomerSet={(id, name) => cart.setCustomer(id, name)}
        onConfirm={pay}
      />
      <ReceiptModal sale={receipt} onClose={() => setReceipt(null)} />
      <CustomerPicker open={custOpen} onClose={() => setCustOpen(false)} />
      <Scanner open={scanOpen} onClose={() => setScanOpen(false)} onScan={onScan} />
      <Scanner open={billScanOpen} onClose={() => setBillScanOpen(false)} onScan={onBillScan}
        title="Scan bill" subtitle="Scan the barcode printed at the bottom of the bill — or type the invoice number" />
      <SaleDetailModal sale={billSale} onClose={() => setBillSale(null)} />
      <WeightPicker product={weigh} onClose={() => setWeigh(null)} onConfirm={confirmWeight} />
      <VariantPicker product={variantFor} onClose={() => setVariantFor(null)} onPick={confirmVariant} />
      <LineEditor
        lineId={lineEdit}
        onClose={() => setLineEdit(null)}
        kitchenNote={modules.kitchenNote}
        capture={system.capture}
        noteLabel={system.id === 'garage' ? 'Job / vehicle note' : system.id === 'salon' ? 'Service note' : 'Line note'}
        addonsList={(() => { const el = cart.lines.find((l) => l.id === lineEdit); return el ? prodById.get(el.productId)?.addons : undefined; })()}
        isFood={(() => { const el = cart.lines.find((l) => l.id === lineEdit); const p = el ? prodById.get(el.productId) : undefined; return !!p && (!!p.station || !!p.foodType || !!modules.tables); })()}
      />
      <DiscountModal
        open={discOpen}
        onClose={() => setDiscOpen(false)}
        coupons={coupons}
        subtotal={totals.subTotal}
        customer={customer}
      />
      <Modal
        open={noteOpen}
        onClose={() => setNoteOpen(false)}
        title={tt('Bill Note / Instructions')}
        footer={
          <button className="btn-primary w-full" onClick={() => setNoteOpen(false)}>
            {tt('Save Note')}
          </button>
        }
      >
        <Textarea
          value={cart.note}
          onChange={(e) => cart.setNote(e.target.value)}
          placeholder={tt('Delivery address, customer instructions, reference order number…')}
          autoFocus
        />
      </Modal>

      <ExchangeModal open={exchOpen} onClose={() => setExchOpen(false)} />

      <Modal
        open={chargeOpen}
        onClose={() => setChargeOpen(false)}
        title={tt('Extra Charges & Tips')}
        footer={
          <button className="btn-primary w-full" onClick={() => setChargeOpen(false)}>
            {tt('Apply Charges')}
          </button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tt('Service charge %')}>
            <Input
              inputMode="decimal"
              value={cart.serviceChargePct || ''}
              onChange={(e) => cart.setCharges({ serviceChargePct: +e.target.value || 0 })}
              placeholder={String(s.serviceChargePct)}
            />
          </Field>
          <Field label={tt('Packaging charge')}>
            <Input
              inputMode="decimal"
              value={cart.packagingCharge || ''}
              onChange={(e) => cart.setCharges({ packagingCharge: +e.target.value || 0 })}
              placeholder={String(s.packagingCharge)}
            />
          </Field>
          <Field label={tt('Delivery charge')}>
            <Input
              inputMode="decimal"
              value={cart.deliveryCharge || ''}
              onChange={(e) => cart.setCharges({ deliveryCharge: +e.target.value || 0 })}
              placeholder={String(s.deliveryCharge)}
            />
          </Field>
          <Field label={tt('Tip')}>
            <Input
              inputMode="decimal"
              value={cart.tip || ''}
              onChange={(e) => cart.setCharges({ tip: +e.target.value || 0 })}
            />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[5, 10].map((p) => (
            <button key={p} className="chip" onClick={() => cart.setCharges({ serviceChargePct: p })}>
              {tf('{pct}% service', { pct: p })}
            </button>
          ))}
          {[10, 20, 50, 100].map((p) => (
            <button key={p} className="chip" onClick={() => cart.setCharges({ tip: p })}>
              {tf('Tip {amount}', { amount: money(p, s.currency) })}
            </button>
          ))}
          <button
            className="chip border-bad/40 text-bad"
            onClick={() =>
              cart.setCharges({ serviceChargePct: 0, deliveryCharge: 0, packagingCharge: 0, tip: 0 })
            }
          >
            {tt('Clear charges')}
          </button>
        </div>
      </Modal>

      <Modal open={holdOpen} onClose={() => setHoldOpen(false)} title={tf('Held Bills / KOT ({count})', { count: holds.length })}>
        {holds.length === 0 ? (
          <Empty title={tt('Nothing on hold')} sub={tt('Press F9 or tap Hold to park the active cart.')} />
        ) : (
          <div className="space-y-2">
            {(holds as HeldBill[]).map((h) => {
              const expanded = kotOpenId === h.id;
              const late = h.kotNo ? kotIsLate(h, prodById) : false;
              const sameTable = h.tableId ? (holds as HeldBill[]).some((x) => x.id !== h.id && x.tableId === h.tableId) : false;
              return (
                <div key={h.id} className="rounded-2xl border border-line p-3 bg-surface2/50">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">
                        {h.kotNo && <span className="mr-1.5 rounded bg-brand/20 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-brand">{h.kotNo}</span>}
                        {h.label}
                        {h.tableName && <span className="ml-1.5 text-ink3">· {tf('Table {name}', { name: h.tableName })}</span>}
                      </p>
                      <p className="text-[11px] text-ink3 font-mono">
                        {tf('{count} items · {time}', { count: h.lines.length, time: new Date(h.ts).toLocaleTimeString('en-IN') })}
                        {h.orderType ? ` · ${ORDER_TYPE_LABEL[h.orderType] ?? h.orderType}` : ''}
                        {h.waiterName ? ` · ${h.waiterName}` : ''}
                        {h.kotNo ? ` · ${kotAge(h)} min` : ''}
                      </p>
                    </div>
                    {late && <span className="shrink-0 rounded-md bg-bad/20 px-1.5 py-0.5 text-[10px] font-extrabold text-bad">{tt('Late')}</span>}
                    <button className="btn-ghost px-2 py-1.5 text-xs" onClick={() => { setKotOpenId(expanded ? null : h.id); setSplitSel(new Set()); }}>
                      {expanded ? tt('Close') : tt('KOT items')}
                    </button>
                    <button
                      className="btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
                      onClick={async () => {
                        cart.load(h.lines, h.customerId, h.label);
                        if (h.tableId) cart.setTable(h.tableId, h.tableName);
                        if (h.waiterName) cart.setWaiter(h.waiterName);
                        await db.holds.delete(h.id);
                        setHoldOpen(false);
                        successSound();
                        toast(tt('Bill recalled to terminal'));
                      }}
                    >
                      <Play size={13} /> {tt('Recall')}
                    </button>
                    <button
                      className="btn-ghost px-2 py-1.5"
                      onClick={async () => {
                        await db.holds.delete(h.id);
                        clickSound();
                        toast(tt('Held bill deleted'));
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div className="mt-2"><OrderProgress stage={stageFromKot(h)} compact /></div>

                  {expanded && (
                    <div className="mt-3 space-y-1.5 border-t border-line/60 pt-3">
                      {[...h.lines].sort((a, b) => (a.course ?? 'main') < (b.course ?? 'main') ? -1 : 1).map((l) => {
                        const st = h.lineStates?.[l.id] ?? 'pending';
                        return (
                          <div key={l.id} className="rounded-xl bg-surface px-2.5 py-2">
                            <div className="flex items-center gap-2">
                              <input type="checkbox" className="h-4 w-4 accent-current" checked={splitSel.has(l.id)}
                                onChange={(e) => setSplitSel((prev) => { const n = new Set(prev); if (e.target.checked) n.add(l.id); else n.delete(l.id); return n; })} />
                              <div className="min-w-0 flex-1">
                                <p className={`truncate text-xs font-bold ${st === 'void' ? 'text-bad line-through' : 'text-ink'}`}>
                                  {l.name}{l.variant ? ` (${l.variant})` : ''} ×{l.qty}
                                  {l.course ? <span className="ml-1 font-medium text-ink3">· {l.course}</span> : ''}
                                </p>
                                {(l.addons?.length || l.note) && (
                                  <p className="truncate text-[10px] text-ink3">
                                    {(l.addons ?? []).map((a) => `+ ${a.name}`).join(', ')}{l.note ? ` · ${l.note}` : ''}
                                  </p>
                                )}
                                {st === 'void' && h.voidReasons?.[l.id] && <p className="text-[10px] font-bold text-bad">{h.voidReasons[l.id]}</p>}
                              </div>
                              {st !== 'void' && st !== 'served' && (
                                <button className="chip py-0.5 text-[10px]" onClick={() => advanceKotLine(h, l.id)}>
                                  {tt(st === 'pending' ? 'Start cooking' : st === 'cooking' ? 'Mark ready' : 'Mark served')}
                                </button>
                              )}
                              {st === 'served' && <span className="rounded bg-ok/20 px-1.5 py-0.5 text-[10px] font-extrabold text-ok">{tt('Served')}</span>}
                              {st !== 'void' && (
                                <button className="chip py-0.5 text-[10px] text-bad" onClick={() => setVoidLineId(voidLineId === l.id ? null : l.id)}>{tt('Void')}</button>
                              )}
                            </div>
                            {voidLineId === l.id && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {VOID_REASONS.map((r) => (
                                  <button key={r} className="chip py-0.5 text-[10px]" onClick={() => voidKotLine(h, l.id, r)}>{tt(r)}</button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button className="chip text-[11px]" disabled={splitSel.size === 0 || splitSel.size === h.lines.length} onClick={() => splitKot(h)}>
                          {tt('Split selected items to new KOT')}
                        </button>
                        {sameTable && (
                          <button className="chip text-[11px]" onClick={() => mergeKot(h)}>{tt('Merge same-table KOTs')}</button>
                        )}
                        {h.kotNo && (
                          <button className="chip text-[11px]" onClick={() => printHTML(kotHTML(h, s.shopName))}>{tt('Print KOT')}</button>
                        )}
                      </div>
                      {h.orderType === 'delivery' && (
                        <p className="text-[11px] text-ink3">
                          {tt('Delivery')}: {h.deliveryAddress || '—'}{h.riderName ? ` · ${tt('Rider')}: ${h.riderName}` : ''}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}

/** Exchange / buyback against the current bill (old phone, old jewellery,
 * returns-desk credit…): the value is deducted from the payable total
 * and recorded on the sale. */
function ExchangeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const tt = useT();
  const cart = useCart();
  const s = useSettings();
  const [desc, setDesc] = useState('');
  const [val, setVal] = useState('');
  useEffect(() => {
    if (open) { setDesc(cart.exchange?.description ?? ''); setVal(cart.exchange ? String(cart.exchange.value) : ''); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open ]);
  return (
    <Modal open={open} onClose={onClose} title={tt('Exchange / Buyback — old item')}
      footer={<div className="flex gap-2">
        {cart.exchange && <button className="btn-danger flex-1" onClick={() => { cart.setExchange(null); onClose(); }}>{tt('Remove')}</button>}
        <button className="btn-primary flex-1" onClick={() => {
          const v = parseFloat(val) || 0;
          if (!(v > 0)) return toast('Exchange value daaliye', 'err');
          cart.setExchange({ description: desc.trim() || 'Old item', value: v });
          toast(`Exchange laga — ${money(v, s.currency)} kam hoga`);
          onClose();
        }}>{tt('Apply')}</button>
      </div>}>
      <div className="grid gap-3">
        <Field label={tt('Old item (description)')}><Input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={tt('Old phone — Redmi Note 10, IMEI …')} autoFocus /></Field>
        <Field label={tt('Exchange value (₹)')}><Input inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder="3000" /></Field>
        <p className="text-[11px] text-ink3">{tt('This value will be deducted from the bill total and recorded on the bill as an "Exchange" line. The old item will not be added to stock — add it separately in Inventory.')}</p>
      </div>
    </Modal>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'bad' }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-ink3 font-medium">{label}</span>
      <span className={cx('font-mono font-bold', tone === 'ok' ? 'text-ok' : tone === 'bad' ? 'text-bad' : 'text-ink2')}>{value}</span>
    </div>
  );
}

/** Size / colour variant quick-pick for fashion & retail billing. */
function VariantPicker({
  product,
  onClose,
  onPick,
}: {
  product: Product | null;
  onClose: () => void;
  onPick: (p: Product, variantName: string) => void;
}) {
  const tt = useT();
  const s = useSettings();
  if (!product) return null;
  return (
    <Modal open={!!product} onClose={onClose} title={tf('{name} — choose size / variant', { name: product.name })}>
      <div className="grid grid-cols-2 gap-2">
        {(product.variants ?? []).map((v) => {
          const out = product.trackStock && v.stock <= 0;
          return (
            <button
              key={v.name}
              disabled={out}
              onClick={() => onPick(product, v.name)}
              className={cx(
                'rounded-2xl border px-3 py-3 text-left transition active:scale-[.98]',
                out ? 'border-line bg-surface2/30 opacity-50' : 'border-line bg-surface2/50 hover:border-brand/50',
              )}
            >
              <p className="text-sm font-extrabold text-ink">{v.name}</p>
              <p className="text-[11px] text-ink3">
                {money(v.price, s.currency)}{product.trackStock ? ' · ' + tf('stock {count}', { count: v.stock }) : ''}
                {out ? ' · ' + tt('out of stock') : ''}
              </p>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

function LineEditor({
  lineId,
  onClose,
  kitchenNote,
  capture,
  noteLabel,
  addonsList,
  isFood,
}: {
  lineId: string | null;
  onClose: () => void;
  kitchenNote: boolean;
  capture: import('@/lib/systems').CaptureField[];
  noteLabel: string;
  addonsList?: { id: string; name: string; price: number }[];
  isFood?: boolean;
}) {
  const tt = useT();
  const cart = useCart();
  const s = useSettings();
  const line = cart.lines.find((l) => l.id === lineId);
  if (!line) return null;
  const presets = weightPresets(line.unit);
  // Per-line capture fields of the active system (pharmacy batch/expiry,
  // salon stylist/duration, garage labour, retail size/colour…). The RMS
  // 'cooking' field is the kitchen note below, so it is not duplicated here.
  const lineFields = capture.filter((f) => f.scope === 'line' && f.key !== 'cooking');

  return (
    <Modal
      open={!!lineId}
      onClose={onClose}
      title={tf('Edit {name}', { name: line.name })}
      footer={
        <div className="flex gap-2">
          <button
            className="btn-danger flex-1"
            onClick={() => {
              cart.remove(line.id);
              onClose();
            }}
          >
            {tt('Remove Item')}
          </button>
          <button className="btn-primary flex-1" onClick={onClose}>
            {tt('Done')}
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={tt('Quantity')}>
          <Input
            inputMode="decimal"
            value={line.qty}
            onChange={(e) => cart.setQty(line.id, parseFloat(e.target.value) || 0)}
          />
        </Field>
        {presets.length > 0 && (
          <div className="col-span-2 -mt-1 flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button key={p.id} className="chip" onClick={() => cart.setQty(line.id, p.qty)}>{p.label}</button>
            ))}
          </div>
        )}
        <Field label={tt('Unit Price')}>
          <Input
            inputMode="decimal"
            value={line.price}
            onChange={(e) => cart.setPrice(line.id, parseFloat(e.target.value) || 0)}
          />
        </Field>
        <Field label={tt('Line Discount (₹)')}>
          <Input
            inputMode="decimal"
            value={line.discount || ''}
            onChange={(e) => cart.setLineDiscount(line.id, parseFloat(e.target.value) || 0)}
          />
        </Field>
        <Field label={tt('Discount %')}>
          <Input
            inputMode="decimal"
            placeholder="0"
            onChange={(e) =>
              cart.setLineDiscount(
                line.id,
                +((line.price * line.qty * (parseFloat(e.target.value) || 0)) / 100).toFixed(2),
              )
            }
          />
        </Field>
      </div>

      {lineFields.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-line/60 pt-3">
          {lineFields.map((f) => (
            <Field key={f.key} label={f.label}>
              {f.type === 'select' ? (
                <Select value={line.meta?.[f.key] ?? ''} onChange={(e) => cart.setLineMeta(line.id, f.key, e.target.value)}>
                  <option value="">{tt('Select…')}</option>
                  {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                </Select>
              ) : (
                <Input
                  type={f.type === 'date' ? 'date' : 'text'}
                  inputMode={f.type === 'number' ? 'decimal' : undefined}
                  value={line.meta?.[f.key] ?? ''}
                  placeholder={f.hint}
                  onChange={(e) => cart.setLineMeta(line.id, f.key, e.target.value)}
                />
              )}
            </Field>
          ))}
        </div>
      )}

      <Field label={kitchenNote ? tt('Kitchen / Cooking Note') : noteLabel} className="mt-3">
        <Input
          value={line.note ?? ''}
          onChange={(e) => cart.setLineNote(line.id, e.target.value)}
          placeholder={kitchenNote ? tt('Less spicy, no onion, extra cheese…') : tt('Special note for this line…')}
        />
      </Field>

      {isFood && (
        <div className="mt-3 grid gap-3 border-t border-line/60 pt-3">
          <Field label={tt('Course')}>
            <Select value={line.course ?? ''} onChange={(e) => cart.setLineCourse(line.id, (e.target.value || undefined) as any)}>
              <option value="">{tt('Main course')}</option>
              {COURSES.filter((c) => c.id !== 'main').map((c) => <option key={c.id} value={c.id}>{tt(c.label)}</option>)}
            </Select>
          </Field>
          {!!addonsList?.length && (
            <div>
              <p className="label">{tt('Add-ons')}</p>
              <div className="flex flex-wrap gap-1.5">
                {addonsList.map((ad) => {
                  const on = (line.addons ?? []).some((a) => a.name === ad.name);
                  return (
                    <button key={ad.id} className={cx('chip', on && 'chip-on')}
                      onClick={() => cart.setLineAddons(line.id, toggleAddon(line, ad))}>
                      {ad.name} · +{money(ad.price, s.currency)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 rounded-2xl border border-brand/30 bg-brand/10 p-3 text-center">
        <p className="text-[10px] font-extrabold uppercase tracking-wider text-ink3">{tt('Line Total')}</p>
        <p className="font-mono text-2xl font-extrabold text-brand">
          {money(lineUnitPrice(line) * line.qty - (line.discount || 0), s.currency)}
        </p>
      </div>
    </Modal>
  );
}

function DiscountModal({ open, onClose, coupons, subtotal, customer }: any) {
  const tt = useT();
  const cart = useCart();
  const s = useSettings();
  const [code, setCode] = useState('');
  const [compReason, setCompReason] = useState('');
  const maxPoints = customer ? Math.min(customer.points, Math.floor(subtotal / s.pointValue)) : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tt('Discounts & Special Offers')}
      footer={
        <button className="btn-primary w-full" onClick={onClose}>
          {tt('Apply')}
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={tt('Bill Discount')}>
          <Input
            inputMode="decimal"
            value={cart.billDiscount || ''}
            onChange={(e) => {
              let v = parseFloat(e.target.value) || 0;
              // Phase G5 + Freedom First — discount seema sirf tab jab malik ne
              // Role Restrictions ON kiye hon (default OFF = koi rok-tok nahi).
              const staff = useSession.getState().staff;
              if (staff && useSettings.getState().enforceRoles) {
                const cap = permsFor(staff.role).maxDiscountPct;
                const pct = cart.billDiscountType === 'percent' ? v : (subtotal > 0 ? (v / subtotal) * 100 : 0);
                if (pct > cap) { v = cart.billDiscountType === 'percent' ? cap : Math.floor((subtotal * cap) / 100); toast(`Aapke role (${staff.role}) ki discount seema ${cap}% hai`, 'warn'); }
              }
              cart.setBillDiscount(v);
            }}
          />
        </Field>
        <Field label={tt('Discount Type')}>
          <Select
            value={cart.billDiscountType}
            onChange={(e) => cart.setBillDiscount(cart.billDiscount, e.target.value as any)}
          >
            <option value="flat">{tt('Flat ₹')}</option>
            <option value="percent">{tt('Percent %')}</option>
          </Select>
        </Field>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[5, 10, 15, 20, 25, 50].map((p) => (
          <button key={p} className="chip" onClick={() => cart.setBillDiscount(p, 'percent')}>
            {tf('{pct}% off', { pct: p })}
          </button>
        ))}
      </div>

      <p className="label mt-4">{tt('Promo Coupon')}</p>
      <div className="flex gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder={tt('Enter coupon code')}
        />
        <button
          className="btn-soft"
          onClick={() => {
            const c = coupons.find((x: any) => x.code === code.trim() && x.active);
            if (!c) return toast(tt('Invalid coupon code'), 'err');
            if (subtotal < c.minBill) return toast(tf('Minimum bill {amount}', { amount: money(c.minBill, s.currency) }), 'err');
            cart.setCoupon(c);
            toast(tf('Coupon {code} applied ', { code: c.code }));
          }}
        >
          {tt('Apply')}
        </button>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {coupons
          .filter((c: any) => c.active)
          .map((c: any) => (
            <button
              key={c.id}
              className={cx('chip', cart.coupon?.id === c.id && 'chip-on')}
              onClick={() => {
                if (subtotal < c.minBill)
                  return toast(tf('Min bill {amount}', { amount: money(c.minBill, s.currency) }), 'err');
                cart.setCoupon(c);
              }}
            >
              {c.code} · {c.type === 'flat' ? money(c.value, s.currency) : c.value + '%'}
            </button>
          ))}
        {cart.coupon && (
          <button className="chip border-bad/50 text-bad" onClick={() => cart.setCoupon(null)}>
            {tt('Remove coupon')}
          </button>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-line">
        <p className="label">{tt('Complimentary (free bill)')}</p>
        <div className="flex gap-2">
          <Input value={compReason} onChange={(e) => setCompReason(e.target.value)} placeholder={tt('Reason — owner guest, staff meal…')} />
          <button
            className="btn-soft"
            onClick={() => {
              if (!compReason.trim()) return toast(tt('Complimentary reason is required'), 'err');
              cart.setBillDiscount(100, 'percent');
              cart.setNote(`Complimentary: ${compReason.trim()}`);
              toast(tt('Complimentary applied — full bill free'));
            }}
          >
            {tt('Apply')}
          </button>
        </div>
        <p className="mt-1 text-[11px] text-ink3">{tt('Full bill becomes free; the reason is saved on the bill note for reports.')}</p>
      </div>

      {s.loyaltyEnabled && customer && (
        <div className="mt-4 pt-3 border-t border-line">
          <p className="label">{tf('Loyalty Points ({points} available)', { points: customer.points })}</p>
          <div className="flex gap-2">
            <Input
              inputMode="numeric"
              value={cart.pointsRedeemed || ''}
              onChange={(e) => cart.setPoints(Math.min(maxPoints, parseInt(e.target.value) || 0))}
              placeholder="0"
            />
            <button className="btn-soft" onClick={() => cart.setPoints(maxPoints)}>
              {tf('Max ({count})', { count: maxPoints })}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-ink3">
            {tf('1 point = {value} · Min redemption {min} pts', { value: money(s.pointValue, s.currency), min: s.minRedeem })}
          </p>
        </div>
      )}
    </Modal>
  );
}
