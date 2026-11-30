import { db, uid } from '@/db/db';
import type { Product } from '@/db/types';
import type { SystemId } from './systems';

/**
 * Per-mode sample catalogues. The demo seed is a kirana catalogue; when the
 * shop switches to another business system the POS would otherwise keep
 * showing atta/rice. Each mode gets a small realistic starter catalogue,
 * tagged `sys:<systemId>` so the POS can filter to the active mode.
 */
export const modeTag = (id: SystemId) => `sys:${id}`;

/** POS "sirf is mode ke items" wali pasand ki localStorage chaabi (per-system). */
export const posModeOnlyKey = (id: SystemId) => `swiftpos-pos-modeonly:${id}`;

/**
 * Trade ke apne (mode-tagged) items pehle, baaki saare uske baad —
 * order ke andar purani tartib barkarar (stable sort). Owner ka niyam:
 * billing par default SAB active items dikhte hain, trade wale bas
 * upar rehte hain — chhupata kuch nahi.
 */
export function sortModeFirst<T extends { tags?: string[] }>(list: T[], systemId: SystemId): T[] {
  const tag = modeTag(systemId);
  const rank = (p: T) => (p.tags?.includes(tag) ? 0 : 1);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

interface SeedItem {
  name: string; hindi?: string; category: string; price: number; cost: number;
  unit?: string; gst?: number; stock?: number;
  /** Dual catalogue: services (no stock, duration + staff commission) vs products. */
  kind?: 'product' | 'service'; durationMin?: number; commissionPct?: number;
}

const CATALOGS: Partial<Record<SystemId, SeedItem[]>> = {
  rms: [
    { name: 'Butter Chicken', category: 'Main Course', price: 320, cost: 150 },
    { name: 'Paneer Tikka', category: 'Starters', price: 240, cost: 110 },
    { name: 'Dal Makhani', category: 'Main Course', price: 220, cost: 90 },
    { name: 'Garlic Naan', category: 'Breads', price: 60, cost: 22 },
    { name: 'Biryani (Chicken)', category: 'Main Course', price: 280, cost: 130 },
    { name: 'Masala Dosa', category: 'South Indian', price: 140, cost: 55 },
    { name: 'Cold Drink 250ml', category: 'Beverages', price: 40, cost: 24 },
    { name: 'Gulab Jamun (2 pc)', category: 'Desserts', price: 90, cost: 35 },
  ],
  pharmacy: [
    { name: 'Paracetamol 650mg (15 tabs)', category: 'Tablets', price: 34, cost: 22, gst: 12, stock: 120 },
    { name: 'Cetirizine 10mg (10 tabs)', category: 'Tablets', price: 28, cost: 16, gst: 12, stock: 90 },
    { name: 'ORS Powder 21.8g', category: 'Electrolytes', price: 22, cost: 13, gst: 12, stock: 200 },
    { name: 'Vitamin D3 60K (4 caps)', category: 'Supplements', price: 118, cost: 74, gst: 18, stock: 60 },
    { name: 'Cough Syrup 100ml', category: 'Syrups', price: 96, cost: 61, gst: 12, stock: 45 },
    { name: 'Digital Thermometer', category: 'Devices', price: 199, cost: 120, gst: 12, stock: 25 },
    { name: 'Bandage Roll 5cm', category: 'First Aid', price: 45, cost: 26, gst: 12, stock: 80 },
    { name: 'Hand Sanitizer 200ml', category: 'Hygiene', price: 99, cost: 58, gst: 18, stock: 70 },
  ],
  salon: [
    // Services — no stock, duration + stylist commission.
    { name: 'Haircut (Men)', category: 'Hair', price: 199, cost: 40, unit: 'service', kind: 'service', durationMin: 30, commissionPct: 40 },
    { name: 'Haircut + Beard', category: 'Hair', price: 349, cost: 70, unit: 'service', kind: 'service', durationMin: 45, commissionPct: 40 },
    { name: 'Facial — Clean Up', category: 'Skin', price: 799, cost: 260, unit: 'service', kind: 'service', durationMin: 60, commissionPct: 35 },
    { name: 'Hair Spa', category: 'Hair', price: 999, cost: 380, unit: 'service', kind: 'service', durationMin: 60, commissionPct: 35 },
    { name: 'Manicure', category: 'Nails', price: 499, cost: 150, unit: 'service', kind: 'service', durationMin: 45, commissionPct: 40 },
    { name: 'Pedicure', category: 'Nails', price: 599, cost: 180, unit: 'service', kind: 'service', durationMin: 45, commissionPct: 40 },
    { name: 'Full Body Massage 60m', category: 'Spa', price: 1499, cost: 420, unit: 'service', kind: 'service', durationMin: 60, commissionPct: 40 },
    { name: 'Bridal Package', category: 'Packages', price: 9999, cost: 3200, unit: 'service', kind: 'service', durationMin: 240, commissionPct: 30 },
    // Retail products — stock-tracked, sold over the same counter.
    { name: 'Hair Shampoo 250ml', category: 'Retail Products', price: 349, cost: 210, gst: 18, stock: 24 },
    { name: 'Hair Oil 100ml', category: 'Retail Products', price: 199, cost: 110, gst: 18, stock: 30 },
    { name: 'Hair Serum 50ml', category: 'Retail Products', price: 499, cost: 290, gst: 18, stock: 18 },
    { name: 'Face Wash 150ml', category: 'Retail Products', price: 249, cost: 140, gst: 18, stock: 26 },
    { name: 'Beard Oil 30ml', category: 'Retail Products', price: 299, cost: 170, gst: 18, stock: 20 },
    { name: 'Hair Colour (Box)', category: 'Retail Products', price: 449, cost: 260, gst: 18, stock: 15 },
  ],
  cafe: [
    { name: 'Masala Chai', category: 'Tea & Coffee', price: 40, cost: 14 },
    { name: 'Cold Coffee', category: 'Tea & Coffee', price: 120, cost: 48 },
    { name: 'Cappuccino', category: 'Tea & Coffee', price: 110, cost: 42 },
    { name: 'Veg Sandwich', category: 'Snacks', price: 90, cost: 38 },
    { name: 'Aloo Paratha (2 pc)', category: 'Snacks', price: 110, cost: 45 },
    { name: 'Maggi Masala', category: 'Snacks', price: 80, cost: 34 },
    { name: 'Brownie', category: 'Bakery', price: 70, cost: 30 },
    { name: 'Fresh Lime Soda', category: 'Beverages', price: 60, cost: 20 },
  ],
  bakery: [
    { name: 'Chocolate Truffle Cake 500g', category: 'Cakes', price: 549, cost: 260 },
    { name: 'Black Forest Cake 500g', category: 'Cakes', price: 499, cost: 230 },
    { name: 'Butter Croissant', category: 'Breads', price: 60, cost: 26 },
    { name: 'Choco Chip Cookies 200g', category: 'Cookies', price: 120, cost: 55 },
    { name: 'Veg Patties', category: 'Snacks', price: 30, cost: 13 },
    { name: 'Cream Roll', category: 'Pastries', price: 40, cost: 17 },
    { name: 'Fruit Pastry', category: 'Pastries', price: 55, cost: 24 },
    { name: 'Garlic Bread Loaf', category: 'Breads', price: 90, cost: 40 },
    // Made-to-order work is a service: booked, weighed, never stocked.
    { name: 'Custom Cake Order (per kg)', category: 'Cake Orders', price: 899, cost: 380, unit: 'kg', kind: 'service' },
    { name: 'Photo Print on Cake', category: 'Cake Orders', price: 199, cost: 60, unit: 'service', kind: 'service', durationMin: 20 },
    { name: 'Same-Day Express Cake', category: 'Cake Orders', price: 1199, cost: 520, unit: 'service', kind: 'service', durationMin: 180 },
  ],
  sweets: [
    { name: 'Kaju Katli 500g', category: 'Mithai', price: 560, cost: 340, unit: 'box' },
    { name: 'Motichoor Laddu 500g', category: 'Mithai', price: 280, cost: 150, unit: 'box' },
    { name: 'Rasmalai (4 pc)', category: 'Mithai', price: 160, cost: 85 },
    { name: 'Jalebi 250g', category: 'Mithai', price: 110, cost: 52 },
    { name: 'Samosa', category: 'Namkeen', price: 20, cost: 9 },
    { name: 'Mixture Namkeen 400g', category: 'Namkeen', price: 130, cost: 72 },
    { name: 'Gulab Jamun 500g', category: 'Mithai', price: 240, cost: 120, unit: 'box' },
    { name: 'Dry Fruit Gift Box', category: 'Gift Boxes', price: 899, cost: 560, unit: 'box' },
  ],
  electronics: [
    { name: 'USB-C Cable 1m', category: 'Accessories', price: 299, cost: 140, gst: 18, stock: 60 },
    { name: '20W Fast Charger', category: 'Accessories', price: 799, cost: 420, gst: 18, stock: 40 },
    { name: 'Wireless Earbuds', category: 'Audio', price: 1499, cost: 820, gst: 18, stock: 25 },
    { name: 'Bluetooth Speaker', category: 'Audio', price: 1999, cost: 1150, gst: 18, stock: 15 },
    { name: 'Tempered Glass', category: 'Accessories', price: 199, cost: 60, gst: 18, stock: 100 },
    { name: 'Phone Back Cover', category: 'Accessories', price: 349, cost: 130, gst: 18, stock: 80 },
    { name: 'Power Bank 10000mAh', category: 'Accessories', price: 1299, cost: 760, gst: 18, stock: 20 },
    // Repair counter — labour as services, billed with the parts.
    { name: 'Screen Guard Fitting', category: 'Services', price: 99, cost: 10, unit: 'service', kind: 'service', durationMin: 10 },
    { name: 'Screen Replacement (Labour)', category: 'Services', price: 499, cost: 60, gst: 18, unit: 'service', kind: 'service', durationMin: 45 },
    { name: 'Battery Replacement (Labour)', category: 'Services', price: 199, cost: 30, gst: 18, unit: 'service', kind: 'service', durationMin: 20 },
    { name: 'Software / Flashing', category: 'Services', price: 299, cost: 20, gst: 18, unit: 'service', kind: 'service', durationMin: 30 },
    { name: 'Data Transfer', category: 'Services', price: 249, cost: 10, gst: 18, unit: 'service', kind: 'service', durationMin: 30 },
    { name: 'Chip-Level Repair (Estimate)', category: 'Services', price: 999, cost: 300, gst: 18, unit: 'service', kind: 'service', durationMin: 120 },
  ],
  retail: [
    { name: 'Cotton T-Shirt', category: 'Men', price: 599, cost: 280, gst: 12, stock: 40 },
    { name: 'Slim Fit Jeans', category: 'Men', price: 1299, cost: 640, gst: 12, stock: 25 },
    { name: 'Kurti (Printed)', category: 'Women', price: 899, cost: 420, gst: 12, stock: 30 },
    { name: 'Running Shoes', category: 'Footwear', price: 1799, cost: 950, gst: 12, stock: 18 },
    { name: 'Formal Shirt', category: 'Men', price: 999, cost: 480, gst: 12, stock: 22 },
    { name: 'Dupatta', category: 'Women', price: 349, cost: 150, gst: 5, stock: 35 },
    { name: 'Kids Frock', category: 'Kids', price: 699, cost: 320, gst: 12, stock: 20 },
    { name: 'Belt (Leather)', category: 'Accessories', price: 449, cost: 190, gst: 18, stock: 28 },
  ],
  hardware: [
    { name: 'Cement Bag 50kg', category: 'Cement', price: 385, cost: 348, unit: 'bag', stock: 120 },
    { name: 'TMT Bar 12mm (per kg)', category: 'Steel', price: 68, cost: 61, unit: 'kg', stock: 900 },
    { name: 'Asian Paints 1L', category: 'Paints', price: 420, cost: 330, gst: 18, stock: 30 },
    { name: 'PVC Pipe 1in 3m', category: 'Plumbing', price: 210, cost: 150, stock: 45 },
    { name: 'Hammer 500g', category: 'Tools', price: 260, cost: 165, gst: 18, stock: 22 },
    { name: 'Door Lock Set', category: 'Fittings', price: 850, cost: 540, gst: 18, stock: 14 },
    { name: 'Wire 1.5mm 90m Coil', category: 'Electrical', price: 1450, cost: 1080, gst: 18, stock: 12 },
    { name: 'Sand (per cft)', category: 'Aggregates', price: 55, cost: 42, unit: 'cft', stock: 400 },
  ],
  garage: [
    // Job-card labour — services with time + mechanic commission.
    { name: 'Engine Oil Change', category: 'Services', price: 1499, cost: 950, unit: 'service', kind: 'service', durationMin: 45, commissionPct: 25 },
    { name: 'Car Wash (Full)', category: 'Services', price: 499, cost: 120, unit: 'service', kind: 'service', durationMin: 40, commissionPct: 30 },
    { name: 'Wheel Alignment', category: 'Services', price: 599, cost: 100, unit: 'service', kind: 'service', durationMin: 30, commissionPct: 25 },
    { name: 'General Service (Bike)', category: 'Services', price: 899, cost: 260, unit: 'service', kind: 'service', durationMin: 90, commissionPct: 30 },
    { name: 'AC Gas Refill', category: 'Services', price: 1799, cost: 900, unit: 'service', kind: 'service', durationMin: 60, commissionPct: 20 },
    { name: 'Denting & Painting (per panel)', category: 'Services', price: 2499, cost: 1300, unit: 'service', kind: 'service', durationMin: 300, commissionPct: 20 },
    // Spare parts — stock-tracked products on the same bill.
    { name: 'Brake Pad Set', category: 'Parts', price: 1899, cost: 1250, gst: 28, stock: 10 },
    { name: 'Air Filter', category: 'Parts', price: 549, cost: 320, gst: 28, stock: 16 },
    { name: 'Battery 12V 35Ah', category: 'Parts', price: 4200, cost: 3300, gst: 28, stock: 6 },
    { name: 'Engine Oil 1L', category: 'Parts', price: 549, cost: 380, gst: 28, stock: 24 },
    { name: 'Coolant 1L', category: 'Parts', price: 399, cost: 260, gst: 28, stock: 18 },
    { name: 'Wiper Blade Pair', category: 'Parts', price: 349, cost: 210, gst: 18, stock: 14 },
  ],
};

export function modeCatalogItems(id: SystemId): SeedItem[] {
  return CATALOGS[id] ?? [];
}

/** Add the mode's sample items that aren't already in the catalogue. */
export async function loadModeCatalog(id: SystemId): Promise<number> {
  const items = modeCatalogItems(id);
  if (!items.length) return 0;
  const existing = await db.products.toArray();
  const names = new Set(existing.map((p) => p.name.toLowerCase()));
  const now = Date.now();
  const rows: Product[] = items
    .filter((it) => !names.has(it.name.toLowerCase()))
    .map((it, i) => {
      const kind = it.kind ?? (it.unit === 'service' ? 'service' : 'product');
      return {
        id: uid('p_'), name: it.name, hindi: it.hindi, sku: 'MODE-' + id.toUpperCase() + '-' + (i + 1),
        category: it.category, brand: '', price: it.price, cost: it.cost,
        mrp: +(it.price * 1.1).toFixed(0), gst: it.gst ?? 5, unit: it.unit ?? 'pc',
        stock: kind === 'service' ? 0 : (it.stock ?? 50), minStock: 5, lowStock: 5,
        kind, type: kind, durationMin: it.durationMin, commissionPct: it.commissionPct,
        trackStock: kind !== 'service', active: true, favorite: false,
        tags: [modeTag(id)], createdAt: now, updatedAt: now,
      } as Product;
    });
  if (rows.length) await db.products.bulkAdd(rows);
  return rows.length;
}
