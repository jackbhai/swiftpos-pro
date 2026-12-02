/** Menu art — AI photos (public/menu-art/), dish-specific haath-ke-bane
 * doodles ki badi library, aur WhatsApp-style halka doodle pattern.
 * Har dish ka apna prasangik doodle: mapping item ke NAAM ke shabdon se
 * hoti hai, na mile to category ka doodle, wo bhi na mile to plate.
 * Doodles sab SVG hain (emoji bilkul nahi — owner ka pakka niyam),
 * premium sketch andaaz: garam syahi ki rekha + 2-3 naram rang. */

export const menuArtUrl = (file: string) => `${import.meta.env.BASE_URL}menu-art/${file}`;

/* ---------------- Category hero photos ---------------- */

const HERO_RULES: [RegExp, string][] = [
  [/soup|shorba/i, 'hero-soups.webp'],
  [/chaat/i, 'hero-chaat.webp'],
  [/tandoor/i, 'hero-tandoor.webp'],
  [/seafood|fish|prawn|squid|crab/i, 'hero-seafood.webp'],
  [/chinese|noodle|manchurian|wonton|hakka/i, 'hero-chinese.webp'],
  [/italian|pasta|pizza|lasagna|risotto/i, 'hero-italian.webp'],
  [/continental|sizzler|grill/i, 'hero-continental.webp'],
  [/south|dosa|uttapam|idli/i, 'hero-south-indian.webp'],
  [/bread|naan|roti|paratha|kulcha|papad/i, 'hero-breads.webp'],
  [/biryani|rice|pulao/i, 'hero-biryani.webp'],
  [/kulfi/i, 'hero-kulfi.webp'],
  [/ice ?cream|sundae|sorbet/i, 'hero-ice-cream.webp'],
  [/paan/i, 'hero-paan.webp'],
  [/chai|coffee|tea/i, 'hero-beverages.webp'],
  [/mocktail|beverage|juice|shake|lassi|smoothie|cooler|drink|dairy/i, 'hero-beverages.webp'],
  [/dessert|sweet|pastry|cake|halwa/i, 'hero-desserts.webp'],
  [/salad|raita|thali|regional/i, 'hero-main-veg.webp'],
  [/starter|appetizer|kebab|tikka|snack/i, 'hero-starters-veg.webp'],
  [/main|curry|masala|handi/i, 'hero-main-veg.webp'],
];

/** Category ke liye hero photo file — non-veg wale hisse pehle parkhe jate hain. */
export function categoryHero(category?: string): string | undefined {
  if (!category) return undefined;
  const c = category;
  if (/starter|appetizer|kebab|tikka/i.test(c) && /non/i.test(c)) return 'hero-starters-nonveg.webp';
  if (/main|curry|masala|handi|mughlai/i.test(c) && /non/i.test(c)) return 'hero-main-nonveg.webp';
  for (const [re, file] of HERO_RULES) if (re.test(c)) return file;
  return undefined;
}

/* ---------------- Signature dish photos ---------------- */

const SIGNATURE_RULES: [RegExp, string][] = [
  [/butter chicken/i, 'sig-butter-chicken.webp'],
  [/tandoori.*platter|platter.*tandoor|non-veg.*platter/i, 'sig-tandoori-platter.webp'],
  [/raj kachori/i, 'sig-raj-kachori.webp'],
  [/kulfi falooda/i, 'sig-kulfi-falooda.webp'],
  [/fire paan/i, 'sig-fire-paan.webp'],
  [/dum biryani/i, 'hero-biryani.webp'],
];

/** Khaas dish ki apni photo (naam se pehchan) — na mile to undefined. */
export function signaturePhoto(itemName?: string): string | undefined {
  if (!itemName) return undefined;
  for (const [re, file] of SIGNATURE_RULES) if (re.test(itemName)) return file;
  return undefined;
}

/** Item ki sabse achhi photo: khud ki → signature → koi nahi. */
export function itemPhoto(item: { name?: string; image?: string }): string | undefined {
  if (item.image && (item.image.startsWith('data:') || item.image.startsWith('http'))) return item.image;
  const sig = signaturePhoto(item.name);
  if (sig) return menuArtUrl(sig);
  return undefined;
}

/* ---------------- Doodle library (48x48, sketch andaaz) ---------------- */

export const INK = '#43302a';
export const SAFFRON = '#e07b24';
export const RED = '#c93a2e';
export const GREEN = '#4e9a3f';
export const LGREEN = '#8fce6e';
export const CREAM = '#f7e7c3';
export const GOLD = '#d9a441';
export const PINK = '#e58bb1';
export const CHOC = '#7a4a21';
export const WHITE = '#fffaf0';
export const STEEL = '#93a1b5';
export const BROWN = '#a05c2c';

export interface DoodleEl {
  d?: string;
  c?: [number, number, number];
  e?: [number, number, number, number];
  f?: string;
  s?: string;
  w?: number;
}
const P = (d: string, extra?: Partial<DoodleEl>): DoodleEl => ({ d, s: INK, w: 2, fill: 'none', ...extra } as DoodleEl);
const F = (d: string, f: string, extra?: Partial<DoodleEl>): DoodleEl => ({ d, f, s: INK, w: 2, ...extra });
const C = (cx: number, cy: number, r: number, extra?: Partial<DoodleEl>): DoodleEl => ({ c: [cx, cy, r], s: INK, w: 2, ...extra });
const E = (cx: number, cy: number, rx: number, ry: number, extra?: Partial<DoodleEl>): DoodleEl => ({ e: [cx, cy, rx, ry], s: INK, w: 2, ...extra });
const ST = (d: string): DoodleEl => ({ d, s: STEEL, w: 2 }); // bhaap (steam)

export type DoodleName =
  | 'plate' | 'paneer' | 'tangri' | 'roastChicken' | 'fish' | 'prawn' | 'dosa' | 'handi'
  | 'matka' | 'naan' | 'rotiStack' | 'kulfiStick' | 'paan' | 'pizza' | 'pasta' | 'noodles'
  | 'soupBowl' | 'salad' | 'seekh' | 'cone' | 'sundae' | 'cake' | 'cup' | 'kulhad'
  | 'juiceGlass' | 'cocktail' | 'lassi' | 'shake' | 'momos' | 'springRoll' | 'fries' | 'thali'
  | 'egg' | 'mushroom' | 'corn' | 'samosa' | 'golgappa' | 'jalebi' | 'mithaas' | 'brownie'
  | 'chili' | 'flame' | 'wheat' | 'leaf' | 'lemon' | 'heart' | 'star' | 'sparkle'
  | 'curryBowl' | 'idli' | 'raita' | 'papad' | 'cheese' | 'burger' | 'sandwich'
  | 'butter' | 'ginger' | 'garlic' | 'tomato' | 'onion' | 'mintSprig' | 'coriander' | 'carrot'
  | 'potato' | 'peas' | 'capsicum' | 'cucumber' | 'broccoli' | 'mango' | 'banana' | 'strawberry'
  | 'grapes' | 'orangeFruit' | 'coconut' | 'almond' | 'cardamom' | 'cinnamon' | 'spiceBowl'
  | 'turmericBowl' | 'seedsBowl' | 'honeyJar' | 'milkBottle' | 'pickleJar' | 'palak' | 'bhindi'
  | 'baingan' | 'anar' | 'imli' | 'masalaBox' | 'raisins' | 'spoon' | 'forkU' | 'knifeU'
  | 'chopsticks' | 'ladle' | 'spatula' | 'belan' | 'tawa' | 'kadhai' | 'cooker' | 'kettle'
  | 'jug' | 'squeezeBottle' | 'iceCube' | 'strawProp' | 'umbrellaProp' | 'coffeeBeans'
  | 'plateStack' | 'katori' | 'basketProp' | 'coal' | 'clockProp' | 'snowflake' | 'drop' | 'rose'
  | 'vark' | 'whisk' | 'strainer' | 'mortar' | 'cloche' | 'tongs' | 'candle' | 'waterGlass'
  | 'sauceBoat' | 'boiledEgg' | 'sugarBowl' | 'saltShaker' | 'deg' | 'wrap' | 'donut' | 'cupcake'
  | 'cookies' | 'chocolateBar' | 'popcorn' | 'falooda' | 'gola' | 'vada' | 'uttapam' | 'sevBowl'
  | 'pakora' | 'kebabPlate' | 'onionRings' | 'garlicBread' | 'waffle' | 'pancake' | 'custard'
  | 'rasmalai' | 'jamun' | 'laddu' | 'barfi' | 'candy' | 'lollipop' | 'fruitBowl' | 'dahiBowl'
  | 'bhelCone' | 'sodaGlass' | 'steam';

export const DOODLE_ART: Record<DoodleName, DoodleEl[]> = {
  plate: [C(24, 24, 17, { f: WHITE }), C(24, 24, 10.5)],
  paneer: [
    F('M13 14h12v12H13z', CREAM), F('M25 21h12v12H25z', '#fff3d6'), F('M16 27h12v12H16z', CREAM),
    C(19, 20, 1.5, { f: GREEN, s: GREEN }), C(31, 27, 1.5, { f: GREEN, s: GREEN }), ST('M20 9c-1.5-2 1.5-3 0-5'),
  ],
  tangri: [
    F('M30.5 7.5c5.5-1.6 11 1.8 12.3 7.3 1.2 5.3-1.9 10.4-7 12-4 1.3-8.3.3-11.3-2.4L14 37.5', '#e8a25e'),
    P('M14 37.5l-3.5 3.5'), C(8.5, 43, 2.8, { f: WHITE }), C(13.8, 44.3, 2.8, { f: WHITE }),
  ],
  roastChicken: [
    F('M24 13c8.5 0 15 5.8 15 13.5C39 34 32.5 39 24 39S9 34 9 26.5C9 18.8 15.5 13 24 13z', '#c96f35'),
    P('M17 27c3-3 8-3 11 0'), P('M16 20c2-2 5-3 8-3', { s: '#e8a25e' }),
    P('M13 36l-4 5M35 36l4 5'), C(8, 43.5, 2, { f: WHITE }), C(40, 43.5, 2, { f: WHITE }),
  ],
  fish: [
    F('M6 24c5-7 11-10.5 18-10.5 6 0 11 4 16.5 10.5C35 30.5 30 34.5 24 34.5 17 34.5 11 31 6 24z', '#bcd8ea'),
    P('M40.5 14.5c1 6 1 13 0 19'), P('M24 18c2 2 2 4 0 6'), C(14, 21, 1.8, { f: INK }),
  ],
  prawn: [
    F('M34 10c6 3 8 9 5 14-2.5 4.5-8 6.5-13 4.5C20 26 15 31 9 29 4 27.5 2 21 5 16c2.5-4 8-5 11-2', '#f2a65a'),
    P('M30 13c1 4 0 8-2 11M23 15c1.5 3.5 1.5 7 0 10.5'), P('M34 10l7-4M35 11l7.5.5', { s: RED }),
    P('M8 13C6.5 9.5 4.5 7.5 2 6.5'), C(10.5, 17.5, 1.6, { f: INK }),
  ],
  dosa: [
    C(24, 26, 17, { f: '#3c3c44' }), F('M10 26c4-6 24-6 28 0-3 5-9 8-14 8S13 31 10 26z', '#eec27f'),
    P('M14 30c6 2 14 2 20 0', { s: CHOC }), ST('M18 8c-1.5-2 1.5-3 0-5M28 8c-1.5-2 1.5-3 0-5'),
  ],
  handi: [
    F('M12 22h24l-2.5 14a6 6 0 0 1-6 5h-7a6 6 0 0 1-6-5z', '#b06a35'), P('M10 22h28', { w: 2.6 }),
    F('M14 22c2-5 6-7 10-7s8 2 10 7', SAFFRON), C(20, 17.5, 1.3, { f: GREEN, s: GREEN }), C(28, 16.5, 1.3, { f: GREEN, s: GREEN }),
    ST('M19 9c-1.5-2 1.5-3 0-5M29 9c-1.5-2 1.5-3 0-5'),
  ],
  matka: [
    F('M17 16h14M18.5 16c-3 2-4.5 5-4.5 8.5 0 6 4.5 10 10 10s10-4 10-10c0-3.5-1.5-6.5-4.5-8.5M18 10.5c1.8 1.2 10.2 1.2 12 0', '#c47b4a'),
    P('M14.5 24c3 1.2 16 1.2 19 0', { s: GOLD }),
  ],
  naan: [
    F('M24 8c9 3 14 9 13.5 16C37 32 31 40 23.5 40 16 40 10 32 10.5 24 11 17 15 11 24 8z', '#f3d9a4'),
    C(20, 20, 1.6, { f: GOLD, s: GOLD }), C(28, 26, 1.8, { f: GOLD, s: GOLD }), C(19, 31, 1.4, { f: GOLD, s: GOLD }),
    P('M17 15c2-1.5 5-2 8-1.5', { s: GOLD }),
  ],
  rotiStack: [
    E(24, 33, 15, 5, { f: '#f3d9a4' }), E(24, 26, 15, 5, { f: '#f8e3b0' }), E(24, 19, 15, 5, { f: '#f3d9a4' }),
    C(20, 18, 1.2, { f: CHOC, s: CHOC }), C(29, 25, 1.2, { f: CHOC, s: CHOC }),
  ],
  kulfiStick: [
    F('M18 6h12l-1.5 20a4.5 4.5 0 0 1-9 0z', CREAM), P('M24 30v9', { s: CHOC, w: 2.6 }),
    C(21, 12, 1.3, { f: GREEN, s: GREEN }), C(27, 17, 1.3, { f: GREEN, s: GREEN }), C(22, 21, 1.2, { f: GREEN, s: GREEN }),
  ],
  paan: [
    F('M24 42C13 34 8 27 8.5 19 9 12 15 8 24 9c9-1 15 3 15.5 10 .5 8-4.5 15-15.5 23z', '#69a84f'),
    P('M24 10v29'), C(24, 20, 4, { f: RED }), C(24, 20, 1.6, { f: '#8e1f1f', s: '#8e1f1f' }),
    C(19, 27, 1.2, { f: CREAM, s: CREAM }), C(29, 27, 1.2, { f: CREAM, s: CREAM }),
  ],
  pizza: [
    F('M24 42L8 13c10 4 22 4 32 0z', '#f6cf7d'), F('M8 13a26 10 0 0 1 32 0', GOLD, { w: 2.6 }),
    P('M14 20c2 3-1 5 1 8M24 22c2 3-1 5 1 8M33 20c2 3-1 5 1 8', { s: '#f2b63c', w: 2.2 }),
    C(19, 17, 2.4, { f: RED }), C(29, 18, 2.4, { f: RED }),
  ],
  pasta: [
    P('M36 4v10M32 4v6a4 4 0 0 0 8 0V4M36 14v7', { s: STEEL, w: 2.2 }),
    P('M36 25c-5 0-8 3-8 6 0 4 3 6 7 6 5 0 8-3 8-7 0-3-2-5-5-5', { s: GOLD, w: 2.2 }),
    P('M36 31c-3.5 0-6 2-6 4.5M36 35c-2 0-3.5 1-4 3', { s: GOLD, w: 2.2 }), P('M6 43h24'),
  ],
  noodles: [
    F('M7 22h34a17 12 0 0 1-34 0z', WHITE), P('M12 22c2-4 6-5 9-3 2-3 7-3 9 0 3-2 8-1 10 3', { s: GOLD, w: 2.2 }),
    P('M30 6l10 14M36 4l6 14', { s: CHOC, w: 2.2 }), P('M33 12c-1 3 1 4 0 6M37.5 13c-1 3 1 4 0 6', { s: GOLD, w: 2 }),
  ],
  soupBowl: [
    F('M6 24h36a18 13 0 0 1-36 0z', WHITE), E(24, 24, 18, 3.5, { f: SAFFRON }),
    P('M37 4c2 2 1.5 5-1 6L31 16', { s: STEEL, w: 2.2 }), ST('M16 15c-1.5-2 1.5-3 0-5M24 15c-1.5-2 1.5-3 0-5M32 15c-1.5-2 1.5-3 0-5'),
    P('M16 40h16'),
  ],
  salad: [
    F('M6 23h36a18 13 0 0 1-36 0z', WHITE),
    F('M13 22c-1-5 3-8 7-8 1 4-2 7-7 8z', GREEN), F('M24 22c-3-4-1-9 3-11 3 3 2 8-3 11z', '#69a84f'), F('M35 22c1-5-3-8-7-8-1 4 2 7 7 8z', GREEN),
    C(19, 20, 2.6, { f: RED }), C(30, 19, 2.6, { f: RED }),
  ],
  seekh: [
    P('M8 40L40 8', { s: STEEL, w: 2.4 }),
    C(16, 32, 4.2, { f: '#b45a32' }), C(23, 25, 4.2, { f: '#b45a32' }), C(30, 18, 4.2, { f: '#b45a32' }), C(36, 12, 3.8, { f: '#b45a32' }),
    F('M11 45c-2.5-3-1-6 1.5-8.5.3 2 1.2 3.2 2.7 3.8C15 38 16 36.5 16.5 34.5c2 1.8 2.6 4.4 1.4 7-1.3 3-4.4 4.5-6.9 3.5z', SAFFRON),
  ],
  cone: [
    F('M15 22h18l-9 20z', GOLD), P('M18 29l12 5M30 29L18 34', { s: CHOC }),
    C(19, 17, 6, { f: PINK }), C(29, 17, 6, { f: CREAM }), C(24, 11, 6, { f: '#fff3d6' }), C(24, 5, 2, { f: RED }),
  ],
  sundae: [
    F('M14 18h20l-3 16a5 5 0 0 1-10 0z', '#eaf3fb'), P('M24 39v4M17 45h14'),
    C(19, 14, 5, { f: PINK }), C(29, 14, 5, { f: CREAM }), P('M30 4l4 9', { s: CHOC, w: 2.4 }), C(24, 7, 2.2, { f: RED }),
  ],
  cake: [
    F('M9 38l30-16v16z', PINK), P('M13.5 32.5L39 19M17.5 27.5L39 15.5', { s: WHITE, w: 2.2 }),
    C(36, 11, 2.6, { f: RED }), P('M6 42h36'),
  ],
  cup: [
    F('M9 17h26v12a8 8 0 0 1-8 8H17a8 8 0 0 1-8-8z', WHITE), P('M35 20h2.5a5 5 0 0 1 0 10H35'),
    E(22, 17, 13, 2.6, { f: CHOC }), ST('M17 10c-1.5-2 1.5-3 0-5M26 10c-1.5-2 1.5-3 0-5'), P('M6 43h32'),
  ],
  kulhad: [
    F('M13 15h22l-2.6 19a5 5 0 0 1-5 4H20.6a5 5 0 0 1-5-4z', '#c47b4a'), E(24, 15, 11, 2.4, { f: BROWN }),
    P('M14.5 24h19', { s: GOLD }), ST('M19 9c-1.5-2 1.5-3 0-5M28 9c-1.5-2 1.5-3 0-5'),
  ],
  juiceGlass: [
    F('M15 8h18l-2 32a3 3 0 0 1-3 2.6H20A3 3 0 0 1 17 40z', '#fdeeda'), F('M16.5 18h15l-1.6 21H18.1z', SAFFRON),
    P('M27 16L33 3', { s: RED, w: 2.6 }), C(34, 10, 4.5, { f: GOLD }), P('M34 6v8M30 10h8', { s: '#b97e14' }),
  ],
  cocktail: [
    F('M8 10h32l-16 15z', '#eaf3fb'), F('M13 15h22l-11 10z', PINK), P('M24 25v11M16 40h16'),
    F('M22 11a9 6 0 0 1 18 0z', RED), P('M31 4v9'), C(18, 20, 1.8, { f: GREEN }),
  ],
  lassi: [
    F('M14 10h20l-2 30a3 3 0 0 1-3 2.6H19A3 3 0 0 1 16 40z', WHITE), F('M15.5 21h17l-1.5 18H17z', CREAM),
    F('M14 12.5c2-3 5-3 7-1 1.5-2.5 5-2.5 6.5 0 2-2 5-1.5 6.5 1 1 2-.5 3.5-2 3.5H14z', '#fff6df'),
    C(21, 13.5, 1.2, { f: GREEN, s: GREEN }), C(27, 12.5, 1.2, { f: GREEN, s: GREEN }),
  ],
  shake: [
    F('M15 14h18l-2 26a3 3 0 0 1-3 2.6H20A3 3 0 0 1 17 40z', '#fdeef7'), F('M16.5 24h15l-1.6 15H18.1z', PINK),
    F('M17 14c-2-4 2-7 5-6 0-2.5 4-2.5 4 0 3-1 7 2 5 6 4 1 5 4 3 6H17z', WHITE),
    P('M29 11L35 2', { s: RED, w: 2.6 }), C(24, 4, 2, { f: RED }),
  ],
  momos: [
    P('M8 35h32M9 35a3 3 0 0 1 3-3h24a3 3 0 0 1 3 3M10 28h28'),
    C(17, 24, 4.5, { f: CREAM }), P('M14.5 21.5c1.5 1.5 3.5 1.5 5 0'), C(26, 23, 4.8, { f: CREAM }), P('M23.5 20.5c1.5 1.5 3.5 1.5 5 0'),
    C(34, 24, 4.2, { f: CREAM }), P('M12 16a14 8 0 0 1 24 0'), C(24, 9, 1.8, { f: CHOC }), ST('M24 5c-1-1.2 1-2 0-3.4'),
  ],
  springRoll: [
    F('M8 30L26 12l6 6L14 36z', '#eec27f'), C(29, 15, 4, { f: '#f8e3b0' }), P('M26.5 15h5M29 12.5v5', { s: CHOC }),
    F('M20 38l14-14 5 5-14 14z', '#e8b96a'), P('M6 41c6 2 12 1 17-2', { s: GREEN, w: 2.2 }),
  ],
  fries: [
    P('M18 20V9M24 20V6M30 20v-10', { s: GOLD, w: 3.6 }),
    F('M13 20h22l-2.5 20a3 3 0 0 1-3 2.6h-11A3 3 0 0 1 15.5 40z', RED), F('M13 20a11 6 0 0 0 22 0', '#e0584a'),
  ],
  thali: [
    C(24, 24, 18, { f: WHITE }), C(17, 18, 4.6, { f: SAFFRON }), C(29, 16, 4.2, { f: GREEN }),
    C(31, 27, 4.6, { f: '#d96b4a' }), C(18, 29, 4.2, { f: GOLD }), F('M23 36l7 4.5a18 18 0 0 1-12-.5z', '#f3d9a4'),
  ],
  egg: [
    F('M8 32c-1-7 5-12 11-11 2-5 9-7 14-4 6 2 9 8 7 13-2 5-7 8-12 7-5 1-9-1-12-4-3 2-7 0-8-1z', WHITE),
    C(25, 24, 6, { f: GOLD }), C(23, 22, 1.6, { f: WHITE, s: WHITE }),
  ],
  mushroom: [
    F('M8 22a16 11 0 0 1 32 0z', '#c96f4a'), C(17, 15, 1.8, { f: CREAM, s: CREAM }), C(27, 12.5, 1.5, { f: CREAM, s: CREAM }), C(33, 17, 1.6, { f: CREAM, s: CREAM }),
    F('M19 22h10l1.5 12a4 4 0 0 1-4 4.6h-5A4 4 0 0 1 17.5 34z', CREAM),
  ],
  corn: [
    F('M19 8h10v26a5 5 0 0 1-10 0z', GOLD), P('M19 15h10M19 22h10M19 29h10M24 8v26', { s: '#b97e14' }),
    F('M19 30C13 28 9 24 8 18c6 1 10 5 11 10z', GREEN), F('M29 30c6-2 10-6 11-12-6 1-10 5-11 10z', GREEN),
  ],
  samosa: [
    F('M24 10L40 36a3 3 0 0 1-2.6 4.5H10.6A3 3 0 0 1 8 36z', '#e8b96a'), P('M24 10l3 6M24 10l-3 6', { s: CHOC }),
    C(20, 28, 1.5, { f: GREEN, s: GREEN }), C(27, 31, 1.5, { f: RED, s: RED }), P('M6 44h36'),
  ],
  golgappa: [
    C(19, 20, 9, { f: '#eec27f' }), P('M13 14l5 4 4-3 5 3', { s: CHOC }), C(33, 24, 6, { f: '#e8b96a' }),
    F('M28 35h15a7.5 6 0 0 1-15 0z', '#bfe3c0'), E(35.5, 35, 7.5, 1.8, { f: GREEN }),
  ],
  jalebi: [
    P('M17 16a6.5 6.5 0 1 1 6.5 6.5A5 5 0 1 0 18.5 17.5a3.2 3.2 0 1 1 3.2-3.2', { s: SAFFRON, w: 2.6 }),
    P('M31 31a6.5 6.5 0 1 1 6.5-6.5 5 5 0 1 0-5 5 3.2 3.2 0 1 1-3.2 3.2', { s: SAFFRON, w: 2.6 }),
    C(13, 32, 1.3, { f: GOLD, s: GOLD }), C(36, 13, 1.3, { f: GOLD, s: GOLD }),
  ],
  mithaas: [
    F('M8 26h32a16 11 0 0 1-32 0z', WHITE), F('M13 26c1-6 5-9 11-9s10 3 11 9', '#d98a3c'),
    F('M20 14.5h8l-1.5 4h-5z', '#d7dee8', { s: STEEL }), C(18, 20.5, 1.3, { f: GREEN, s: GREEN }), C(29, 21, 1.3, { f: CHOC, s: CHOC }),
  ],
  brownie: [
    F('M12 30h24v10H12z', CHOC), F('M12 30l4-8h24l-4 8', '#96622f'), F('M36 30l4-8v10l-4 8', '#5d3a17'),
    P('M16 26c3-2 6 2 9 0s6 2 9 0', { s: CREAM, w: 2.2 }), C(24, 35, 1.6, { f: GOLD, s: GOLD }),
  ],
  chili: [
    P('M14 33c2 6.5 9 10 16 8.5 6.5-1.5 10.5-6.5 11-13.5.4-5.5-2.8-10-7.5-12 1.7 3.2 1.6 6.8-.2 9.8-1.7 2.8-4.8 4.3-7.3 6.8-2.7 2.7-3.7 6-3.2 10.2', { s: RED, w: 2.4 }),
    P('M30.5 15.5c2-3.8 5.4-6 9.6-6.4', { s: GREEN, w: 2.4 }),
  ],
  flame: [
    F('M24 5c1 6.5-2.5 10-5.2 13.8C16 22 14.5 25 14.5 29a9.5 9.5 0 0 0 19 0c0-3.2-1.3-6-3.2-8.6-1 2.2-2.6 3.9-4.6 4.8 1-6 0-11.5-1.7-15.4', SAFFRON),
    F('M24 24c-2 2.2-3 4-3 6a3.5 3.5 0 0 0 7 0c0-2-1-3.8-3-6', GOLD),
  ],
  wheat: [
    P('M24 44V20', { s: GOLD, w: 2.4 }),
    F('M24 20C24 14 21 10 15.5 8.5c.5 6 3.5 10 8.5 11.5z', GOLD), F('M24 20c0-6 3-10 8.5-11.5C32 14.5 29 18.5 24 20z', GOLD),
    F('M24 31c0-6-3-10-8.5-11.5C16 25.5 19 29.5 24 31z', '#eec27f'), F('M24 31c0-6 3-10 8.5-11.5C32 25.5 29 29.5 24 31z', '#eec27f'),
  ],
  leaf: [
    F('M11 37C10.5 22 20 10 38 9c1 15-9 26-24 27', LGREEN), P('M11 37C17 26 26 18 35 13M11 37L7 43'),
  ],
  lemon: [
    F('M9 19a15 15 0 0 0 30 0z', '#f7e08a'), P('M24 19v13M14 25l7 5M34 25l-7 5', { s: GOLD }),
    F('M14 12c-1.5-3.5.5-6.5 4-7-.5 3.5-2 6-4 7', GREEN),
  ],
  heart: [F('M24 41C13 33.5 8.5 27.5 8.5 20.8 8.5 15.8 12.3 12 17 12c2.9 0 5.5 1.5 7 3.8C25.5 13.5 28 12 31 12c4.7 0 8.5 3.8 8.5 8.8 0 6.7-4.5 12.7-15.5 20.2z', '#f2a7bb')],
  star: [F('M24 7l3.6 12.4L40 23l-12.4 3.6L24 39l-3.6-12.4L8 23l12.4-3.6z', GOLD)],
  sparkle: [F('M24 8l2.4 9.6L36 20l-9.6 2.4L24 32l-2.4-9.6L12 20l9.6-2.4z', GOLD), C(38, 35, 1.8, { f: SAFFRON, s: SAFFRON })],
  curryBowl: [
    F('M6 24h36a18 13 0 0 1-36 0z', WHITE), E(24, 24, 18, 3.6, { f: '#d98a3c' }),
    P('M20 24a4 2 0 1 1 8 0', { s: CREAM, w: 2.2 }), C(19, 23, 1.2, { f: GREEN, s: GREEN }), C(28, 24.5, 1.2, { f: GREEN, s: GREEN }),
    ST('M17 14c-1.5-2 1.5-3 0-5M27 14c-1.5-2 1.5-3 0-5'), P('M16 40h16'),
  ],
  idli: [
    E(24, 35, 17, 5, { f: GREEN }), C(16, 29, 5.5, { f: WHITE }), C(27, 27, 6, { f: WHITE }), C(35, 30, 4.5, { f: WHITE }),
  ],
  raita: [
    F('M12 22h24a12 9 0 0 1-24 0z', WHITE), E(24, 22, 12, 2.6, { f: '#fdfdf5' }),
    C(19, 21, 1.4, { f: GREEN, s: GREEN }), C(28, 22, 1.4, { f: GREEN, s: GREEN }),
    F('M24 15c-2-2.5-1-5.5 2-7 2 2 1.5 5-1 7', GREEN),
  ],
  papad: [
    C(24, 24, 16, { f: '#f3d9a4' }),
    C(18, 18, 1.1, { f: CHOC, s: CHOC }), C(28, 15, 1.1, { f: CHOC, s: CHOC }), C(31, 26, 1.1, { f: CHOC, s: CHOC }), C(19, 30, 1.1, { f: CHOC, s: CHOC }),
    P('M12 20l8 5-4 6 7 5', { s: CHOC }),
  ],
  cheese: [
    F('M8 34L40 16v18z', '#f7cf4a'), C(28, 27, 2.6, { f: '#e0aa22' }), C(20, 30.5, 1.8, { f: '#e0aa22' }), C(35, 29, 1.6, { f: '#e0aa22' }),
  ],
  burger: [
    F('M10 22a14 9 0 0 1 28 0z', '#eec27f'), C(19, 15, 1.1, { f: WHITE, s: WHITE }), C(27, 13.5, 1.1, { f: WHITE, s: WHITE }),
    P('M9 27c3-2.5 6 2.5 9 0s6 2.5 9 0 6 2.5 9 0', { s: GREEN, w: 2.4 }), P('M10 32.5h28', { s: CHOC, w: 3.6 }),
    F('M10 36h28a14 6 0 0 1-28 0z', '#eec27f'),
  ],
  sandwich: [
    F('M8 13h32l-16 20z', WHITE), P('M13.5 20.5h21', { s: GREEN, w: 2.2 }), P('M18 26.5h12', { s: RED, w: 2.2 }),
    P('M6 40h36'),
  ],
  butter: [
    E(24, 37, 13, 3.5, { f: WHITE }), F('M14 20h20v12H14z', '#ffd94d'), F('M14 20l5-6h20l-5 6', '#ffe98a'), F('M34 20l5-6v12l-5 6', '#f2c230'),
    P('M21 20v12', { s: '#e0aa22' }),
  ],
  ginger: [
    F('M15 33a6 6 0 1 1 4-11 7 7 0 0 1 13-3 6 6 0 0 1 8 7 7 7 0 0 1-6 10 6 6 0 0 1-11 2 6 6 0 0 1-8-5', '#e8c39a'),
    P('M22 24c2 2 5 2 7 0M18 31c2 1 4 1 6 0', { s: BROWN }),
  ],
  garlic: [
    F('M24 44C15 38 12 30 15 22c2-4 5-6 9-11 4 5 7 7 9 11 3 8 0 16-9 22', WHITE),
    P('M24 20v22M18 24c1 6 1 11 3 16M30 24c-1 6-1 11-3 16'), P('M24 11c0-3 1-5 3-6', { s: GREEN }),
  ],
  tomato: [
    C(24, 27, 15, { f: RED }), F('M24 15l2.5 4 4.5-1-3 3.8L30 25l-6-3.6L18 25l2-4.2-3-3.8 4.5 1z', GREEN),
    P('M24 13c0-2.5 1-4 3-5', { s: GREEN }), C(18, 22, 2.2, { f: '#f2a49a', s: '#f2a49a' }),
  ],
  onion: [
    F('M24 43C15 37 12 28 16 20c2.5-5 6-7 8-12 2 5 5.5 7 8 12 4 8 1 17-8 23', '#d9a7c7'),
    P('M19 18c-2 7-1 15 2 22M29 18c2 7 1 15-2 22', { s: '#b57ba3' }), P('M24 8c-1-2.5-3-4-5-4.5M24 8c1-2.5 3-4 5-4.5', { s: GREEN }),
  ],
  mintSprig: [
    P('M24 44V22', { s: GREEN }), F('M24 30c-6 1-10-3-11-9 6 0 10 3 11 9', LGREEN), F('M24 30c6 1 10-3 11-9-6 0-10 3-11 9', LGREEN),
    F('M24 20c-4-4-3-9 0-13 3 4 4 9 0 13', LGREEN), P('M24 30V20', { s: GREEN }),
  ],
  coriander: [
    P('M18 44c1-8 3-14 6-20M30 44c-1-8-3-14-6-20M24 44V24', { s: GREEN }),
    C(15, 17, 5, { f: LGREEN }), C(24, 12, 5.5, { f: LGREEN }), C(33, 17, 5, { f: LGREEN }), C(19, 20, 4, { f: GREEN }), C(29, 20, 4, { f: GREEN }),
  ],
  carrot: [
    F('M20 16l9 3-8 22a3 3 0 0 1-5.7-1.6z', SAFFRON), P('M22 24l5 1.5M20.5 31l5 1.5', { s: '#b95f14' }),
    P('M24 16c-4-4-8-5-12-4 3 3 7 5 11 5M25 16c0-5 2-9 6-11 1 5-1 9-4 12M24 16c3-4 8-5 12-4-3 3-7 5-11 5', { s: GREEN, w: 2.2 }),
  ],
  potato: [
    F('M13 26c0-8 8-13 16-12 9 1 15 7 14.5 15C43 38 35 43 26 42.5 18 42 13 35 13 26', '#c99a63'),
    C(20, 22, 1.3, { f: CHOC, s: CHOC }), C(30, 19, 1.3, { f: CHOC, s: CHOC }), C(27, 32, 1.3, { f: CHOC, s: CHOC }), C(18, 33, 1.2, { f: CHOC, s: CHOC }),
  ],
  peas: [
    F('M8 30c8 8 20 11 32 8C38 24 30 12 18 11c-6 4-9 11-10 19', GREEN),
    C(16, 24, 3.4, { f: LGREEN }), C(24, 27, 3.4, { f: LGREEN }), C(31, 25, 3.2, { f: LGREEN }), P('M40 12c2-2 4-3 6-3', { s: GREEN }),
  ],
  capsicum: [
    F('M14 20c6-3 12-3 20 0 3 8 2 16-2 22H16c-4-6-5-14-2-22', GREEN), P('M21 18c-1.5 8-1.5 16 0 24M27 18c1.5 8 1.5 16 0 24'),
    F('M20 14c3-2 5-2 8 0l1 5H19z', '#2f7a2e'), E(24, 19, 10, 2.6, { f: LGREEN }),
  ],
  cucumber: [
    F('M10 30C10 20 20 12 32 13c6 1 9 6 7 11-2 6-10 12-18 12-6 0-11-3-11-6', GREEN),
    P('M15 29c4-6 10-10 17-11M14 34c5-4 11-7 17-7', { s: LGREEN }), C(37, 35, 6.5, { f: '#cfe8b8' }),
    C(37, 35, 1.1, { f: GREEN, s: GREEN }), C(34.5, 33, 1, { f: GREEN, s: GREEN }), C(39.5, 37, 1, { f: GREEN, s: GREEN }),
  ],
  broccoli: [
    F('M21 30h6l1.5 12h-9z', '#a8c686'), C(16, 22, 6.5, { f: GREEN }), C(24, 17, 7.5, { f: GREEN }), C(32, 22, 6.5, { f: GREEN }), C(24, 24, 6, { f: '#3d7a33' }),
    C(20, 16, 1.2, { f: LGREEN, s: LGREEN }), C(29, 20, 1.2, { f: LGREEN, s: LGREEN }),
  ],
  mango: [
    F('M15 14c8-3 17 2 20 10 3 8-2 16-10 19-9 3-19-1-23-9C9 27 10 17 15 14', '#f2b63c'),
    F('M17 13c-1-4 2-7 6-8 0 4-2 7-6 8', GREEN), P('M18 20c-2 3-2 7 0 10', { s: '#ffe08a', w: 2.4 }),
  ],
  banana: [
    F('M10 12c2 12 10 22 24 26-2 3-6 4-9 2C15 35 8 24 8 13c0-1.5 1-2 2-1', '#f7d54a'),
    F('M16 10c3 10 10 17 21 20-1.5 2.5-5 3.5-8 2C21 27 15 19 14 11c0-1.5 1-2 2-1', '#f2c230'), P('M9 11l3 1', { s: CHOC }),
  ],
  strawberry: [
    F('M24 42C14 34 10 26 12 19c1.5-5 7-7 12-7s10.5 2 12 7c2 7-2 15-12 23', RED),
    F('M14 14c3 2 7 2 10-1 3 3 7 3 10 1-1.5-4-5-6-10-6S15.5 10 14 14', GREEN),
    C(19, 23, 1, { f: CREAM, s: CREAM }), C(28, 25, 1, { f: CREAM, s: CREAM }), C(23, 31, 1, { f: CREAM, s: CREAM }), C(29, 18, 1, { f: CREAM, s: CREAM }),
  ],
  grapes: [
    C(17, 19, 4.6, { f: '#8e6cc8' }), C(26, 16, 4.6, { f: '#7a55b0' }), C(33, 21, 4.6, { f: '#8e6cc8' }),
    C(20, 26, 4.6, { f: '#7a55b0' }), C(29, 27, 4.6, { f: '#8e6cc8' }), C(24, 34, 4.4, { f: '#7a55b0' }),
    F('M26 12c1-5 5-8 10-8-1 5-4 8-10 8', GREEN), P('M26 12c0-3 1-5 3-6', { s: CHOC }),
  ],
  orangeFruit: [
    C(24, 26, 15, { f: SAFFRON }), F('M26 12c1-5 5-8 10-8-1 5-4 8-10 8', GREEN), P('M24 12V8', { s: CHOC }),
    C(18, 30, 1, { f: '#c96a12', s: '#c96a12' }), C(29, 33, 1, { f: '#c96a12', s: '#c96a12' }), C(30, 21, 1, { f: '#c96a12', s: '#c96a12' }),
  ],
  coconut: [
    F('M10 22h28a14 12 0 0 1-28 0z', CHOC), E(24, 22, 14, 3.4, { f: WHITE }), C(39, 37, 6.5, { f: '#5d3a17' }),
    C(37, 34, 1, { f: INK, s: INK }), C(41, 34, 1, { f: INK, s: INK }), C(39, 38, 1, { f: INK, s: INK }),
  ],
  almond: [
    F('M14 12c4 5 4 12 0 20-4-8-4-15 0-20', BROWN), F('M26 10c4 6 4 14 0 24-4-10-4-18 0-24', '#c08552'),
    F('M36 28c5 0 9 4 8 9-1 4-6 6-10 4-3-1.5-3-6 0-9 1-3 2-4 4-4', CREAM),
  ],
  cardamom: [
    F('M14 14c4 6 4 13 0 20-4-7-4-14 0-20', GREEN), F('M25 10c4 7 4 15 0 24-4-9-4-17 0-24', LGREEN), F('M35 15c3.5 6 3.5 12 0 18-3.5-6-3.5-12 0-18', GREEN),
    P('M14 18v12M25 15v14M35 19v10', { s: '#2f7a2e' }),
  ],
  cinnamon: [
    F('M12 16c6-2 12 0 17 3l-2 6c-5-3-11-4-17-3z', BROWN), F('M13 30c6-2 12 0 17 3l-2 6c-5-3-11-4-17-3z', '#c08552'),
    E(29.5, 19.5, 2.6, 3.6, { f: '#8a5a2b' }), E(29.5, 33.5, 2.6, 3.6, { f: '#8a5a2b' }),
    F('M38 31l1.7 4 4-1.7-2.3 3.7 4.2 1-3.9 2.3.9 4.3L38 41.4l-2.6 3.4.9-4.3-3.9-2.3 4.2-1L34.3 33.3l4 1.7z', CHOC),
  ],
  spiceBowl: [
    F('M10 26h28a14 10 0 0 1-28 0z', WHITE), F('M15 26c1.5-5 5-7 9-7s7.5 2 9 7', RED), P('M17 39h14'),
  ],
  turmericBowl: [
    F('M10 26h28a14 10 0 0 1-28 0z', WHITE), F('M15 26c1.5-5 5-7 9-7s7.5 2 9 7', GOLD), P('M17 39h14'),
  ],
  seedsBowl: [
    F('M10 26h28a14 10 0 0 1-28 0z', WHITE), F('M15 26c1.5-5 5-7 9-7s7.5 2 9 7', '#c9a86a'),
    C(20, 22, 1, { f: CHOC, s: CHOC }), C(27, 21, 1, { f: CHOC, s: CHOC }), P('M17 39h14'),
  ],
  honeyJar: [
    F('M16 16h16v20a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z', '#f7b733'), F('M14 10h20v6H14z', CHOC),
    P('M33 3l6 10M36 6l4-1M34 9l3 3', { s: CHOC }), P('M20 25c-1.5 2.5 1.5 2.5 0 0', { s: '#c96a12' }),
  ],
  milkBottle: [
    F('M20 12h8v6l3 4v18a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4V22l3-4z', WHITE), F('M19 6h10v6H19z', RED), P('M17 26h14', { s: '#dfe9f5' }),
  ],
  pickleJar: [
    F('M14 14h20v24a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6z', '#e8f0d8'), F('M12 8h24v6H12z', STEEL),
    F('M18 24l6-3 2 6-6 3z', GOLD), P('M28 22c3 3 3 7 1 10', { s: RED, w: 2.2 }), C(22, 33, 2.4, { f: GREEN }),
  ],
  palak: [
    P('M20 44c0-8 1-14 4-20M28 44c0-8-1-14-4-20', { s: GREEN }),
    F('M13 20c-2-6 2-11 8-13 2 6-2 11-8 13', LGREEN), F('M35 20c2-6-2-11-8-13-2 6 2 11 8 13', LGREEN), F('M24 16c-3-5-2-10 0-14 2 4 3 9 0 14', GREEN),
  ],
  bhindi: [
    F('M14 12c3 8 3 18 1 28-3-10-3-20-1-28', GREEN), F('M25 10c3 9 3 20 1 31-3-11-3-22-1-31', '#3d7a33'), F('M35 13c2.5 8 2.5 17 1 26-3-9-3-18-1-26', GREEN),
    P('M15 16v20M26 15v21M36 17v17', { s: LGREEN }), P('M12 12h6M23 10h6M33 13h6', { s: CHOC }),
  ],
  baingan: [
    F('M24 44c-8 0-13-6-12-14 1-9 7-15 12-15s11 6 12 15c1 8-4 14-12 14', '#7a55b0'),
    F('M15 16c3-3 15-3 18 0l-2 5c-4-2-10-2-14 0z', GREEN), P('M24 11c0-3 2-5 4-6', { s: GREEN }),
  ],
  anar: [
    F('M9 20a15 15 0 0 0 30 0z', '#a52a3a'), P('M9 20h30', { w: 2.6 }), F('M19 8l2.5 4L24 8l2.5 4L29 8l-1 6H20z', '#a52a3a'),
    C(16, 27, 2, { f: '#e0566e', s: '#e0566e' }), C(23, 30, 2, { f: '#e0566e', s: '#e0566e' }), C(30, 27, 2, { f: '#e0566e', s: '#e0566e' }),
    C(20, 34, 1.8, { f: '#e0566e', s: '#e0566e' }), C(28, 34, 1.8, { f: '#e0566e', s: '#e0566e' }),
  ],
  imli: [
    F('M8 18c10-6 24-5 32 2-9 4-20 4-27 0-4-2-6-3-5-4', '#a06a35'), F('M12 32c9-4 20-3 27 3-8 3-17 3-23-1-3.5-1.5-5-2-4-3', '#8a5a2b'),
  ],
  masalaBox: [
    C(24, 26, 16, { f: '#cfd8e3' }), C(24, 26, 4.5, { f: RED }), C(15, 19, 3.6, { f: GOLD }), C(33, 19, 3.6, { f: GREEN }),
    C(15, 33, 3.6, { f: SAFFRON }), C(33, 33, 3.6, { f: CHOC }), P('M10 14a17 12 0 0 1 28 0', { s: STEEL }),
  ],
  raisins: [
    E(18, 20, 3.4, 4.6, { f: '#8a5a8e' }), E(27, 16, 3.4, 4.6, { f: '#75507c' }), E(30, 26, 3.4, 4.6, { f: '#8a5a8e' }), E(20, 30, 3.4, 4.6, { f: '#75507c' }),
    P('M24 10c0-3 2-5 4-6', { s: CHOC }),
  ],
  spoon: [E(24, 15, 6, 9, { f: '#cfd8e3' }), P('M24 24v19', { s: STEEL, w: 3 })],
  forkU: [P('M20 5v9M24 5v9M28 5v9M20 14a4 5 0 0 0 8 0M24 19v24', { s: STEEL, w: 2.4 })],
  knifeU: [F('M14 6c8 8 12 18 12 30 0 4-3 6-7 6H14z', '#cfd8e3'), F('M14 30h6v13a2.5 2.5 0 0 1-5 0z', CHOC)],
  chopsticks: [P('M14 6l16 36M24 4l14 34', { s: CHOC, w: 2.6 }), P('M30 42l3 3M38 38l3 3', { s: GOLD })],
  ladle: [C(17, 15, 8, { f: '#cfd8e3' }), C(17, 15, 5, { f: '#e8eef5' }), P('M23 20L40 38', { s: STEEL, w: 3 })],
  spatula: [F('M12 6h16v14H12z', STEEL), P('M17 10v6M23 10v6'), P('M20 20v22', { s: CHOC, w: 3 })],
  belan: [
    F('M8 20h32a5 5 0 0 1 0 10H8a5 5 0 0 1 0-10', '#d9a86c'), P('M3 25h5M40 25h5', { s: CHOC, w: 3 }), E(24, 40, 17, 3.4, { f: '#c99a63' }),
  ],
  tawa: [C(22, 24, 15, { f: '#3c3c44' }), C(22, 24, 10.5, { f: '#55555f', s: '#55555f' }), P('M35 16l9-8', { w: 3.4 })],
  kadhai: [
    F('M8 18h32a16 14 0 0 1-32 0z', '#3c3c44'), P('M8 18c-3.5 0-5-2.5-4-5M40 18c3.5 0 5-2.5 4-5'), P('M17 36h14'),
    E(24, 18, 9, 2, { f: '#6a6a75', s: '#6a6a75' }),
  ],
  cooker: [
    F('M12 20h24v16a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6z', '#cfd8e3'), F('M10 14h28v6H10z', STEEL),
    P('M24 14V8M21 8h6', { w: 2.4 }), P('M12 24H6M36 24h6', { w: 3 }),
  ],
  kettle: [
    F('M14 20h20l3 16a5 5 0 0 1-5 5H16a5 5 0 0 1-5-5z', '#cfd8e3'), P('M11 24L4 16l4-2 4 6'), P('M16 20a8 8 0 0 1 16 0'),
    C(24, 17, 3, { f: STEEL }), ST('M24 8c-1.5-2 1.5-3 0-5'),
  ],
  jug: [
    F('M16 10h16l2 30a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4z', '#dceefb'), P('M15.5 20h17l1 16H16.5z', { f: '#a8d4f0', s: '#a8d4f0' }),
    P('M32 14c5 2 5 10 0 13'),
  ],
  squeezeBottle: [F('M18 18h12v22a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4z', RED), F('M21 8l3-4 3 4v6h-6z', GOLD), E(24, 31, 5, 7, { f: WHITE })],
  iceCube: [F('M10 16l12-4 4 10-12 4z', '#dceefb'), F('M24 26l13-3 3 11-13 3z', '#cfe6fa'), P('M14 19l6-1.5M28 29l5-1', { s: WHITE, w: 2.2 })],
  strawProp: [P('M18 44L26 14l10-6', { s: PINK, w: 3.2 }), C(36, 8, 1.6, { f: PINK, s: PINK })],
  umbrellaProp: [
    F('M6 22a18 12 0 0 1 36 0c-3-2.5-6-2.5-9 0-3-2.5-6-2.5-9 0-3-2.5-6-2.5-9 0-3-2.5-6-2.5-9 0', PINK), P('M24 10v26a4 4 0 0 1-8 0', { s: CHOC, w: 2.4 }),
  ],
  coffeeBeans: [
    E(17, 18, 6, 8, { f: CHOC }), P('M17 11c-2.5 4 2.5 8 0 14', { s: '#4a2c10' }),
    E(30, 26, 6, 8, { f: '#96622f' }), P('M30 19c-2.5 4 2.5 8 0 14', { s: CHOC }),
    E(19, 33, 5, 7, { f: BROWN }), P('M19 27c-2 3.5 2 7 0 12', { s: CHOC }),
  ],
  plateStack: [E(24, 16, 16, 4, { f: WHITE }), E(24, 25, 16, 4, { f: '#f1e8d8' }), E(24, 34, 16, 4, { f: WHITE }), P('M10 42h28')],
  katori: [
    F('M12 20h24a12 10 0 0 1-24 0z', GOLD), E(24, 20, 12, 2.6, { f: SAFFRON }),
    C(20, 19, 1.1, { f: GREEN, s: GREEN }), C(27, 20, 1.1, { f: GREEN, s: GREEN }),
  ],
  basketProp: [
    F('M8 20h32l-3.5 18a4 4 0 0 1-4 3.4H15.5A4 4 0 0 1 11.5 38z', '#d9a86c'), P('M10 27h28M12 34h24M18 20l2 20M30 20l-2 20', { s: BROWN }),
    P('M6 20h36', { s: BROWN, w: 3 }), F('M14 20a10 6 0 0 1 20 0', '#eec27f'),
  ],
  coal: [
    F('M10 36l4-8 8 2-2 8z', '#3c3c44'), F('M22 38l3-10 9 1-1 9z', '#2e2e35'), F('M33 37l2-7 6 2-1 6z', '#3c3c44'),
    C(18, 33, 2, { f: SAFFRON, s: SAFFRON }), C(28, 34, 1.8, { f: RED, s: RED }), C(36, 35, 1.4, { f: GOLD, s: GOLD }),
    P('M16 22c-1-2 1-3 0-5M28 20c-1-2 1-3 0-5M37 24c-1-2 1-3 0-4', { s: SAFFRON }),
  ],
  clockProp: [
    C(24, 24, 15, { f: WHITE }), P('M24 13v3M24 32v3M13 24h3M32 24h3'), P('M24 24V16M24 24l6 3', { s: RED, w: 2.4 }), C(24, 24, 1.8, { f: INK }),
  ],
  snowflake: [P('M24 8v32M10 16l28 16M38 16L10 32M24 8l-4 5M24 8l4 5M24 40l-4-5M24 40l4-5', { s: '#7fb6d9', w: 2.2 })],
  drop: [F('M24 6c6 8 10 13.5 10 20a10 9 0 0 1-20 0c0-6.5 4-12 10-20', '#a8d4f0'), P('M19 27c-1 3.5.5 6 3 7', { s: WHITE, w: 2.4 })],
  rose: [
    F('M24 8c7 0 12 5 12 12 0 8-6 13-12 13S12 28 12 20c0-7 5-12 12-12', '#e0566e'),
    P('M24 14a7 7 0 1 1-7 7 5 5 0 1 0 5-5 3.4 3.4 0 1 1-3.4 3.4', { s: '#a52a3a', w: 2.2 }),
    P('M24 33v10', { s: GREEN }), F('M24 38c-5 0-8-3-9-7 5 0 8 3 9 7', GREEN),
  ],
  vark: [F('M12 12h24v24H12z', '#d7dee8'), P('M17 30L30 17M22 33l9-9', { s: WHITE, w: 2.4 }), F('M36 12l-6 6h6z', WHITE)],
  whisk: [F('M21 4h6v10h-6z', STEEL), P('M21 14c-6 6-7 16-3 24 1.5 5 4.5 6 6 6s4.5-1 6-6c4-8 3-18-3-24M24 14v28', { s: STEEL })],
  strainer: [
    F('M8 16a12 10 0 0 0 24 0z', '#e8eef5'),
    C(15, 20, 0.9, { f: STEEL, s: STEEL }), C(21, 22, 0.9, { f: STEEL, s: STEEL }), C(27, 20, 0.9, { f: STEEL, s: STEEL }),
    P('M32 14l12-6', { s: STEEL, w: 3 }),
  ],
  mortar: [F('M10 24h28a14 12 0 0 1-28 0z', '#8d99ae'), E(24, 24, 14, 3, { f: '#cfd8e3' }), P('M32 6l6 12', { s: BROWN, w: 4 }), P('M16 40h16')],
  cloche: [
    F('M8 34a16 13 0 0 1 32 0z', '#cfd8e3'), C(24, 19, 2.6, { f: GOLD }), P('M5 38h38'), P('M15 28a11 9 0 0 1 5-6', { s: WHITE, w: 2.4 }),
  ],
  tongs: [P('M14 6l6 30a4 4 0 0 0 8 0l6-30M14 6a4 4 0 0 1 8 0M26 6a4 4 0 0 1 8 0', { s: STEEL, w: 2.4 }), P('M19 32h4M25 32h4', { s: STEEL })],
  candle: [
    E(24, 40, 11, 3, { f: GOLD }), P('M24 40v-4'), F('M20 18h8v18h-8z', CREAM),
    F('M24 6c2 3 2.5 5 0 8-2.5-3-2-5 0-8', SAFFRON), P('M24 14v4'),
  ],
  waterGlass: [
    F('M15 8h18l-2 32a3 3 0 0 1-3 2.6H20A3 3 0 0 1 17 40z', '#eaf6fd'), P('M16.5 18h15l-1.4 19H17.9z', { f: '#a8d4f0', s: '#a8d4f0' }),
    C(21, 28, 1.2, { f: WHITE, s: WHITE }), C(26, 32, 1, { f: WHITE, s: WHITE }),
  ],
  sauceBoat: [F('M10 22c8 8 20 10 28 2l2 6c-10 8-24 6-32-2z', WHITE), P('M10 22l-4-4 6 1M40 24c4 1 4 7-1 8M16 36h18')],
  boiledEgg: [
    F('M24 42C15 42 10 34 12 24c1.5-8 6-14 12-14s10.5 6 12 14c2 10-3 18-12 18', WHITE), C(24, 27, 6.5, { f: GOLD }),
  ],
  sugarBowl: [F('M12 24h24a12 10 0 0 1-24 0z', WHITE), F('M17 12h9v9h-9z', '#fdfdf5'), F('M25 9h9v9h-9z', WHITE)],
  saltShaker: [F('M17 16h14v24a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4z', '#eef3f8'), F('M16 8h16v8H16z', STEEL), C(21, 12, 0.9, { f: INK, s: INK }), C(27, 12, 0.9, { f: INK, s: INK })],
  deg: [
    F('M10 18h28l-2 20a6 6 0 0 1-6 5H18a6 6 0 0 1-6-5z', '#b06a35'), F('M8 12h32v6H8z', BROWN),
    C(24, 9, 2.2, { f: CHOC }), P('M10 22H5M38 22h5'),
  ],
  wrap: [
    F('M8 32L30 10a6 6 0 0 1 8 8L16 40a6 6 0 0 1-8-8', '#eec27f'), E(34, 14, 5.5, 4, { f: '#f8e3b0' }),
    C(34, 14, 1.6, { f: RED, s: RED }), C(31.5, 16.5, 1.3, { f: GREEN, s: GREEN }), P('M13 27l14-14', { s: CHOC }),
  ],
  donut: [
    C(24, 24, 15, { f: '#e8a25e' }), F('M9.5 22a15 15 0 0 1 29 0c-2 3-5 1-7 3s-4 4-7 2-3.5-2-6 1-2.5-1-5-3.5-3.5-5', PINK),
    C(24, 24, 5, { f: WHITE }), P('M16 15l3 1M28 12.5l3 1M33 19l3 1', { s: GREEN, w: 2 }), P('M20 11.5l3 1', { s: '#1d4ed8', w: 2 }),
  ],
  cupcake: [
    F('M13 24h22l-3 16a3 3 0 0 1-3 2.4H19A3 3 0 0 1 16 40z', '#e58bb1'), P('M18 26l1.5 12M24 26v13M30 26l-1.5 12', { s: '#c95d8c' }),
    F('M11 24c-2-5 2-9 6-9-1-4 3-7 7-7s8 3 7 7c4 0 8 4 6 9z', CREAM), C(24, 6, 2.4, { f: RED }),
  ],
  cookies: [
    C(18, 26, 11, { f: '#d9a86c' }), C(31, 20, 10, { f: '#c99a63' }),
    C(15, 23, 1.6, { f: CHOC, s: CHOC }), C(21, 29, 1.6, { f: CHOC, s: CHOC }), C(29, 17, 1.5, { f: CHOC, s: CHOC }),
    C(34, 23, 1.5, { f: CHOC, s: CHOC }), C(27, 33, 1.5, { f: CHOC, s: CHOC }),
  ],
  chocolateBar: [
    F('M14 8h20v32H14z', CHOC), P('M14 18h20M14 28h20M24 8v32', { s: '#4a2c10' }), F('M14 34h20v6H14z', RED),
  ],
  popcorn: [
    C(16, 15, 4, { f: CREAM }), C(24, 12, 4.6, { f: '#fff3d6' }), C(32, 15, 4, { f: CREAM }),
    F('M13 18h22l-2.5 22a3 3 0 0 1-3 2.6h-11A3 3 0 0 1 15.5 40z', WHITE), P('M19 19l1.5 21M29 19l-1.5 21', { s: RED, w: 3 }),
  ],
  falooda: [
    F('M14 10h20l-2.2 30a3 3 0 0 1-3 2.6H19.2A3 3 0 0 1 16.2 40z', '#fdeef7'), P('M15.5 20h17M16.3 29h15.4', { s: PINK, w: 3 }),
    F('M19 3h10l-1 9H20z', CREAM), C(20, 34, 1, { f: INK, s: INK }), C(27, 36, 1, { f: INK, s: INK }), P('M28 12L34 3', { s: RED, w: 2.6 }),
  ],
  gola: [
    P('M24 30v13', { s: CHOC, w: 2.6 }), F('M13 28a11 13 0 0 1 22 0z', '#f2a7bb'),
    P('M17 20c2 3-1 5 1 7M24 17c2 3-1 5 1 7M31 20c2 3-1 5 1 7', { s: RED, w: 2 }), P('M29 12l6-7', { s: GREEN, w: 2.4 }),
  ],
  vada: [
    C(17, 26, 8, { f: '#d98a3c' }), C(17, 26, 2.8, { f: '#b96a24', s: '#b96a24' }),
    C(30, 20, 6.5, { f: '#e09a4a' }), C(30, 20, 2.2, { f: '#b96a24', s: '#b96a24' }),
    F('M26 34h16a8 7 0 0 1-16 0z', WHITE), E(34, 34, 8, 1.8, { f: SAFFRON }),
  ],
  uttapam: [
    C(24, 25, 16, { f: '#3c3c44' }), C(24, 25, 12.5, { f: '#f3d9a4' }),
    C(19, 21, 1.5, { f: RED, s: RED }), C(27, 19, 1.5, { f: GREEN, s: GREEN }), C(24, 28, 1.5, { f: SAFFRON, s: SAFFRON }), C(29, 26, 1.3, { f: RED, s: RED }),
    P('M38 15l7-6', { w: 3.2 }),
  ],
  sevBowl: [
    F('M8 24h32a16 12 0 0 1-32 0z', WHITE),
    P('M13 24c1-3 4-3 5 0M19 24c1-3 4-3 5 0M25 24c1-3 4-3 5 0M31 24c1-3 3-3 4 0M16 21c1-3 4-3 5 0M24 21c1-3 4-3 5 0', { s: GOLD, w: 2.4 }),
    C(24, 17, 2.2, { f: RED }),
  ],
  pakora: [
    E(24, 36, 16, 4, { f: WHITE }),
    F('M13 30c-2-4 2-8 6-7 3 1 3 5 1 8-3 2-6 1-7-1', '#d98a3c'), F('M24 32c-2-5 3-9 7-7 3 1 3 6 0 9-3 2-7 1-7-2', '#c97e2e'),
    F('M33 29c-1-4 3-7 6-5 2.5 1.5 2.5 5 0 7-2.5 2-6 1-6-2', '#d98a3c'), C(38, 37, 3.4, { f: GREEN }),
  ],
  kebabPlate: [
    E(24, 33, 17, 5, { f: WHITE }), F('M13 28l10-6 3 4-10 6z', '#b45a32'), F('M24 30l10-6 3 4-10 6z', '#a34e2a'),
    C(33, 22, 3.6), C(37, 26, 3), F('M12 20a6 6 0 0 1 8 5z', '#f7e08a'),
  ],
  onionRings: [
    C(19, 20, 7, { s: GOLD, w: 2.6 }), C(19, 20, 3.8, { s: GOLD, w: 2.2 }), C(32, 29, 6, { s: GOLD, w: 2.6 }), C(32, 29, 3, { s: GOLD, w: 2.2 }),
    E(24, 41, 16, 3.2, { f: WHITE }),
  ],
  garlicBread: [
    F('M10 26a9 7 0 0 1 18 0v8a9 7 0 0 1-18 0z', '#eec27f'), F('M22 18a9 7 0 0 1 18 0v8a9 7 0 0 1-18 0z', '#f3d9a4'),
    C(17, 27, 1, { f: GREEN, s: GREEN }), C(30, 19, 1, { f: GREEN, s: GREEN }), C(24, 29, 1, { f: GREEN, s: GREEN }),
  ],
  waffle: [
    F('M11 11h26v26H11z', '#e8b96a'), P('M19.5 11v26M28.5 11v26M11 19.5h26M11 28.5h26', { s: '#c98f3d' }),
    F('M18 8c4 2 8 2 12 0l-1 6c-3-1.5-7-1.5-10 0z', CHOC), F('M21 3.5h8V9h-8z', '#ffd94d'),
  ],
  pancake: [
    E(24, 36, 14, 3.6, { f: '#eec27f' }), E(24, 29, 14, 3.6, { f: '#f3d9a4' }), E(24, 22, 13, 3.4, { f: '#eec27f' }),
    P('M13 20c3 2 5-1 8 1s6 2 9 0 4-1.5 7 1', { s: CHOC, w: 2.4 }), F('M20 12h9v6h-9z', '#ffd94d'),
  ],
  custard: [
    E(24, 38, 13, 3, { f: WHITE }), F('M15 20h18l-2 14H17z', '#f2c230'), F('M15 20a9 4 0 0 1 18 0l-.5 3h-17z', CHOC),
    P('M19 23c0 3-1 4 0 7', { s: CHOC }),
  ],
  rasmalai: [
    F('M9 24h30a15 11 0 0 1-30 0z', WHITE), E(24, 24, 15, 3, { f: '#fdf6e0' }),
    C(18, 23, 3.6, { f: CREAM }), C(28, 22, 3.8, { f: CREAM }), C(21, 20, 1.1, { f: GREEN, s: GREEN }), C(30, 25, 1.1, { f: GREEN, s: GREEN }),
  ],
  jamun: [
    F('M10 26h28a14 10 0 0 1-28 0z', WHITE), C(18, 22, 4.6, { f: '#6e3b1e' }), C(27, 20, 4.8, { f: '#7a4526' }), C(31, 25, 4.2, { f: '#6e3b1e' }),
    C(25.5, 18, 1.2, { f: '#c98f5f', s: '#c98f5f' }), F('M24 12c-2-3-1-6 2-7 2 2 1.5 5-1 7', GREEN),
  ],
  laddu: [
    E(24, 37, 15, 3.6, { f: WHITE }), C(17, 29, 5.4, { f: SAFFRON }), C(27, 27, 5.8, { f: '#e8930c' }), C(23, 33, 5.2, { f: SAFFRON }),
    C(15, 27, 0.9, { f: '#c96a12', s: '#c96a12' }), C(28, 25, 0.9, { f: '#c96a12', s: '#c96a12' }), C(27, 21.5, 1.4, { f: '#75507c', s: '#75507c' }),
  ],
  barfi: [
    E(24, 37, 15, 3.6, { f: WHITE }), F('M16 18l7 7-7 7-7-7z', CREAM), F('M27 16l7 7-7 7-7-7z', '#fff3d6'), F('M21 27l7 7-7 7-7-7z', CREAM),
    P('M12.5 21.5l7 7M23.5 19.5l7 7', { s: '#d7dee8', w: 2 }),
  ],
  candy: [
    F('M18 21l-8-4 2 7-2 7z', PINK), F('M30 21l8-4-2 7 2 7z', PINK), F('M18 18h12v12H18z', PINK), P('M21 21l4 4', { s: WHITE, w: 2.2 }),
  ],
  lollipop: [P('M24 26v18', { s: WHITE, w: 3 }), C(24, 17, 10, { f: PINK }), P('M24 17a4 4 0 1 1 4-4 6.5 6.5 0 1 0-6.5 6.5', { s: WHITE, w: 2.2 })],
  fruitBowl: [
    F('M7 25h34a17 12 0 0 1-34 0z', '#dceefb'), C(15, 21, 4.4, { f: SAFFRON }), C(24, 18, 4.8, { f: RED }), C(33, 21, 4.4, { f: GREEN }),
    P('M12 16c4-4 10-5 15-3', { s: GOLD, w: 2.6 }), F('M26 11c0-4 3-6 6-6 0 4-2.5 6-6 6', GREEN),
  ],
  dahiBowl: [
    F('M9 25h30a15 11 0 0 1-30 0z', WHITE), E(24, 25, 15, 3.2, { f: '#fdfdf5' }),
    C(19, 24, 3.8, { f: '#e8b96a' }), C(28, 23, 3.8, { f: '#e8b96a' }),
    P('M15 20c2-2 4 0 6 0M24 19c2-2 4 0 6 0', { s: GOLD, w: 2 }), C(22, 21, 0.9, { f: RED, s: RED }), C(30, 26, 0.9, { f: RED, s: RED }),
  ],
  bhelCone: [
    F('M14 14h20l-10 26z', '#e8eef5'), P('M12 14h24', { s: STEEL }), F('M15 14c1-4 5-6 9-6s8 2 9 6', GOLD),
    P('M17 9c1.5-2 3.5-2 5 0M24 8c1.5-2 3.5-2 5 0', { s: SAFFRON, w: 2 }), C(21, 11, 1.1, { f: '#d9a7c7', s: '#d9a7c7' }),
  ],
  sodaGlass: [
    F('M15 8h18l-2 32a3 3 0 0 1-3 2.6H20A3 3 0 0 1 17 40z', '#eaf6fd'), F('M16.5 16h15l-1.6 23H18.1z', '#f2a7bb'),
    C(21, 24, 1.3, { f: WHITE, s: WHITE }), C(26, 30, 1.1, { f: WHITE, s: WHITE }), C(23, 35, 1.2, { f: WHITE, s: WHITE }),
    P('M27 14L33 3', { s: GREEN, w: 2.6 }), C(34, 10, 4, { f: '#f7e08a' }),
  ],
  steam: [P('M14 38c-3-4 3-6 0-10s3-6 0-10M24 40c-3-4 3-6 0-10s3-6 0-10M34 38c-3-4 3-6 0-10s3-6 0-10', { s: STEEL, w: 2.6 })],
};

export const DOODLE_COUNT = Object.keys(DOODLE_ART).length;

/** Ek doodle element ko SVG markup me badlo. mono rang diya to saari
 * rekhaein usi ek rang ki ho jati hain (pattern ke liye). */
function elSvg(el: DoodleEl, mono?: string): string {
  const stroke = mono ?? el.s ?? INK;
  const fill = mono ? 'none' : el.f ?? 'none';
  const w = el.w ?? 2;
  const attrs = `fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
  if (el.d) return `<path d="${el.d}" ${attrs}/>`;
  if (el.c) return `<circle cx="${el.c[0]}" cy="${el.c[1]}" r="${el.c[2]}" ${attrs}/>`;
  if (el.e) return `<ellipse cx="${el.e[0]}" cy="${el.e[1]}" rx="${el.e[2]}" ry="${el.e[3]}" ${attrs}/>`;
  return '';
}

/** Taiyaar SVG string (print/HTML ke liye). */
export function doodleSvg(name: DoodleName, opts?: { size?: number; opacity?: number; mono?: string }): string {
  const size = opts?.size ?? 24;
  const inner = DOODLE_ART[name].map((el) => elSvg(el, opts?.mono)).join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" opacity="${opts?.opacity ?? 1}" aria-hidden="true">${inner}</svg>`;
}

/* ---------------- Kaun sa doodle kis dish ke paas ---------------- */

/** Naam ke shabdon se dish ka apna doodle — pehla match jeet-ta hai. */
const DISH_DOODLE_RULES: [RegExp, DoodleName][] = [
  [/golgapp|pani puri|paani puri/, 'golgappa'],
  [/samosa|kachori/, 'samosa'],
  [/jalebi/, 'jalebi'],
  [/kulfi/, 'kulfiStick'],
  [/fire paan/, 'flame'],
  [/paan/, 'paan'],
  [/biryani|pulao|khichdi/, 'handi'],
  [/dosa|uttapam/, 'dosa'],
  [/idli/, 'idli'],
  [/momos|momo|wonton|dim ?sum/, 'momos'],
  [/spring roll/, 'springRoll'],
  [/fries|french fries/, 'fries'],
  [/pizza/, 'pizza'],
  [/pasta|lasagna|spaghetti|risotto|bruschetta/, 'pasta'],
  [/noodle|hakka|manchurian|chopsuey|chowmein|fried rice/, 'noodles'],
  [/soup|shorba|rasam/, 'soupBowl'],
  [/salad/, 'salad'],
  [/raita|chaas|buttermilk/, 'raita'],
  [/thali/, 'thali'],
  [/tandoori chicken|tandoori raan|roast/, 'roastChicken'],
  [/prawn|shrimp/, 'prawn'],
  [/fish|pomfret|squid|crab|seafood/, 'fish'],
  [/seekh|kebab|tikka|chaap/, 'seekh'],
  [/chai|tea/, 'kulhad'],
  [/shake|cold coffee|frappe/, 'shake'],
  [/coffee|espresso|latte|cappuccino|mocha/, 'cup'],
  [/lassi/, 'lassi'],
  [/juice/, 'juiceGlass'],
  [/mojito|mocktail|cooler|punch|lagoon|virgin mary|shikanji|jaljeera|aam panna|soda|lemonade/, 'cocktail'],
  [/lemon|lime/, 'lemon'],
  [/butter chicken|curry|masala|kadhai|handi|rogan|nihari|vindaloo|chettinad|kolhapuri|saagwala|do pyaza|bhuna|rara|lababdar|korma|makhani|dal |daal|paneer.*masala|kofta|baingan|bhindi|rajma|chole|sarson|gatte|laal maas|moilee/, 'curryBowl'],
  [/chicken|murgh|tangri|mutton|gosht|keema|egg curry|anda|wings|chops|bataer|quail/, 'tangri'],
  [/paneer/, 'paneer'],
  [/mushroom|khumb/, 'mushroom'],
  [/corn|makai|makki/, 'corn'],
  [/egg|anda|omelette/, 'egg'],
  [/naan/, 'naan'],
  [/roti|paratha|kulcha|bread|papad/, 'rotiStack'],
  [/papad/, 'papad'],
  [/cheese/, 'cheese'],
  [/burger/, 'burger'],
  [/sandwich/, 'sandwich'],
  [/sundae|banana split|cassata/, 'sundae'],
  [/ice ?cream|sorbet|gelato/, 'cone'],
  [/brownie/, 'brownie'],
  [/cake|pastry|cheesecake|tiramisu|velvet/, 'cake'],
  [/gulab jamun|rasmalai|halwa|shrikhand|phirni|basundi|rabri|shahi tukda|malpua|mithaas|dessert|fruit cream/, 'mithaas'],
];

export interface DoodleItemLike {
  name?: string; category?: string; spiceLevel?: number; foodType?: string;
}

/** Dish ka mukhya doodle: naam → category → plate. */
export function dishDoodleFor(item: DoodleItemLike): DoodleName {
  const n = (item.name || '').toLowerCase();
  for (const [re, d] of DISH_DOODLE_RULES) if (re.test(n)) return d;
  return categoryDoodle(item.category);
}

const CATEGORY_DOODLES: [RegExp, DoodleName][] = [
  [/soup|shorba/, 'soupBowl'],
  [/chaat/, 'golgappa'],
  [/tandoor/, 'flame'],
  [/seafood|fish|prawn/, 'fish'],
  [/chinese|noodle/, 'noodles'],
  [/italian|pizza|pasta/, 'pizza'],
  [/continental|sizzler/, 'sparkle'],
  [/south|dosa/, 'dosa'],
  [/bread|naan|roti|papad/, 'wheat'],
  [/biryani|rice/, 'handi'],
  [/kulfi/, 'kulfiStick'],
  [/ice ?cream|sundae/, 'cone'],
  [/paan/, 'paan'],
  [/chai|tea/, 'kulhad'],
  [/coffee/, 'cup'],
  [/mocktail|juice|shake|lassi|beverage|cooler|smoothie|drink/, 'cocktail'],
  [/dessert|sweet|pastry|halwa/, 'mithaas'],
  [/salad|raita/, 'salad'],
  [/starter|kebab|tikka/, 'seekh'],
  [/main|curry|masala/, 'curryBowl'],
];

/** Category ka mukhya doodle. */
export function categoryDoodle(category?: string): DoodleName {
  if (!category) return 'plate';
  const c = category.toLowerCase();
  if (/starter|kebab|tikka/.test(c) && !/non/.test(c)) return 'paneer';
  for (const [re, d] of CATEGORY_DOODLES) if (re.test(c)) return d;
  return 'plate';
}

/** Item ke aas-paas tairne wale doodles — pehla dish ka apna, phir
 * mirch/veg jaise prasangik, phir category ka. */
export function itemDoodles(item: DoodleItemLike): DoodleName[] {
  const out: DoodleName[] = [];
  const push = (d: DoodleName) => { if (!out.includes(d)) out.push(d); };
  push(dishDoodleFor(item));
  if ((item.spiceLevel ?? 0) >= 2 || /mirchi|chilli|angara|peri peri|spicy/i.test(item.name || '')) push('chili');
  if (item.foodType === 'veg') push('leaf');
  push(categoryDoodle(item.category));
  push('sparkle');
  return out.slice(0, 3);
}

/* ---------------- Doodle tile ke rang ---------------- */

export const TILE_THEMES: { bg: string; ink: string }[] = [
  { bg: '#fdeeda', ink: '#b45309' },
  { bg: '#e7f6e3', ink: '#15803d' },
  { bg: '#fde8e8', ink: '#b91c1c' },
  { bg: '#e8f0fe', ink: '#1d4ed8' },
  { bg: '#f6e8fd', ink: '#7e22ce' },
  { bg: '#fdf3d8', ink: '#a16207' },
  { bg: '#e2f5f0', ink: '#0f766e' },
  { bg: '#fdeef7', ink: '#be185d' },
];

/** Naam se pakka (deterministic) tile rang. */
export function tileTheme(seed: string): { bg: string; ink: string } {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TILE_THEMES[h % TILE_THEMES.length];
}

/* ---------------- WhatsApp-style doodle pattern ---------------- */

const PATTERN_PLACEMENTS: [DoodleName, number, number, number, number][] = [
  // [doodle, x, y, rotate, scale] — 260x260 tile me bikhre hue
  ['tangri', 18, 14, -12, 0.62], ['cone', 108, 6, 8, 0.58], ['cup', 196, 20, -6, 0.6],
  ['pizza', 58, 74, 10, 0.6], ['fish', 152, 84, -8, 0.62], ['kulhad', 224, 96, 12, 0.55],
  ['wheat', 8, 132, -14, 0.58], ['handi', 92, 140, 6, 0.64], ['cocktail', 178, 152, -10, 0.58],
  ['leaf', 36, 200, 14, 0.55], ['samosa', 128, 208, -8, 0.6], ['paan', 214, 196, 8, 0.58],
  ['star', 84, 44, 0, 0.4], ['chili', 240, 44, 18, 0.5], ['lemon', 66, 238, -10, 0.5],
  ['heart', 168, 238, 6, 0.42], ['flame', 246, 150, 0, 0.48], ['sparkle', 20, 88, 0, 0.4],
];

let patternCache = new Map<string, string>();

/** Poori background ke liye halka doodle pattern (data URI).
 * WhatsApp chat wall jaisa: chhote doodle tile me dohraate hue,
 * itne halke ki text padhne me zero rukawat. */
export function doodlePatternDataUri(color: string, opacity = 0.07): string {
  const key = `${color}|${opacity}`;
  const hit = patternCache.get(key);
  if (hit) return hit;
  const groups = PATTERN_PLACEMENTS.map(([name, x, y, rot, sc]) => {
    const inner = DOODLE_ART[name].map((el) => elSvg(el, color)).join('');
    return `<g transform="translate(${x} ${y}) rotate(${rot} 24 24) scale(${sc})" opacity="${opacity}">${inner}</g>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="260" viewBox="0 0 260 260">${groups}</svg>`;
  const uri = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  patternCache.set(key, uri);
  return uri;
}

/* ---------------- Composition engine — har item ki apni rachna ---------------- */

/** Naam ke shabdon se saaman (ingredient) props. */
const INGREDIENT_RULES: [RegExp, DoodleName][] = [
  [/butter|makkhan/, 'butter'],
  [/paneer/, 'paneer'],
  [/cheese/, 'cheese'],
  [/chocolate|brownie|cocoa/, 'chocolateBar'],
  [/coffee|espresso|latte|cappuccino|mocha/, 'coffeeBeans'],
  [/adrak|ginger/, 'ginger'],
  [/lehsun|garlic/, 'garlic'],
  [/tamatar|tomato/, 'tomato'],
  [/pyaaz|onion/, 'onion'],
  [/pudina|mint/, 'mintSprig'],
  [/dhaniya|coriander/, 'coriander'],
  [/gajar|carrot/, 'carrot'],
  [/aloo|potato/, 'potato'],
  [/matar|peas/, 'peas'],
  [/shimla|capsicum|bell pepper/, 'capsicum'],
  [/kheera|cucumber/, 'cucumber'],
  [/broccoli/, 'broccoli'],
  [/aam|mango/, 'mango'],
  [/kela|banana/, 'banana'],
  [/strawberry/, 'strawberry'],
  [/angoor|grape/, 'grapes'],
  [/santra|orange/, 'orangeFruit'],
  [/nariyal|coconut/, 'coconut'],
  [/badam|almond|kaju|cashew/, 'almond'],
  [/elaichi|cardamom/, 'cardamom'],
  [/dalchini|cinnamon/, 'cinnamon'],
  [/haldi|turmeric/, 'turmericBowl'],
  [/jeera|cumin/, 'seedsBowl'],
  [/shahad|honey/, 'honeyJar'],
  [/doodh|milk|cream|malai/, 'milkBottle'],
  [/achaar|pickle/, 'pickleJar'],
  [/palak|spinach|saag/, 'palak'],
  [/bhindi|okra/, 'bhindi'],
  [/baingan|brinjal/, 'baingan'],
  [/anar|pomegranate/, 'anar'],
  [/imli|tamarind/, 'imli'],
  [/kishmish|raisin/, 'raisins'],
  [/nimbu|lemon|lime/, 'lemon'],
  [/mirchi|chilli/, 'chili'],
  [/anda|egg/, 'boiledEgg'],
  [/mushroom|khumb/, 'mushroom'],
  [/makai|corn/, 'corn'],
  [/gulab|rose/, 'rose'],
  [/baraf|ice|frozen/, 'iceCube'],
  [/vark|silver/, 'vark'],
];

const HOT_CATEGORY = /main|tandoor|chinese|south|soup|biryani|starter|continental|italian|rice/i;
const DECOS: DoodleName[] = ['sparkle', 'star', 'heart', 'drop'];

function nameHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export interface ItemComposition {
  main: DoodleName;
  props: DoodleName[];
  deco: DoodleName;
  /** 0-3 — props ki vyavastha (scene ka andaaz), naam se pakki. */
  variant: number;
  theme: number;
  /** Scene ka aina-paltaa (mirror) roop — naam se pakka. */
  flip: boolean;
}

/** Ek item ke liye alag doodle rachna: mukhya dish doodle + uske
 * saaman wale side props + bhaap/mirch (haalat ke hisaab se) + sajawat.
 * Naam se deterministic — har item ki rachna har baar waisi hi, aur
 * props+vyavastha ke sangrah se dusri rachnaon se alag. */
export function itemComposition(item: DoodleItemLike): ItemComposition {
  const n = (item.name || '').toLowerCase();
  const main = dishDoodleFor(item);
  const props: DoodleName[] = [];
  const push = (d: DoodleName) => { if (d !== main && !props.includes(d)) props.push(d); };
  for (const [re, d] of INGREDIENT_RULES) if (re.test(n)) push(d);
  if ((item.spiceLevel ?? 0) >= 1) push('chili');
  if (HOT_CATEGORY.test(item.category || '') || /soup|curry|masala|biryani|dosa|noodle/i.test(n)) push('steam');
  if (/tandoor|grill|sizzler/i.test(item.category || '') || /tandoor|tikka|kebab/i.test(n)) push('coal');
  const h = nameHash(item.name || item.category || 'item');
  const kept = props.slice(0, 3);
  // Props ka kram bhi naam se badle — scene ka andaaz aur alag hota hai.
  const rot = kept.length > 1 ? h % kept.length : 0;
  const ordered = [...kept.slice(rot), ...kept.slice(0, rot)];
  return {
    main,
    props: ordered,
    deco: DECOS[(h >>> 3) % DECOS.length],
    variant: h % 4,
    theme: (h >>> 5) % TILE_THEMES.length,
    flip: ((h >>> 7) % 2) === 1,
  };
}

/** Rachna ki pehchan — do items ki rachna kab barabar hai, ginne ke liye. */
export function compositionSignature(item: DoodleItemLike): string {
  const c = itemComposition(item);
  return `${c.main}|${c.props.join(',')}|${c.deco}|${c.variant}|${c.theme}|${c.flip ? 1 : 0}`;
}

/* ---------------- Sprite (defs + <use>) — halka rendering ---------------- */

/** Saari library ek baar defs me — phir har jagah sirf <use> ka chhota
 * reference. Print HTML aur React sprite dono isi se bante hain. */
export function doodleDefsString(): string {
  const groups = (Object.keys(DOODLE_ART) as DoodleName[])
    .map((name) => `<g id="dd-${name}">${DOODLE_ART[name].map((el) => elSvg(el)).join('')}</g>`)
    .join('');
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${groups}</defs></svg>`;
}

/** Sprite ke kisi doodle ka <use> wala chhota SVG string (print ke liye). */
export function doodleUseSvg(name: DoodleName, size = 20): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><use href="#dd-${name}"></use></svg>`;
}
