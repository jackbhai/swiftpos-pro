import { describe, it, expect } from 'vitest';
import { code128SVG, code128DataUri, CODE128_PATTERNS } from '../src/lib/barcode';
import { findSaleByInvoiceNo } from '../src/lib/customerInsights';

/*
 * Bill-scan bug (owner ne asal phone par pakda): bill ke neeche chhape
 * barcode (INV-00003) ko scan karne par bill nahi khulta tha.
 * Jad: lib/barcode.ts ki Code128 PATTERNS table garbled thi — sirf 103
 * entries (107 chahiye), index 43 se aage 64 pattern galat, aur Start-B
 * (104) / Stop (106) ke pattern gayab, isliye har barcode shuru/ant me
 * galat symbol ke saath bantaa tha aur koi asal scanner (ZXing se
 * parakha gaya) use decode hi nahi kar pata tha. Lookup hamesha sahi
 * tha — barcode khud nakli tha.
 *
 * Ye test ek INDEPENDENT decoder istemal karta hai jo canonical
 * bar-width table se bana hai (barcode.ts ke bit-pattern strings se
 * alag representation), taaki table dobara bigde to test pakad le.
 */

// Canonical Code128 bar-widths, symbol value 0..105 (stop alag se).
const WIDTHS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232',
];
const widthsToBits = (w: string): string => {
  let out = '';
  let bar = true;
  for (const d of w) { out += (bar ? '1' : '0').repeat(Number(d)); bar = !bar; }
  return out;
};
const REF_PATTERNS = [...WIDTHS.map(widthsToBits), widthsToBits('2331112')]; // + stop (106)
const REV = new Map(REF_PATTERNS.map((p, i) => [p, i]));

/** code128SVG ke kaale rects se module bit-string nikalo (quiet zone chhod kar). */
function svgToBits(svg: string, scale: number): string {
  const rects = [...svg.matchAll(/<rect x="([\d.]+)" y="0" width="([\d.]+)" height="[\d.]+" fill="(?!#ffffff)([^"]+)"/g)]
    .map((m) => ({ x: parseFloat(m[1]), w: parseFloat(m[2]) }));
  expect(rects.length).toBeGreaterThan(0);
  const totalModules = Math.round(Math.max(...rects.map((r) => r.x + r.w)) / scale) + 20; // + quiet dono taraf
  const mods = new Array<boolean>(totalModules + 40).fill(false);
  for (const r of rects) {
    const start = Math.round(r.x / scale);
    const count = Math.round(r.w / scale);
    for (let i = 0; i < count; i++) mods[start + i] = true;
  }
  const first = mods.indexOf(true);
  const last = mods.lastIndexOf(true);
  return mods.slice(first, last + 1).map((b) => (b ? '1' : '0')).join('');
}

/** Sakht Code128-B decoder: Start-B, data, checksum verify, Stop — sab pakka karke text deta hai. */
function decode128(bits: string): string {
  const chunks: string[] = [];
  let pos = 0;
  while (pos < bits.length - 13) { chunks.push(bits.slice(pos, pos + 11)); pos += 11; }
  expect(bits.slice(pos)).toBe(REF_PATTERNS[106]); // stop
  const vals = chunks.map((c) => {
    const v = REV.get(c);
    if (v === undefined) throw new Error('unknown symbol pattern: ' + c);
    return v;
  });
  expect(vals[0]).toBe(104); // Start B
  const data = vals.slice(1, -1);
  const check = vals[vals.length - 1];
  const expectCheck = [104, ...data].reduce((s, c, i) => s + (i === 0 ? c : c * i), 0) % 103;
  expect(check).toBe(expectCheck);
  return data.map((v) => String.fromCharCode(v + 32)).join('');
}

const decodeSvgBarcode = (value: string): string =>
  decode128(svgToBits(code128SVG(value, { scale: 2, showText: false }), 2));

describe('Code128 PATTERNS table integrity', () => {
  it('poori 107 entries, sab unique, sahi lambai aur 3-bar/3-space banawat', () => {
    expect(CODE128_PATTERNS.length).toBe(107);
    expect(new Set(CODE128_PATTERNS).size).toBe(107);
    CODE128_PATTERNS.forEach((p, i) => {
      expect(p.length).toBe(i === 106 ? 13 : 11);
      const runs = p.match(/1+|0+/g) ?? [];
      expect(runs.length).toBe(i === 106 ? 7 : 6);
      expect(p.startsWith('1')).toBe(true);
    });
    expect(CODE128_PATTERNS[104]).toBe('11010010000'); // Start B
    expect(CODE128_PATTERNS[106]).toBe('1100011101011'); // Stop
  });

  it('table reference widths-table se har value par milti hai', () => {
    expect(CODE128_PATTERNS).toEqual(REF_PATTERNS);
  });
});

describe('code128SVG asal scanner-jaisa decode hota hai', () => {
  it('owner wala case: INV-00003', () => {
    expect(decodeSvgBarcode('INV-00003')).toBe('INV-00003');
  });

  it('invoice numbers ka sweep (har checksum gharelu)', () => {
    for (let i = 1; i <= 300; i++) {
      const inv = 'INV-' + String(i).padStart(5, '0');
      expect(decodeSvgBarcode(inv)).toBe(inv);
    }
  });

  it('saare printable akshar aur aam codes', () => {
    for (let c = 32; c <= 126; c++) {
      const s = 'A' + String.fromCharCode(c) + 'Z';
      expect(decodeSvgBarcode(s)).toBe(s);
    }
    for (const s of ['HELLO WORLD', 'SKU-8901234', '8901030865420', 'A', '0', 'INV-98765'])
      expect(decodeSvgBarcode(s)).toBe(s);
  });
});

describe('poori bill-scan chain: chhapa barcode -> decode -> wahi bill', () => {
  const sales = [
    { id: 'sa_1', invoiceNo: 'INV-00001' },
    { id: 'sa_2', invoiceNo: 'INV-00003' },
    { id: 'sa_3', invoiceNo: 'INV-00010' },
  ];

  it('receipt barcode ki ASAL encoded value se wahi bill khulta hai (typed number nahi)', () => {
    for (const sale of sales) {
      // templates.ts bilkul yahi karta hai: code128DataUri(sale.invoiceNo)
      const uri = code128DataUri(sale.invoiceNo, { height: 34, scale: 1.3 });
      const svg = decodeURIComponent(uri.replace('data:image/svg+xml;utf8,', ''));
      const decoded = decode128(svgToBits(svg, 1.3));
      expect(decoded).toBe(sale.invoiceNo);
      // scanner yahi decoded string onScan ko deta hai -> Sales/POS lookup
      expect(findSaleByInvoiceNo(sales, decoded)?.id).toBe(sale.id);
    }
  });

  it('dusre bill ka barcode pehle bill ko nahi kholta (exact match barkarar)', () => {
    const decoded = decodeSvgBarcode('INV-00010');
    expect(findSaleByInvoiceNo(sales, decoded)?.invoiceNo).toBe('INV-00010');
  });

  it('alien barcode par imaandaar No-bill-found (undefined)', () => {
    const decoded = decodeSvgBarcode('INV-99999');
    expect(findSaleByInvoiceNo(sales, decoded)).toBeUndefined();
    expect(findSaleByInvoiceNo(sales, 'SOME-PRODUCT-123')).toBeUndefined();
  });
});
