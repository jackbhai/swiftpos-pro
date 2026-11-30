import { db, uid } from './db';
import type { Product } from './types';

/**
 * TESTING KE 100 MAIN ITEMS — owner ka pakka niyam:
 * - Ye seed SIRF Settings se, owner ke khud dabane par chalta hai.
 *   Starting/wizard me iska koi option NAHI hai — har dukaan 0 se shuru hoti hai.
 * - SIRF items bante hain — koi customer, koi sale, koi vendor, koi khata
 *   entry kabhi nahi. (Poora nakli demo store isse alag hai — wo Settings ke
 *   "Poora demo store" button se aata hai.)
 * - Har item par `source: 'seed100'` ka nishan lagta hai, taaki "seed wale
 *   items hatao" sirf inhi ko hataye — user ke apne items salamat rahein.
 */

export const SEED100_SOURCE = 'seed100';

/** [naam, category, aam rate ₹, GST %] — Bharatiya dukaan ke 100 main staples. */
const RAW100: [string, string, number, number][] = [
  // Grocery — anaaj, dal, tel, masale (42)
  ['Chini (Sugar) 1 kg', 'Grocery', 45, 5],
  ['Gehun Atta 5 kg', 'Grocery', 240, 5],
  ['Maida 1 kg', 'Grocery', 42, 5],
  ['Basmati Chawal 1 kg', 'Grocery', 95, 5],
  ['Rozana Chawal 1 kg', 'Grocery', 62, 5],
  ['Arhar Dal 1 kg', 'Grocery', 155, 5],
  ['Moong Dal 1 kg', 'Grocery', 135, 5],
  ['Chana Dal 1 kg', 'Grocery', 85, 5],
  ['Masoor Dal 1 kg', 'Grocery', 105, 5],
  ['Urad Dal 1 kg', 'Grocery', 140, 5],
  ['Rajma 1 kg', 'Grocery', 150, 5],
  ['Kabuli Chana 1 kg', 'Grocery', 130, 5],
  ['Kala Chana 1 kg', 'Grocery', 95, 5],
  ['Besan 1 kg', 'Grocery', 68, 5],
  ['Suji (Rava) 1 kg', 'Grocery', 52, 5],
  ['Poha 1 kg', 'Grocery', 58, 5],
  ['Dalia 500 g', 'Grocery', 45, 5],
  ['Sabudana 500 g', 'Grocery', 60, 5],
  ['Sarso Tel 1 L', 'Grocery', 185, 5],
  ['Refined Tel 1 L', 'Grocery', 135, 5],
  ['Moongfali Tel 1 L', 'Grocery', 175, 5],
  ['Vanaspati 1 L', 'Grocery', 150, 5],
  ['Namak 1 kg', 'Grocery', 28, 5],
  ['Haldi Powder 200 g', 'Grocery', 62, 5],
  ['Lal Mirch Powder 200 g', 'Grocery', 78, 5],
  ['Dhania Powder 200 g', 'Grocery', 55, 5],
  ['Garam Masala 100 g', 'Grocery', 85, 5],
  ['Jeera 200 g', 'Grocery', 110, 5],
  ['Pasta 500 g', 'Grocery', 75, 5],
  ['Macaroni 500 g', 'Grocery', 60, 5],
  ['Tomato Ketchup 500 g', 'Grocery', 110, 5],
  ['Achar (Pickle) 400 g', 'Grocery', 120, 5],
  ['Papad 200 g', 'Grocery', 55, 5],
  ['Shahad (Honey) 250 g', 'Grocery', 145, 5],
  ['Mixed Jam 500 g', 'Grocery', 135, 5],
  ['Cornflakes 500 g', 'Grocery', 185, 5],
  ['Oats 1 kg', 'Grocery', 175, 5],
  ['Kaju 250 g', 'Grocery', 320, 5],
  ['Badam 250 g', 'Grocery', 290, 5],
  ['Kishmish 250 g', 'Grocery', 180, 5],
  ['Soy Sauce 200 ml', 'Grocery', 55, 5],
  ['Sirka (Vinegar) 200 ml', 'Grocery', 40, 5],
  // Dairy & Bakery (8)
  ['Desi Ghee 500 ml', 'Dairy', 340, 5],
  ['Milk Powder 500 g', 'Dairy', 235, 5],
  ['Doodh Tetra Pack 1 L', 'Dairy', 66, 5],
  ['Dahi Cup 400 g', 'Dairy', 35, 5],
  ['Paneer 200 g', 'Dairy', 95, 5],
  ['Makkhan (Butter) 100 g', 'Dairy', 58, 5],
  ['Cheese Slices 200 g', 'Dairy', 140, 5],
  ['Brown Bread 400 g', 'Bakery', 45, 5],
  // Beverages (2)
  ['Chai Patti 500 g', 'Beverages', 265, 5],
  ['Coffee Powder 100 g', 'Beverages', 145, 5],
  // Snacks (8)
  ['Rusk 300 g', 'Snacks', 55, 5],
  ['Glucose Biscuit 200 g', 'Snacks', 25, 5],
  ['Marie Biscuit 300 g', 'Snacks', 35, 5],
  ['Cream Biscuit 150 g', 'Snacks', 30, 5],
  ['Aloo Bhujia 400 g', 'Snacks', 65, 5],
  ['Masala Namkeen 400 g', 'Snacks', 60, 5],
  ['Roasted Moongfali 500 g', 'Snacks', 90, 5],
  ['Instant Noodles 70 g', 'Snacks', 14, 5],
  // Personal care (12)
  ['Nahane ka Sabun 125 g', 'Personal', 38, 18],
  ['Shampoo 340 ml', 'Personal', 180, 18],
  ['Baal Tel (Hair Oil) 200 ml', 'Personal', 115, 18],
  ['Toothpaste 150 g', 'Personal', 95, 18],
  ['Toothbrush', 'Personal', 30, 18],
  ['Face Wash 100 ml', 'Personal', 130, 18],
  ['Talcum Powder 200 g', 'Personal', 85, 18],
  ['Body Lotion 200 ml', 'Personal', 160, 18],
  ['Shaving Cream 70 g', 'Personal', 75, 18],
  ['Sanitary Pads Pack', 'Personal', 95, 18],
  ['Handwash 200 ml', 'Personal', 85, 18],
  ['Hand Sanitizer 200 ml', 'Personal', 70, 18],
  // Household (18)
  ['Detergent Powder 1 kg', 'Household', 120, 18],
  ['Detergent Bar', 'Household', 28, 18],
  ['Bartan Gel 500 ml', 'Household', 110, 18],
  ['Bartan Bar', 'Household', 25, 18],
  ['Floor Cleaner 1 L', 'Household', 175, 18],
  ['Phenyl 1 L', 'Household', 90, 18],
  ['Toilet Cleaner 500 ml', 'Household', 95, 18],
  ['Garbage Bags 30 pc', 'Household', 95, 18],
  ['Scrub Pad 3 pc', 'Household', 45, 18],
  ['Jhadu (Broom)', 'Household', 120, 18],
  ['Agarbatti Pack', 'Household', 45, 18],
  ['Machhar Coil', 'Household', 35, 18],
  ['Mombatti (Candle) Pack', 'Household', 40, 18],
  ['Tissue Paper Roll', 'Household', 55, 18],
  ['Aluminium Foil', 'Household', 85, 18],
  ['Matchis (Matchbox) 10 pc', 'Household', 20, 18],
  ['Steel Scrubber', 'Household', 25, 18],
  ['Dish Cloth Pack', 'Household', 60, 18],
  // Stationery (6)
  ['Notebook A4 200 pg', 'Stationery', 70, 12],
  ['Gel Pen', 'Stationery', 10, 12],
  ['Pencil 10 pc', 'Stationery', 50, 12],
  ['Rubber + Sharpener', 'Stationery', 20, 12],
  ['Cell Tape', 'Stationery', 30, 12],
  ['Fevicol 100 g', 'Stationery', 55, 12],
  // Electronics (4)
  ['LED Bulb 9W', 'Electronics', 110, 18],
  ['AA Battery 4 pc', 'Electronics', 99, 18],
  ['USB Cable 1 m', 'Electronics', 149, 18],
  ['Extension Board', 'Electronics', 349, 18],
];

export interface Seed100Item { name: string; category: string; price: number; gst: number }
export const SEED100_ITEMS: Seed100Item[] = RAW100.map(([name, category, price, gst]) => ({ name, category, price, gst }));

const norm = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');

export interface Seed100Result { added: number; skipped: number; total: number }

/**
 * 100 main items jodta hai. Jo naam pehle se (user ka ya purana seed) maujood
 * hai wo SKIP hota hai — duplicate kabhi nahi banta. Sirf products table
 * chhoota hai; customers/sales/vendors/ledger par koi asar nahi.
 */
export async function seed100Items(): Promise<Seed100Result> {
  const existing = new Set((await db.products.toArray()).map((p) => norm(p.name)));
  const now = Date.now();
  const fresh: Product[] = [];
  let skipped = 0;
  SEED100_ITEMS.forEach((it, i) => {
    if (existing.has(norm(it.name))) { skipped++; return; }
    fresh.push({
      id: uid('p_'), name: it.name, sku: 'T100-' + String(i + 1).padStart(3, '0'),
      category: it.category, unit: 'pc', kind: 'product' as const,
      cost: Math.round(it.price * 0.85), price: it.price, mrp: it.price,
      stock: 50, lowStock: 5, gst: it.gst, active: true, trackStock: true,
      source: SEED100_SOURCE, tags: ['testing', it.category.toLowerCase()],
      createdAt: now, updatedAt: now,
    });
  });
  if (fresh.length) await db.products.bulkAdd(fresh);
  return { added: fresh.length, skipped, total: SEED100_ITEMS.length };
}

/** Abhi kitne seed100-wale items maujood hain (Settings ke count ke liye). */
export async function countSeed100Items(): Promise<number> {
  return db.products.filter((p) => p.source === SEED100_SOURCE).count();
}

/**
 * SIRF seed100-wale items hatata hai. User ke apne banaye items — chahe naam
 * seed wala hi kyun na ho — agar unpar source ka nishan nahi hai to salamat
 * rahte hain.
 */
export async function removeSeed100Items(): Promise<number> {
  const rows = await db.products.filter((p) => p.source === SEED100_SOURCE).toArray();
  if (rows.length) await db.products.bulkDelete(rows.map((p) => p.id));
  return rows.length;
}
