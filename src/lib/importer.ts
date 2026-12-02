/* Universal data importer.
   Accepts: SwiftPOS full backup, arrays of products/customers/vendors/sales,
   or "wrapped" objects like { products: [...] } / { data: [...] } / { inventory: [...] }.
   Field names are auto-mapped, so exports from other POS tools usually just work. */

import { db, uid, logActivity } from '@/db/db';
import type { Product, Customer, Vendor } from '@/db/types';
import { useSettings } from '@/store/settings';
import { importBackup } from './backup';
import { parseCSV } from './csv';
import {
  CATALOG_UNWRAP_KEYS, detectCatalogFormat, enrichProductFromFormat, getCatalogFormat,
  normalizeUnit, type ShopCatalogFormat,
} from './shopFormats';

export type ImportKind = 'backup' | 'products' | 'customers' | 'vendors' | 'unknown';

export interface ImportOptions {
  mode: 'merge' | 'replace'; // merge = keep existing, replace = wipe that table first
  defaultMarginPct: number; // used when cost is missing
  defaultGst: number;
  defaultLowStock: number;
  categoryFrom: 'category' | 'unit_type'; // which source field becomes the app category
  onProgress?: (done: number, total: number, label: string) => void;
}

export const defaultImportOptions = (): ImportOptions => ({
  mode: 'merge', defaultMarginPct: 25, defaultGst: useSettings.getState().defaultGst,
  defaultLowStock: 10, categoryFrom: 'category',
});

const pick = (o: any, keys: string[]) => {
  for (const k of keys) {
    const hit = Object.keys(o).find((x) => x.toLowerCase().replace(/[\s_-]/g, '') === k.toLowerCase().replace(/[\s_-]/g, ''));
    if (hit && o[hit] !== '' && o[hit] !== null && o[hit] !== undefined) return o[hit];
  }
  return undefined;
};
const numOf = (v: any, d = 0) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : d;
};

const truthyVal = (v: any) => v === true || /^(true|yes|1)$/i.test(String(v ?? '').trim());

/** Menu / RMS extras: jo fields row me asal me maujood hon, wahi Product ke
 * asal fields me bhare jate hain — foodType (food_type, warna purana veg
 * flag), station, prepMins, spiceLevel, chefSpecial, naam-wale variants
 * (250 ml / 1 Ltr / 1 Scoop…) aur addons. Jinki file me ye keys hi nahi
 * (baaki saare shop formats, aam CSV) un par koi asar nahi padta. */
export function applyMenuFields(p: Product, row: any): Product {
  const ftNorm = String(pick(row, ['food_type', 'foodtype', 'diet_type', 'diet']) ?? '').toLowerCase().replace(/[\s_-]/g, '');
  if (ftNorm === 'veg' || ftNorm === 'vegetarian') p.foodType = 'veg';
  else if (ftNorm === 'egg' || ftNorm === 'eggetarian' || ftNorm === 'ovo') p.foodType = 'egg';
  else if (ftNorm === 'nonveg' || ftNorm === 'nonvegetarian') p.foodType = 'nonveg';
  else {
    const veg = pick(row, ['veg', 'is_veg', 'vegetarian']);
    if (veg !== undefined) p.foodType = truthyVal(veg) || String(veg).toLowerCase() === 'veg' ? 'veg' : 'nonveg';
  }
  const station = pick(row, ['kitchen_station', 'station']);
  if (station) p.station = String(station).trim();
  const prep = numOf(pick(row, ['prep_minutes', 'prep_time', 'prep_mins', 'prepmins']), 0);
  if (prep > 0) p.prepMins = Math.round(prep);
  const spice = pick(row, ['spice_level', 'spicelevel', 'spice']);
  if (spice !== undefined && spice !== '') {
    const s = Math.round(numOf(spice, 0));
    if (s >= 0 && s <= 3) p.spiceLevel = s as 0 | 1 | 2 | 3;
  }
  const chef = pick(row, ['chef_special', 'chefspecial']);
  if (chef !== undefined) p.chefSpecial = truthyVal(chef);
  const rawVariants = pick(row, ['variants', 'sizes', 'size_options']);
  if (Array.isArray(rawVariants)) {
    const list = rawVariants
      .map((v: any) => {
        if (!v || typeof v !== 'object') return null;
        const nm = String(v.name ?? v.label ?? v.size ?? '').trim();
        const pr = numOf(v.price ?? v.rate ?? v.amount, 0);
        return nm && pr > 0 ? { name: nm, price: pr, stock: numOf(v.stock, p.stock) } : null;
      })
      .filter(Boolean) as { name: string; price: number; stock: number }[];
    if (list.length) p.variants = list;
  }
  const rawAddons = pick(row, ['addons', 'add_ons', 'modifiers']);
  if (Array.isArray(rawAddons)) {
    const list = rawAddons
      .map((a: any) => {
        if (typeof a === 'string') { const nm = a.trim(); return nm ? { id: uid('ad_'), name: nm, price: 0 } : null; }
        if (!a || typeof a !== 'object') return null;
        const nm = String(a.name ?? a.label ?? '').trim();
        return nm ? { id: uid('ad_'), name: nm, price: numOf(a.price ?? a.rate, 0) } : null;
      })
      .filter(Boolean) as { id: string; name: string; price: number }[];
    if (list.length) p.addons = list;
  } else if (typeof rawAddons === 'string' && rawAddons.trim()) {
    const list = rawAddons.split(',').map((s) => s.trim()).filter(Boolean)
      .map((nm) => ({ id: uid('ad_'), name: nm, price: 0 }));
    if (list.length) p.addons = list;
  }
  return p;
}

export function detectKind(data: any): ImportKind {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const catalog = detectCatalogFormat(data);
    const fmt = String(data.format || data.catalog_format || '');
    const isCatalog = !!catalog || /catalog|menu/i.test(fmt);
    if (data.app === 'SwiftPOS Pro' && !isCatalog && (data.settings || data.sales || typeof data.version === 'number')) return 'backup';
    if (isCatalog) return 'products';
    if (Array.isArray(data.mithai) || Array.isArray(data.medicines) || Array.isArray(data.menu) ||
        Array.isArray(data.dishes) || Array.isArray(data.articles) || Array.isArray(data.services) ||
        Array.isArray(data.parts) || Array.isArray(data.products) || Array.isArray(data.inventory) ||
        Array.isArray(data.items)) return 'products';
    if (Array.isArray(data.customers)) return 'customers';
    if (Array.isArray(data.vendors) || Array.isArray(data.suppliers)) return 'vendors';
    if (Array.isArray(data.data)) return detectKind(data.data);
    return 'unknown';
  }
  const row = Array.isArray(data) ? data[0] : null;
  if (!row || typeof row !== 'object') return 'unknown';
  const keys = Object.keys(row).map((k) => k.toLowerCase().replace(/[\s_-]/g, ''));
  const has = (...c: string[]) => c.some((x) => keys.includes(x));
  if (has('productname', 'itemname', 'name', 'product', 'medicinename', 'dish', 'dishname', 'mithainame',
      'servicename', 'articlename', 'partname', 'sku', 'barcode', 'hsn') &&
      has('priceperunit', 'priceperkg', 'price', 'mrp', 'sellingprice', 'saleprice', 'purchaseprice', 'rate', 'stockquantity', 'stockkg', 'stock', 'qty', 'openingstock')) return 'products';
  if (has('phone', 'mobile', 'contact') && has('name', 'customername')) return 'customers';
  if (has('vendorname', 'suppliername')) return 'vendors';
  return 'unknown';
}

export function unwrap(data: any): any[] {
  if (Array.isArray(data)) return data;
  const catalog = detectCatalogFormat(data);
  if (catalog && Array.isArray(data?.[catalog.wrapKey])) return data[catalog.wrapKey];
  for (const k of CATALOG_UNWRAP_KEYS) {
    if (Array.isArray(data?.[k])) return data[k];
  }
  return [];
}

/** Map one arbitrary row to a SwiftPOS product. Pass a shop format so field names match that trade. */
export function mapProduct(row: any, o: ImportOptions, i: number, format?: ShopCatalogFormat): Product {
  const now = Date.now();
  const name = String(pick(row, [
    ...(format ? format.fields.filter((f) => f.required && /name|title|dish|medicine|service|article|part|mithai/i.test(f.key)).flatMap((f) => f.aliases) : []),
    'product_name', 'productname', 'item_name', 'mithai_name', 'name', 'title',
    'medicine_name', 'dish_name', 'dish', 'service_name', 'article_name', 'part_name', 'description',
  ]) ?? `Item ${i + 1}`).trim();
  const price = numOf(pick(row, [
    'price_per_kg', 'price_per_unit', 'price_regular', 'full_price', 'selling_price', 'sale_price',
    'price', 'rate', 'mrp', 'amount', 'price_per_pc',
  ]), 0);
  const mrpRaw = numOf(pick(row, ['mrp', 'max_retail_price', 'list_price']), 0);
  const costRaw = numOf(pick(row, ['cost', 'cost_price', 'purchase_price', 'buy_price', 'wholesale_price']), 0);
  const cost = costRaw > 0 ? costRaw : +(price / (1 + o.defaultMarginPct / 100)).toFixed(2);
  const catField = o.categoryFrom === 'unit_type'
    ? pick(row, ['unit_type', 'sub_category', 'subcategory', 'type', 'category'])
    : pick(row, ['category', 'category_name', 'course', 'section', 'variety', 'dept', 'department', 'group', 'type', 'unit_type']);
  const unitRaw = String(pick(row, ['unit', 'uom', 'measure', 'pack_type']) ?? (format?.id === 'sweets' || format?.id === 'bakery' ? 'kg' : 'pc'));
  const unit = normalizeUnit(unitRaw, 'pc');

  const p: Product = {
    id: uid('p_'),
    name,
    sku: String(pick(row, ['sku', 'code', 'item_code', 'product_code', 'part_no', 'oem']) ?? 'SKU' + String(i + 1).padStart(5, '0')),
    barcode: String(pick(row, ['barcode', 'ean', 'upc', 'gtin', 'product_id', 'isbn']) ?? '') || undefined,
    category: String(catField ?? (format?.id === 'sweets' ? 'Milk Sweets' : 'General')).trim() || 'General',
    unit,
    cost,
    price: price || +(cost * (1 + o.defaultMarginPct / 100)).toFixed(2),
    mrp: mrpRaw > price ? mrpRaw : (price ? Math.round(price * 1.1) : Math.round(cost * 1.1)),
    stock: numOf(pick(row, ['stock_kg', 'stock_quantity', 'stock', 'qty', 'quantity', 'available', 'on_hand', 'opening_stock', 'opening_qty', 'opening_balance_qty']), 0),
    lowStock: numOf(pick(row, ['low_stock', 'reorder_level', 'min_stock']), o.defaultLowStock),
    gst: numOf(pick(row, ['gst', 'tax', 'tax_rate', 'gst_rate', 'vat', 'gst%', 'gst_percent', 'gst_percentage']), o.defaultGst),
    hsn: pick(row, ['hsn', 'hsn_code', 'sac']) ? String(pick(row, ['hsn', 'hsn_code', 'sac'])) : undefined,
    brand: pick(row, ['brand_name', 'brand', 'manufacturer', 'company', 'mfr', 'publisher', 'vehicle_make']) ? String(pick(row, ['brand_name', 'brand', 'manufacturer', 'company', 'mfr', 'publisher', 'vehicle_make'])).trim() : undefined,
    salt: pick(row, ['salt', 'composition', 'generic_name', 'generic']) ? String(pick(row, ['salt', 'composition', 'generic_name', 'generic'])).trim() : undefined,
    batch: pick(row, ['batch', 'batch_no', 'lot']) ? String(pick(row, ['batch', 'batch_no', 'lot'])) : undefined,
    expiry: pick(row, ['expiry', 'expiry_date', 'exp', 'best_before']) ? String(pick(row, ['expiry', 'expiry_date', 'exp', 'best_before'])).slice(0, 10) : undefined,
    rack: pick(row, ['rack', 'shelf', 'location', 'bin']) ? String(pick(row, ['rack', 'shelf', 'location', 'bin'])) : undefined,
    favorite: false,
    active: true,
    trackStock: true,
    image: pick(row, ['image', 'image_url', 'img_url', 'img', 'photo', 'picture', 'thumbnail', 'emoji', 'icon']) ? String(pick(row, ['image', 'image_url', 'img_url', 'img', 'photo', 'picture', 'thumbnail', 'emoji', 'icon'])) : undefined,
    tags: [String(pick(row, ['unit_type', 'sub_category']) ?? '').trim()].filter(Boolean),
    createdAt: now,
    updatedAt: now,
  };
  applyMenuFields(p, row);
  return enrichProductFromFormat(p, row, format);
}

export function mapCustomer(row: any, i: number): Customer {
  const now = Date.now();
  return {
    id: uid('c_'),
    name: String(pick(row, ['name', 'customer_name', 'full_name']) ?? `Customer ${i + 1}`),
    phone: String(pick(row, ['phone', 'mobile', 'contact', 'phone_number']) ?? ''),
    email: pick(row, ['email', 'mail']) ? String(pick(row, ['email', 'mail'])) : undefined,
    address: pick(row, ['address', 'addr', 'city']) ? String(pick(row, ['address', 'addr', 'city'])) : undefined,
    gstin: pick(row, ['gstin', 'gst_no', 'tax_id']) ? String(pick(row, ['gstin', 'gst_no', 'tax_id'])) : undefined,
    points: numOf(pick(row, ['points', 'loyalty_points']), 0),
    credit: numOf(pick(row, ['credit', 'due', 'balance', 'outstanding', 'opening_balance', 'opening_due']), 0),
    totalSpend: numOf(pick(row, ['total_spend', 'lifetime_value', 'spend']), 0),
    visits: numOf(pick(row, ['visits', 'orders', 'order_count']), 0),
    createdAt: now,
  };
}

export function mapVendor(row: any, i: number): Vendor {
  return {
    id: uid('v_'),
    name: String(pick(row, ['vendor_name', 'supplier_name', 'name', 'company']) ?? `Vendor ${i + 1}`),
    phone: pick(row, ['phone', 'mobile', 'contact']) ? String(pick(row, ['phone', 'mobile', 'contact'])) : undefined,
    email: pick(row, ['email']) ? String(pick(row, ['email'])) : undefined,
    gstin: pick(row, ['gstin', 'gst_no']) ? String(pick(row, ['gstin', 'gst_no'])) : undefined,
    address: pick(row, ['address', 'city']) ? String(pick(row, ['address', 'city'])) : undefined,
    payable: numOf(pick(row, ['payable', 'due', 'balance']), 0),
    createdAt: Date.now(),
  };
}

export interface ImportResult { kind: ImportKind; inserted: number; skipped: number; message: string }

export interface ImportIssue { row: number; message: string }
export interface ImportPreview {
  kind: ImportKind; total: number; valid: number;
  errors: ImportIssue[]; warnings: ImportIssue[];
  sample: string[]; // first few mapped names, for the preview panel
}

/** Dry-run an import payload (Vyapar / Busy / Tally CSV exports included):
 * maps every row exactly like importData would, and reports row-level
 * errors (rows that would import broken) + warnings BEFORE anything is
 * written. The UI shows this and only imports on confirm. */
export function previewImport(data: any, opts: ImportOptions = defaultImportOptions()): ImportPreview {
  const kind = detectKind(data);
  if (kind === 'backup' || kind === 'unknown') {
    return { kind, total: 0, valid: 0, errors: [], warnings: [], sample: [] };
  }
  const rows = unwrap(data);
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const sample: string[] = [];
  let valid = 0;
  const seenPhones = new Set<string>();
  rows.forEach((row: any, i: number) => {
    const n = i + 1; // 1-based, matches the spreadsheet row the user sees (+ header)
    if (!row || typeof row !== 'object') { errors.push({ row: n, message: 'Row khaali / galat format hai' }); return; }
    if (kind === 'products') {
      const p = mapProduct(row, opts, i);
      const rawName = pick(row, ['product_name', 'item_name', 'name', 'title', 'medicine_name', 'dish_name', 'service_name']);
      if (!rawName || !String(rawName).trim()) errors.push({ row: n, message: 'Item ka naam missing hai' });
      else if (p.price <= 0 && p.cost <= 0) errors.push({ row: n, message: `"${p.name}" — sale/purchase price dono 0 hain` });
      else {
        valid++;
        if (sample.length < 5) sample.push(p.name);
        if (p.gst > 28) warnings.push({ row: n, message: `"${p.name}" — GST ${p.gst}% ajeeb hai (0/5/12/18/28 hota hai)` });
        if (p.stock < 0) warnings.push({ row: n, message: `"${p.name}" — opening stock negative hai` });
        if (p.price > 0 && p.cost > p.price) warnings.push({ row: n, message: `"${p.name}" — purchase price sale price se zyada hai` });
      }
    } else if (kind === 'customers') {
      const c = mapCustomer(row, i);
      const rawName = pick(row, ['name', 'customer_name', 'full_name']);
      if (!rawName || !String(rawName).trim()) errors.push({ row: n, message: 'Customer ka naam missing hai' });
      else {
        valid++;
        if (sample.length < 5) sample.push(c.name);
        const digits = String(c.phone || '').replace(/\D/g, '');
        if (c.phone && digits.length !== 10) warnings.push({ row: n, message: `"${c.name}" — mobile ${digits.length} digits ka hai (10 hona chahiye)` });
        if (digits.length === 10) {
          if (seenPhones.has(digits)) warnings.push({ row: n, message: `"${c.name}" — ye mobile file me do baar hai` });
          seenPhones.add(digits);
        }
      }
    } else {
      const v = mapVendor(row, i);
      const rawName = pick(row, ['vendor_name', 'supplier_name', 'name', 'company']);
      if (!rawName || !String(rawName).trim()) errors.push({ row: n, message: 'Vendor ka naam missing hai' });
      else { valid++; if (sample.length < 5) sample.push(v.name); }
    }
  });
  return { kind, total: rows.length, valid, errors, warnings, sample };
}

/** Parse text (JSON or CSV) then import. */
export async function importText(text: string, opts: ImportOptions): Promise<ImportResult> {
  const trimmed = text.trim();
  let data: any;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) data = JSON.parse(trimmed);
  else data = parseCSV(trimmed);
  return importData(data, opts);
}

export async function importData(data: any, opts: ImportOptions): Promise<ImportResult> {
  const kind = detectKind(data);
  if (kind === 'backup') {
    await importBackup(JSON.stringify(data), opts.mode === 'merge');
    await logActivity('import', 'Restored full SwiftPOS backup');
    return { kind, inserted: -1, skipped: 0, message: 'Full backup restored (all modules).' };
  }
  const format = detectCatalogFormat(data) || getCatalogFormat(useSettings.getState().systemId, useSettings.getState().shopType);
  const rows = unwrap(data);
  if (!rows.length) return { kind: 'unknown', inserted: 0, skipped: 0, message: 'No rows found in file.' };

  if (kind === 'customers') {
    if (opts.mode === 'replace') await db.customers.clear();
    const mapped = rows.map(mapCustomer);
    await chunked(mapped, (c) => db.customers.bulkPut(c as any), opts, 'customers');
    await logActivity('import', `Imported ${mapped.length} customers`);
    return { kind, inserted: mapped.length, skipped: 0, message: `${mapped.length} customers imported.` };
  }
  if (kind === 'vendors') {
    if (opts.mode === 'replace') await db.vendors.clear();
    const mapped = rows.map(mapVendor);
    await chunked(mapped, (c) => db.vendors.bulkPut(c as any), opts, 'vendors');
    return { kind, inserted: mapped.length, skipped: 0, message: `${mapped.length} vendors imported.` };
  }

  // products (default)
  if (opts.mode === 'replace') await db.products.clear();
  const existing = opts.mode === 'merge' ? await db.products.toArray() : [];
  const seenBarcode = new Map(existing.filter((p) => p.barcode).map((p) => [p.barcode!, p.id]));
  const seenName = new Map(existing.map((p) => [p.name.toLowerCase(), p.id]));

  const mapped: Product[] = [];
  let skipped = 0;
  rows.forEach((r: any, i: number) => {
    const p = mapProduct(r, opts, i, format);
    if (!p.name) { skipped++; return; }
    const dupId = (p.barcode && seenBarcode.get(p.barcode)) || seenName.get(p.name.toLowerCase());
    if (dupId) { p.id = dupId; } // upsert over the duplicate
    else { if (p.barcode) seenBarcode.set(p.barcode, p.id); seenName.set(p.name.toLowerCase(), p.id); }
    mapped.push(p);
  });

  await chunked(mapped, (c) => db.products.bulkPut(c), opts, 'products');
  await logActivity('import', `Imported ${mapped.length} products`);
  return { kind: 'products', inserted: mapped.length, skipped, message: `${mapped.length} products imported${skipped ? `, ${skipped} skipped` : ''}.` };
}

async function chunked<T>(items: T[], fn: (chunk: T[]) => Promise<any>, opts: ImportOptions, label: string) {
  const SIZE = 800;
  for (let i = 0; i < items.length; i += SIZE) {
    await fn(items.slice(i, i + SIZE));
    opts.onProgress?.(Math.min(i + SIZE, items.length), items.length, label);
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** Fetch + import a remote/bundled JSON file (e.g. the demo catalogue). */
export async function importFromURL(url: string, opts: ImportOptions): Promise<ImportResult> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed (${res.status})`);
  return importData(await res.json(), opts);
}

export const SAMPLE_FORMATS: { id: string; title: string; note: string; sample: any }[] = [
  {
    id: 'customers', title: 'Customers / Patients', note: 'Phone is used to de-duplicate and to send WhatsApp bills.',
    sample: [{ name: 'Aarav Sharma', phone: '9810000001', email: 'aarav@mail.com', address: 'Delhi', points: 120, credit: 0, gstin: '' }],
  },
  {
    id: 'vendors', title: 'Vendors / Distributors', note: 'Used by purchase orders and payables.',
    sample: [{ vendor_name: 'Metro Wholesale', phone: '9810000010', gstin: '07AAACS1234A1Z5', address: 'Azadpur, Delhi', payable: 0 }],
  },
  {
    id: 'backup', title: 'Full SwiftPOS backup', note: 'Exported from Settings → Backup. Restores products, sales, customers, settings — everything.',
    sample: { app: 'SwiftPOS Pro', version: 7, ts: 1750000000000, settings: { shopName: 'My Store' }, products: [], sales: [], customers: [] },
  },
];
