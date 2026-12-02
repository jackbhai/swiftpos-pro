/**
 * Trade-aware Product form — har dukaan ko usi ke matlab ke fields pehle.
 *
 * Owner ki asal shikayat (2026-12-01): mithai wala khud mithai banata hai —
 * uske form me brand / barcode / SKU / HSN / supplier / salt ka matlab hi
 * nahi banta, phir bhi saare fields har dukaan ko ek jaise dikhte the.
 *
 * Form ke 3 hisse:
 * 1. CORE — sabke liye, hamesha upar (naam/photo/kind structural hain,
 * unke saath category, rate, cost, stock, unit, GST).
 * 2. TRADE — sirf us trade ke matlab wale fields, khule hue.
 * 3. MORE — "Aur details (chaaho to)" band dibba: baaki saare fields.
 * Data dalna namumkin nahi, par naye user ke saamne dher nahi.
 *
 * SAKHT NIYAM: DB se koi field nahi hata hai — sirf dikhavat badli hai.
 * Jis field me pehle se value saved hai, wo edit par khud dikhegi
 * (dibba auto-khulega / bhare hue fields ki line header me dikhegi).
 */
import type { SystemId } from './systems';
import type { Product } from '@/db/types';
import { t } from './i18n';

export type ProductFormField =
  | 'category' | 'price' | 'cost' | 'stock' | 'unit' | 'gst'
  | 'mrp' | 'lowStock'
  | 'brand' | 'barcode' | 'sku' | 'hsn' | 'vendor' | 'rack' | 'station'
  | 'salt' | 'batch' | 'expiry' | 'daysSupply' | 'schedule' | 'warranty' | 'variants' | 'foodMenu';

/** Saare placeable fields — name/photo/kind form me structural hain. */
export const PRODUCT_FORM_FIELDS: ProductFormField[] = [
  'category', 'price', 'cost', 'stock', 'unit', 'gst',
  'mrp', 'lowStock', 'brand', 'barcode', 'sku', 'hsn', 'vendor', 'rack', 'station',
  'salt', 'batch', 'expiry', 'daysSupply', 'schedule', 'warranty', 'variants', 'foodMenu',
];

/** Core — har system, hamesha upar khula. */
export const PRODUCT_FORM_CORE: ProductFormField[] = [
  'category', 'price', 'cost', 'stock', 'unit', 'gst',
];

/**
 * Trade section — sirf usi trade ke matlab ke fields.
 * - pharmacy: salt/schedule/batch/expiry hi uski duniya hai.
 * - garage: SKU = part number, brand = gaadi make/model (fitment) —
 * shopFormats ka hardware map bhi yahi convention rakhta hai
 * (oem ← sku, vehicle_make ← brand), isliye naye DB fields nahi bane.
 * - salon: trade content service-block hai (duration/commission/
 * consumables/packages) — wo kind-driven hai, isliye list khaali.
 * - sweets/bakery/rms/cafe: brand & supplier core/trade se bahar —
 * khud banane wale ke liye unka matlab hi nahi.
 */
export const PRODUCT_FORM_TRADE: Record<SystemId, ProductFormField[]> = {
  pharmacy: ['salt', 'schedule', 'batch', 'expiry', 'daysSupply', 'mrp', 'vendor'],
  kirana: ['brand', 'barcode', 'sku', 'vendor', 'mrp', 'lowStock'],
  retail: ['brand', 'variants', 'barcode', 'sku', 'vendor', 'mrp', 'lowStock'],
  electronics: ['brand', 'warranty', 'sku', 'vendor', 'hsn'],
  hardware: ['brand', 'barcode', 'sku', 'vendor', 'rack', 'lowStock'],
  garage: ['sku', 'brand', 'vendor', 'warranty', 'hsn'],
  salon: [],
  rms: ['station', 'variants', 'foodMenu'],
  cafe: ['station', 'variants', 'foodMenu'],
  sweets: ['station', 'batch', 'expiry'],
  bakery: ['station', 'batch', 'expiry', 'variants'],
};

export interface ProductFormLayout {
  core: ProductFormField[];
  trade: ProductFormField[];
  /** Band dibbe wale fields — core/trade ke alawa ke saare (schedule sirf pharmacy). */
  more: ProductFormField[];
}

export function productFormLayout(systemId: SystemId): ProductFormLayout {
  const core = [...PRODUCT_FORM_CORE];
  const trade = [...(PRODUCT_FORM_TRADE[systemId] ?? [])];
  const used = new Set<ProductFormField>([...core, ...trade]);
  const more = PRODUCT_FORM_FIELDS.filter((f) => {
    if (used.has(f)) return false;
    // Schedule (dawai ka drug-flag) sirf pharmacy ka field hai — dusre
    // trades me ye kahin render nahi hota. Tags me purani value ho to
    // DB me waisi ki waisi rehti hai, form use chhuta hi nahi.
    if (f === 'schedule' && systemId !== 'pharmacy') return false;
    return true;
  });
  return { core, trade, more };
}

/** Field ke label — garage jaise trades me wahi field, apni bhasha me. */
const BASE_LABELS: Record<ProductFormField, string> = {
  category: 'Category', price: 'Selling price', cost: 'Cost price',
  stock: 'Stock', unit: 'Unit', gst: 'GST %',
  mrp: 'MRP', lowStock: 'Low stock alert at',
  brand: 'Brand', barcode: 'Barcode / EAN', sku: 'SKU', hsn: 'HSN / SAC',
  vendor: 'Supplier', rack: 'Rack / shelf', station: 'Live station',
  salt: 'Salt / composition', batch: 'Batch no.', expiry: 'Expiry date',
  daysSupply: 'Days supply (refill)', schedule: 'Schedule — dawai ka niyam',
  warranty: 'Warranty (months)', variants: 'Variants — size / colour / pack',
  foodMenu: 'Menu details — veg / spice / time / add-ons',
};

export function productFieldLabel(systemId: SystemId, field: ProductFormField, vendorTerm?: string): string {
  if (field === 'vendor' && vendorTerm) return t(vendorTerm);
  if (systemId === 'garage') {
    if (field === 'sku') return t('Part number (OEM)');
    if (field === 'brand') return t('Gaadi make / model (fitment)');
  }
  return t(BASE_LABELS[field]);
}

/* ── Saved-value jaanch — edit par data kabhi chhupa nahi rehta ─────── */

/** blank() ka default — isse alag value ho tabhi user-bhara mana jayega. */
const LOW_STOCK_DEFAULT = 10;

export function fieldHasValue(p: Partial<Product> | null | undefined, field: ProductFormField): boolean {
  if (!p) return false;
  const str = (v?: string) => !!(v && v.trim());
  switch (field) {
    case 'brand': return str(p.brand);
    case 'barcode': return str(p.barcode);
    case 'sku': return str(p.sku);
    case 'hsn': return str(p.hsn);
    case 'vendor': return str(p.vendorId);
    case 'rack': return str(p.rack);
    case 'station': return str(p.station);
    case 'salt': return str(p.salt);
    case 'batch': return str(p.batch);
    case 'expiry': return str(p.expiry);
    case 'daysSupply': return (p.daysSupply ?? 0) > 0;
    case 'schedule': return scheduleTagOf(p.tags) !== '';
    case 'warranty': return (p.warrantyMonths ?? 0) > 0;
    case 'variants': return (p.variants?.length ?? 0) > 0;
    case 'foodMenu': return !!(p.foodType || p.spiceLevel || p.prepMins || p.chefSpecial || p.soldOut || p.addons?.length || p.comboNote);
    case 'mrp': return (p.mrp ?? 0) > 0;
    // lowStock har product par default 10 ke saath rehta hai — sirf
    // default se alag value hi "user ne bhara" mani jayegi.
    case 'lowStock': return p.lowStock != null && p.lowStock !== LOW_STOCK_DEFAULT;
    default: return false;
  }
}

/** Band dibbe ke un fields ki list jinme pehle se value saved hai. */
export function filledMoreFields(p: Partial<Product> | null | undefined, layout: ProductFormLayout): ProductFormField[] {
  return layout.more.filter((f) => fieldHasValue(p, f));
}

/* ── Brand fallback — khud banane wale trades ───────────────────────── */

/** Jin trades me dukaan khud banati hai — wahan brand = dukaan khud. */
export const SELF_MADE_SYSTEMS: SystemId[] = ['sweets', 'bakery', 'cafe', 'rms'];

/**
 * Display/print ke liye brand: product par brand saved hai to wahi;
 * khaali ho aur trade khud-banane-wala ho to dukaan ka naam hi brand hai.
 * DB me kuch zabardasti nahi likhta — sirf dikhavat ka fallback hai.
 */
export function displayBrand(
  p: Pick<Product, 'brand'> | null | undefined,
  systemId: SystemId,
  shopName: string,
): string {
  const own = (p?.brand ?? '').trim();
  if (own) return own;
  return SELF_MADE_SYSTEMS.includes(systemId) ? (shopName ?? '').trim() : '';
}

/* ── Pharmacy schedule — tags me rehta hai (lib/pharmacy.scheduleOf) ── */

const SCHEDULE_RE = /^(?:schedule\s*)?(h1|h|x|otc)$/i;

/** Tags se schedule flag padho — 'H' | 'H1' | 'X' | 'OTC' | '' (koi nahi). */
export function scheduleTagOf(tags?: string[]): string {
  for (const t of tags ?? []) {
    const m = String(t).trim().match(SCHEDULE_RE);
    if (m) return m[1].toUpperCase();
  }
  return '';
}

/** Schedule flag badlo — purana schedule tag hatakar naya; baaki tags salamat. */
export function withScheduleTag(tags: string[] | undefined, sched: string): string[] {
  const kept = (tags ?? []).filter((t) => !SCHEDULE_RE.test(String(t).trim()));
  const v = (sched ?? '').trim().toUpperCase();
  return v ? [...kept, v] : kept;
}
