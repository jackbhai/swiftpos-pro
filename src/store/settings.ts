import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getProfile, type ShopProfile, type ShopTypeId } from '@/lib/shopProfiles';
import { getSystem, type SystemId, type CapKey } from '@/lib/systems';
import { useCart } from './cart';
import { useBillMeta } from './billMeta';
import { t } from '@/lib/i18n';

/** Trade terms (Patient/Guest/Distributor…) UI bhasha me — ek hi jagah se. */
function trTerms<T extends Record<string, string>>(terms: T): T {
  const out = {} as T;
  for (const k of Object.keys(terms) as (keyof T)[]) out[k] = t(terms[k] as string) as T[keyof T];
  return out;
}

/** A business-mode switch invalidates everything that was specific to the
 * old mode: cart charges (service charge, delivery, packaging, tip), the
 * table anchor, the channel, and every captured bill field (KOT/table,
 * prescription, membership…). Lines and customer stay — only mode state goes. */
function resetModeState() {
  useCart.getState().resetModeCharges();
  useBillMeta.getState().clear();
}

export interface UpiAccount {
  id: string;
  label: string; // "HDFC Current", "Owner GPay"
  vpa: string; // name@bank
  payeeName: string;
  merchantCode?: string; // optional MCC for merchant VPAs
  active: boolean;
  isDefault: boolean;
  note?: string;
}

export interface BankAccount {
  id: string; label: string; accountName: string; accountNo: string; ifsc: string; bank: string; active: boolean;
}

/* ── Themes — kul 4 (owner ka hukum, 2026-11-30): har rang index.css ke
   tokens se aata hai, theme sirf token-values badalti hai.
   1) amoled — AMOLED Black (true black dark)
   2) midnight — gehra neela dark
   3) light — Day Light (saaf safed light)
   4) warm — halki garam cream light
   bg/surface/ink yahan sirf theme-picker ke chhote preview dabbo aur
   switch-ripple ke liye hain — asal app hamesha CSS tokens se rangti hai. */
export type ThemeId = 'amoled' | 'midnight' | 'light' | 'warm';
export const THEME_ORDER: ThemeId[] = ['amoled', 'midnight', 'light', 'warm'];
export const THEME_META: Record<ThemeId, { label: string; desc: string; themeColor: string; bg: string; surface: string; ink: string }> = {
  amoled: { label: 'AMOLED Black', desc: 'True black — raat aur battery ke liye', themeColor: '#000000', bg: '#000000', surface: '#141418', ink: '#f5f8ff' },
  midnight: { label: 'Midnight', desc: 'Gehra neela dark — shaant aur gehra', themeColor: '#030711', bg: '#030711', surface: '#0d182c', ink: '#ebf2ff' },
  light: { label: 'Day Light', desc: 'Saaf safed — din ki roshni ke liye', themeColor: '#f0f3f8', bg: '#f0f3f8', surface: '#ffffff', ink: '#0a0e16' },
  warm: { label: 'Warm', desc: 'Halki garam cream — naram roshni', themeColor: '#faf6ee', bg: '#faf6ee', surface: '#fffcf6', ink: '#221a12' },
};
export const isThemeId = (v: unknown): v is ThemeId => typeof v === 'string' && (THEME_ORDER as string[]).includes(v);

export interface Settings {
  /* identity */
  systemId: SystemId;
  showAllScreens: boolean;
  capOverrides: Partial<Record<CapKey, boolean>>;
  /** Per-system managed category lists (Category Manager) — key = SystemId.
   * Khaali/absent = us system ki pre-loaded list (lib/categoryCatalog). */
  categoriesBySystem: Record<string, string[]>;
  shopType: ShopTypeId;
  moduleOverrides: Partial<ShopProfile['modules']>;
  shopName: string; tagline: string; address: string; phone: string; phone2: string; email: string;
  /** Dukaan ke khulne ka samay — guest QR menu ke header me dikhta hai
   * (free text, jaise "11 AM – 11 PM"). */
  openHours: string;
  /* QR menu — Publish Centre ki haalat (isi device par save hoti hai) */
  /** Dukaan ka apna chhota code (slug) — guest link me s= ke roop me
   * jata hai. Khaali = shopName se auto-bana hua istemal hoga. */
  qrSlug: string;
  /** Menu badlte hi khud live ho jaye (default OFF — owner ki marzi). */
  qrAutoPublish: boolean;
  /** Guest page par UPI payment (QR + UPI app button) dikhao —
   * default ON; UPI ID settings se aata hai. OFF karne par published
   * menu me UPI jaankari jati hi nahi, guest ko sirf counter-cash
   * dikhta hai. */
  qrGuestUpi: boolean;
  /** Aakhri publish ka version number / samay / menu ki pehchan (hash).
   * Hash badla = menu publish ke baad badla hai. */
  qrMenuVersion: number; qrMenuPublishedTs: number; qrMenuPublishedHash: string;
  website: string; gstin: string; fssai: string; drugLicense: string; panNo: string; cinNo: string;
  currency: string; currencyPosition: 'before' | 'after'; decimals: 0 | 1 | 2;
  logoEmoji: string; logoDataUrl: string; signatureDataUrl: string;
  dateFormat: 'dd/mm/yyyy' | 'mm/dd/yyyy' | 'yyyy-mm-dd' | 'dd MMM yyyy';
  /** Software (app UI) ki bhasha — bill se BILKUL alag setting hai. */
  language: 'en' | 'hinglish' | 'hi';
  /** Bill (receipt + WhatsApp bill) ki bhasha — software ki bhasha se
   * alag ho sakti hai (jaise software Hindi, bill English). */
  billLanguage: 'en' | 'hinglish' | 'hi';
  /** Bill ke hisse-wise bhasha override: jo hissa set hai wo billLanguage
   * ko override karta hai; khaali (undefined) = billLanguage chalegi.
   * items = bill ka upar wala hissa + item table ke labels ·
   * totals = subtotal/discount/GST/total/payment wala hissa ·
   * khata = khata/balance wali lines · footer = thank-you/terms/neeche
   * wali lines. Dukaan ka naam/address jaise likha hai waisa hi
   * chhapega — wo kabhi translate nahi hota. */
  billLangSections: {
    items?: 'en' | 'hinglish' | 'hi';
    totals?: 'en' | 'hinglish' | 'hi';
    khata?: 'en' | 'hinglish' | 'hi';
    footer?: 'en' | 'hinglish' | 'hi';
  };

  /* tax & billing */
  taxInclusive: boolean; roundOff: boolean; roundMode: 'nearest' | 'up' | 'down';
  defaultGst: number; enableCess: boolean; cessPct: number;
  invoicePrefix: string; invoiceNext: number; invoiceSuffix: string; invoicePadding: number;
  resetInvoiceYearly: boolean; footerNote: string; termsText: string; showHsn: boolean;
  showSavings: boolean; showAmountInWords: boolean;

  /* charges */
  serviceChargePct: number; serviceChargeEnabled: boolean;
  deliveryCharge: number; packagingCharge: number; tipEnabled: boolean;
  chargesTaxable: boolean;

  /* payments */
  upiAccounts: UpiAccount[]; bankAccounts: BankAccount[];
  showUpiQrOnBill: boolean; showUpiQrOnPayment: boolean; upiQrSize: number;
  enabledPayModes: string[]; defaultPayMode: string; allowCredit: boolean;

  /* receipt templates */
  defaultTemplate: string; a4Template: string; kotTemplate: string;
  printCopies: number; printPaper: '58mm' | '80mm' | 'A4';
  printFontScale: number; printMargin: number; printDensity: 'compact' | 'normal' | 'airy';
  autoPrint: boolean; autoPrintKot: boolean; openDrawer: boolean; printLogo: boolean;
  printBarcodeOnBill: boolean; printQrOnBill: boolean; duplicateLabel: string;

  /* inventory & alerts */
  lowStockAlert: boolean; expiryAlertDays: number;
  autoReorder: boolean; reorderMultiplier: number; barcodePrefix: string;
  labelColumns: number; labelShowMrp: boolean; labelShowName: boolean;

  /* loyalty */
  loyaltyEnabled: boolean; pointsPer100: number; pointValue: number; minRedeem: number;
  pointsExpiryDays: number; birthdayBonus: number;

  /* POS behaviour */
  soundEnabled: boolean; hapticEnabled: boolean; scannerBeep: boolean;
  quickCash: number[]; posLayout: 'grid' | 'list'; gridCols: number; showImages: boolean;
  confirmClearCart: boolean; autoFocusSearch: boolean; keepCustomerAfterSale: boolean;
  askTender: boolean; customerRequired: boolean; oneTapAdd: boolean;
  restaurantMode: boolean;
  /** RMS: category ke khulne ke samay (menu hours) — guest menu + preview ke liye. */
  menuCategoryHours: { category: string; from: string; to: string }[];

  /* worker service (Phase D) — null = auto (ON for service systems:
   * salon/garage/electronics/bakery, OFF elsewhere). The owner can force
   * it on or off for ANY system from Settings. */
  workerServiceEnabled: boolean | null;
  workerProductCommission: boolean; // product lines earn commission too (default: services only)
  workerNameOnBill: boolean; // print "Service — by Worker" on receipts

  /* Phase E — per-trade depth */
  creditLimitBlock: boolean; // khata: true = block credit sale over limit, false = warn only (default)
  foodCostThresholdPct: number; // restaurant: dishes above this food-cost % are flagged (default 35)
  deliveryCommissionPct: number; // estimated platform commission on delivery-channel sales (default 20)
  onlineCommissionPct: number; // estimated platform commission on online-channel sales (default 25)
  serviceDueDays: number; // garage: default days after delivery when next service is due (default 90)

  /* Phase I — Freedom First: har pabandi OPT-IN hai, default band.
   * Ye toggles malik khud chahe to on kare; software apne aap kabhi
   * bill nahi rokta — sirf warning deta hai. */
  requireRxForScheduleH: boolean; // pharmacy: ON = H/H1 line par doctor+patient bina bill nahi; OFF = sirf badge (default)
  blockResourceConflict: boolean; // salon: ON = staff/resource double-booking block; OFF = warning (default)
  reviewAskEnabled: boolean; // ON = bill ke baad "Review mango" WhatsApp sujhav
  googleReviewLink: string; // dukaan ka Google review link
  royaltyPct: number; // franchise: branch sales par royalty % (report ke liye)
  varianceThresholdPct: number; // restaurant: isse zyada recipe variance red flag
  selfieAttendance: boolean; // ON = punch par camera selfie attendance ke saath
  geoFenceEnabled: boolean; // ON = punch par dukaan se doori note (flag only)
  geoBlockOutside: boolean; // ON = ghare se bahar punch block (geoFence ke upar malik ki pabandi)
  shopLat: number; shopLng: number; geoRadiusM: number;
  currentBranchId: string; // ye device kis branch par hai — sale par stamp hota hai

  /* security */
  requirePin: boolean; appLockPin: string; autoLockMinutes: number;
  hideCostPrices: boolean; restrictRefunds: boolean; restrictDiscountPct: number;

  /* notifications & messaging */
  waBillTemplate: string; waDueTemplate: string; waMarketingTemplate: string;
  notifyLowStock: boolean; notifyExpiry: boolean; notifyDues: boolean; dailySummary: boolean;

  /* appearance */
  theme: ThemeId; accent: 'cyan' | 'mint' | 'violet' | 'amber' | 'rose' | 'lime' | 'orange' | 'purple';
  density: 'compact' | 'normal' | 'cozy'; fontScale: number; animations: boolean;

  /* system */
  onboarded: boolean; onboardedAt: number;
  /** Introduction/tutorial ka sawaal sirf PEHLI baar (wizard ke baad)
   * puchha jata hai — ye flag true hote hi dobara kabhi nahi aata.
   * Tutorial baad me Help → Tutorial Centre se kabhi bhi khul sakta hai. */
  introAsked: boolean;
  backupReminderDays: number; lastBackup: number; autoBackupOnClose: boolean;

  /* Phase G — integrations (har external service OPTIONAL hai: jab tak
   * user keys jod kar Test Connection pass nahi karta, us integration ke
   * features app me kahin NAHI dikhte — sirf Settings → Integrations hub
   * me connect card dikhta hai). Secrets sirf is device par rehte hain. */
  integrations: Record<string, IntegrationState>;
  guideLang: 'hi' | 'hinglish' | 'en' | null; // tutorial/wizard ki bhasha; null = default English (Settings→Appearance ki explicit choice lagu hoti hai)
  enforceRoles: boolean; // Freedom First: default FALSE — role pabandiyan sirf malik ke ON karne par
  includeSecretsInBackup: boolean; // default false — backup me keys NAHI jati
  autoBackupFreq: 'off' | 'daily' | 'weekly';
  lastAutoBackup: number;
  bigSaleAlertRs: number; // isse badi sale par owner alert (Telegram/ntfy)
}

/** Ek integration ki saved haalat: user ki bhari hui keys, aakhri test ka
 * nateeja, aur us integration ke apne on/off toggles (jaise auto-WhatsApp). */
export interface IntegrationState {
  cfg: Record<string, string>;
  connected: boolean;
  /** Aakhri asal test ka samay (pass ho ya fail — dono par). */
  testedAt: number;
  /** Aakhri test asal me pass hua tha ya nahi. Card ka Error badge isi se banta hai. */
  lastOk?: boolean;
  /** Aakhri test fail hone ki shreni (AUTH/NETWORK/NOTFOUND/CONFIG/SERVER/SETUP). */
  lastCode?: string;
  lastMsg: string;
  toggles: Record<string, boolean>;
}

export const defaultSettings: Settings = {
  systemId: 'kirana', showAllScreens: false, capOverrides: {}, categoriesBySystem: {},
  shopType: 'grocery', moduleOverrides: {},
  shopName: 'SwiftPOS Store', tagline: 'Fast. Offline. Yours.',
  openHours: '', qrSlug: '', qrAutoPublish: false, qrGuestUpi: true,
  qrMenuVersion: 0, qrMenuPublishedTs: 0, qrMenuPublishedHash: '',
  address: 'Connaught Place, New Delhi 110001', phone: '+91 98100 00000', phone2: '',
  email: 'hello@swiftpos.app', website: '', gstin: '07AAACS1234A1Z5', fssai: '', drugLicense: '', panNo: '', cinNo: '',
  currency: '₹', currencyPosition: 'before', decimals: 2,
  logoEmoji: 'icon:zap', logoDataUrl: '', signatureDataUrl: '',
  dateFormat: 'dd MMM yyyy', language: 'en', billLanguage: 'en', billLangSections: {},

  taxInclusive: true, roundOff: true, roundMode: 'nearest',
  defaultGst: 5, enableCess: false, cessPct: 0,
  invoicePrefix: 'INV-', invoiceNext: 1, invoiceSuffix: '', invoicePadding: 5,
  resetInvoiceYearly: false, footerNote: 'Thank you! Visit again 🙏',
  termsText: 'Goods once sold are not returnable without a valid bill.',
  showHsn: true, showSavings: true, showAmountInWords: true,

  serviceChargePct: 0, serviceChargeEnabled: false,
  deliveryCharge: 0, packagingCharge: 0, tipEnabled: false, chargesTaxable: false,

  upiAccounts: [], bankAccounts: [],
  showUpiQrOnBill: true, showUpiQrOnPayment: true, upiQrSize: 220,
  enabledPayModes: ['cash', 'upi', 'card', 'wallet', 'credit', 'split'], defaultPayMode: 'cash', allowCredit: true,

  defaultTemplate: 'thermal-classic', a4Template: 'a4-tax-invoice', kotTemplate: 'kot-kitchen',
  printCopies: 1, printPaper: '80mm', printFontScale: 1, printMargin: 3, printDensity: 'normal',
  autoPrint: false, autoPrintKot: false, openDrawer: false, printLogo: true,
  printBarcodeOnBill: true, printQrOnBill: true, duplicateLabel: 'CUSTOMER COPY',

  lowStockAlert: true, expiryAlertDays: 30,
  // NOTE: purana `negativeStock` (warn-and-add) toggle malik ke seedhe
  // hukum par HATA diya gaya — stock-tracked item out-of-stock ho to
  // ab hamesha "Out of Stock" aayega, add nahi hoga. Purane saved
  // settings me pada ye field ab kahin padha hi nahi jata.
  autoReorder: false, reorderMultiplier: 2, barcodePrefix: '890',
  labelColumns: 3, labelShowMrp: true, labelShowName: true,

  loyaltyEnabled: true, pointsPer100: 1, pointValue: 1, minRedeem: 50,
  pointsExpiryDays: 0, birthdayBonus: 100,

  soundEnabled: true, hapticEnabled: true, scannerBeep: true,
  quickCash: [50, 100, 200, 500, 2000], posLayout: 'grid', gridCols: 3, showImages: true,
  confirmClearCart: true, autoFocusSearch: true, keepCustomerAfterSale: false,
  askTender: true, customerRequired: false, oneTapAdd: true, restaurantMode: false, menuCategoryHours: [],
  workerServiceEnabled: null, workerProductCommission: false, workerNameOnBill: true,
  creditLimitBlock: false, foodCostThresholdPct: 35,
  deliveryCommissionPct: 20, onlineCommissionPct: 25, serviceDueDays: 90,

  requireRxForScheduleH: false, blockResourceConflict: false,
  reviewAskEnabled: false, googleReviewLink: '', royaltyPct: 0,
  varianceThresholdPct: 20,
  selfieAttendance: false, geoFenceEnabled: false, geoBlockOutside: false,
  shopLat: 0, shopLng: 0, geoRadiusM: 200, currentBranchId: '',

  requirePin: false, appLockPin: '', autoLockMinutes: 0,
  hideCostPrices: false, restrictRefunds: false, restrictDiscountPct: 100,

  waBillTemplate: 'Hi {customer}, thanks for shopping at {shop}! Your bill {invoice} of {total} is attached. {footer}',
  waDueTemplate: 'Hi {customer}, a gentle reminder from {shop}: {due} is pending on your account. Kindly settle at your convenience.',
  waMarketingTemplate: 'Hi {customer}! New arrivals just landed at {shop}. Show this message for a special discount',
  notifyLowStock: true, notifyExpiry: true, notifyDues: true, dailySummary: false,

  theme: 'amoled', accent: 'cyan', density: 'normal', fontScale: 1, animations: true,
  onboarded: false, onboardedAt: 0, introAsked: false,
  backupReminderDays: 7, lastBackup: 0, autoBackupOnClose: false,
  integrations: {}, guideLang: null, includeSecretsInBackup: false,
  autoBackupFreq: 'off', lastAutoBackup: 0, bigSaleAlertRs: 5000, enforceRoles: false,
};

interface SettingsStore extends Settings {
  set: (p: Partial<Settings>) => void;
  reset: () => void;
  applyShopType: (id: ShopTypeId, adoptDefaults?: boolean) => void;
  applySystem: (id: SystemId, adoptDefaults?: boolean) => void;
  toggleCap: (cap: CapKey, on: boolean) => void;
  setSystemCategories: (id: SystemId, list: string[]) => void;
  addUpi: (a: Omit<UpiAccount, 'id'>) => void;
  updateUpi: (id: string, p: Partial<UpiAccount>) => void;
  removeUpi: (id: string) => void;
  setDefaultUpi: (id: string) => void;
}

const rid = () => Math.random().toString(36).slice(2, 9);

export const useSettings = create<SettingsStore>()(
  persist(
    (set, get) => ({
      ...defaultSettings,
      set: (p) => set(p as any),
      reset: () => set(defaultSettings),
      applyShopType: (id, adoptDefaults = true) => {
        if (get().shopType !== id) resetModeState();
        const prof = getProfile(id);
        set(adoptDefaults
          ? {
              shopType: id, moduleOverrides: {},
              serviceChargeEnabled: false, serviceChargePct: 0,
              deliveryCharge: 0, packagingCharge: 0, tipEnabled: false,
              defaultGst: prof.defaultGst, quickCash: prof.quickCash,
              posLayout: prof.posLayout, accent: prof.accent, restaurantMode: prof.modules.tables,
              defaultTemplate: prof.modules.tables ? 'thermal-restaurant' : prof.modules.prescription ? 'thermal-pharmacy' : 'thermal-classic',
            } as any
          : ({ shopType: id } as any));
      },
      applySystem: (id, adoptDefaults = true) => {
        if (get().systemId !== id) resetModeState();
        const sys = getSystem(id);
        const prof = getProfile(sys.base);
        if (!adoptDefaults) { set({ systemId: id } as any); return; }
        set({
          systemId: id, capOverrides: {}, shopType: sys.base, moduleOverrides: {},
          // Charge settings reset first — a previous system's defaults
          // (e.g. restaurant service charge) must never survive the switch.
          serviceChargeEnabled: false, serviceChargePct: 0,
          deliveryCharge: 0, packagingCharge: 0, tipEnabled: false,
          accent: sys.accent, quickCash: prof.quickCash,
          defaultTemplate: id === 'sweets' ? 'thermal-mithai'
            : sys.caps.includes('kot') ? 'thermal-restaurant'
            : sys.caps.includes('prescription') ? 'thermal-pharmacy' : 'thermal-classic',
          restaurantMode: sys.caps.includes('tables'),
          ...sys.defaults,
        } as any);
      },
      toggleCap: (cap, on) => set({ capOverrides: { ...get().capOverrides, [cap]: on } } as any),
      setSystemCategories: (id, list) => set({ categoriesBySystem: { ...get().categoriesBySystem, [id]: list } } as any),
      addUpi: (a) => {
        const list = get().upiAccounts;
        set({ upiAccounts: [...list, { ...a, id: rid(), isDefault: a.isDefault || list.length === 0 }] } as any);
      },
      updateUpi: (id, p) => set({ upiAccounts: get().upiAccounts.map((u) => (u.id === id ? { ...u, ...p } : u)) } as any),
      removeUpi: (id) => {
        const left = get().upiAccounts.filter((u) => u.id !== id);
        if (left.length && !left.some((u) => u.isDefault)) left[0].isDefault = true;
        set({ upiAccounts: left } as any);
      },
      setDefaultUpi: (id) => set({ upiAccounts: get().upiAccounts.map((u) => ({ ...u, isDefault: u.id === id })) } as any),
    }),
    { name: 'swiftpos-settings', version: 2 },
  ),
);

export function applyTheme(s: Pick<Settings, 'theme' | 'accent' | 'density' | 'fontScale'> & { animations?: boolean }) {
  const el = document.documentElement;
  const theme: ThemeId = isThemeId(s.theme) ? s.theme : 'amoled';
  el.dataset.theme = theme;
  el.dataset.accent = s.accent;
  el.dataset.density = s.density;
  el.dataset.anim = s.animations === false ? 'off' : 'on';
  el.style.setProperty('--font-scale', String(s.fontScale ?? 1));
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', THEME_META[theme].themeColor);
}

export function useShop() {
  useSettings((s) => s.language); // bhasha badle to terms dobara anuvaad hon
  const shopType = useSettings((s) => s.shopType);
  const overrides = useSettings((s) => s.moduleOverrides);
  const systemId = useSettings((s) => s.systemId);
  const capOverrides = useSettings((s) => s.capOverrides) || {};
  const profile = getProfile(shopType);
  const system = getSystem(systemId);
  const caps = (cap: CapKey) => capOverrides[cap] ?? system.caps.includes(cap);
  const capList = new Set<CapKey>([
    ...system.caps.filter((c) => capOverrides[c] !== false),
    ...(Object.keys(capOverrides) as CapKey[]).filter((c) => capOverrides[c] === true),
  ]);
  const modules = {
    ...profile.modules, ...overrides,
    tables: caps('tables'), batchExpiry: caps('batchExpiry'), prescription: caps('prescription'),
    serialNumbers: caps('serialNumbers'), variants: caps('variants'), kitchenNote: caps('kot') || caps('modifiers'),
    appointments: caps('appointments'), weighScale: caps('weighScale'), warranty: caps('warranty'),
    loyalty: caps('loyalty'),
  };
  return { profile, system, caps, capList, terms: trTerms(profile.terms), modules };
}

export function shopNow() {
  const st = useSettings.getState();
  const profile = getProfile(st.shopType);
  return { profile, terms: trTerms(profile.terms), modules: { ...profile.modules, ...st.moduleOverrides } };
}

export const defaultUpi = () => {
  const list = useSettings.getState().upiAccounts.filter((u) => u.active);
  return list.find((u) => u.isDefault) ?? list[0] ?? null;
};
