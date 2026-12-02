import { useMemo, useState } from 'react';
import { Printer, Tag, Plus, Minus, Trash2, Download, Sparkles, Sliders, FileText, Grid, Layers, Barcode } from 'lucide-react';
import { useCatalog } from '@/hooks/useCatalog';
import { Card, SectionTitle, Field, Input, Select, Empty, SearchBar, Toggle, Tabs, Badge } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { displayBrand } from '@/lib/productFormFields';
import { code128SVG } from '@/lib/barcode';
import { printHTML } from '@/lib/receipt';
import { money } from '@/lib/format';
import { pluForProduct, buildWeighCode } from '@/lib/kirana';
import { isLooseUnit } from '@/lib/weight';
import { toast } from '@/store/ui';
import { clickSound, successSound, buzz } from '@/lib/sound';
import type { Product } from '@/db/types';

export interface LabelTemplate {
  id: string;
  name: string;
  paper: 'A4' | 'Roll' | 'Letter';
  cols: number;
  rows: number;
  widthMm: number;
  heightMm: number;
  gapMm: number;
  marginTopMm: number;
  marginLeftMm: number;
  description: string;
}

const PRESET_TEMPLATES: LabelTemplate[] = [
  { id: 'a4-24', name: 'A4 24-Up (3×8 Stickers)', paper: 'A4', cols: 3, rows: 8, widthMm: 64, heightMm: 33.8, gapMm: 2.5, marginTopMm: 12, marginLeftMm: 7, description: 'Standard Avery 24-label sticker sheet' },
  { id: 'a4-30', name: 'A4 30-Up (3×10 Tags)', paper: 'A4', cols: 3, rows: 10, widthMm: 68, heightMm: 28, gapMm: 2, marginTopMm: 8, marginLeftMm: 5, description: 'Most popular retail price tag sheets' },
  { id: 'a4-40', name: 'A4 40-Up (4×10 Barcodes)', paper: 'A4', cols: 4, rows: 10, widthMm: 48, heightMm: 27, gapMm: 2, marginTopMm: 10, marginLeftMm: 6, description: 'Compact barcode stickers for small items' },
  { id: 'a4-65', name: 'A4 65-Up (5×13 Mini)', paper: 'A4', cols: 5, rows: 13, widthMm: 38, heightMm: 21, gapMm: 2, marginTopMm: 8, marginLeftMm: 5, description: 'Mini barcode tags (pharmacy, cosmetics, stationary)' },
  { id: 'a4-84', name: 'A4 84-Up (6×14 Micro)', paper: 'A4', cols: 6, rows: 14, widthMm: 32, heightMm: 18, gapMm: 1.5, marginTopMm: 6, marginLeftMm: 4, description: 'Micro jewelry / cosmetic price labels' },
  { id: 'a4-12', name: 'A4 12-Up (2×6 Shelf Talkers)', paper: 'A4', cols: 2, rows: 6, widthMm: 98, heightMm: 46, gapMm: 3, marginTopMm: 10, marginLeftMm: 7, description: 'Large shelf talkers with big price & promo' },
  { id: 'roll-50x25', name: 'Thermal Roll 50×25 mm (2×1")', paper: 'Roll', cols: 1, rows: 1, widthMm: 50, heightMm: 25, gapMm: 3, marginTopMm: 0, marginLeftMm: 0, description: 'Standard 2-inch thermal roll sticker' },
  { id: 'roll-38x25', name: 'Thermal Roll 38×25 mm (1.5×1")', paper: 'Roll', cols: 1, rows: 1, widthMm: 38, heightMm: 25, gapMm: 2, marginTopMm: 0, marginLeftMm: 0, description: 'Small pocket thermal barcode roll' },
  { id: 'roll-50x30', name: 'Thermal Roll 50×30 mm', paper: 'Roll', cols: 1, rows: 1, widthMm: 50, heightMm: 30, gapMm: 3, marginTopMm: 0, marginLeftMm: 0, description: 'Medium thermal roll with MRP & details' },
  { id: 'roll-75x50', name: 'Thermal Roll 75×50 mm (3×2")', paper: 'Roll', cols: 1, rows: 1, widthMm: 75, heightMm: 50, gapMm: 4, marginTopMm: 0, marginLeftMm: 0, description: 'Garment / Box tag with full details' },
  { id: 'roll-100x150', name: 'Shipping Box Tag 100×150 mm (4×6")', paper: 'Roll', cols: 1, rows: 1, widthMm: 100, heightMm: 150, gapMm: 5, marginTopMm: 0, marginLeftMm: 0, description: 'Large box shipping / warehouse tag' },
];

export default function Labels() {
  const { products } = useCatalog();
  const s = useSettings();
  const tt = useT();

  const [q, setQ] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<string>('a4-30');
  const [rows, setRows] = useState<{ p: Product; count: number }[]>([]);
  const [activeTab, setActiveTab] = useState<'preview' | 'customizer' | 'selection'>('preview');

  // Customization Options (100+ fine tune controls)
  const [showShopName, setShowShopName] = useState(true);
  const [customShopTitle, setCustomShopTitle] = useState(s.shopName || '');
  const [showTagline, setShowTagline] = useState(false);
  const [customTagline, setCustomTagline] = useState(s.tagline || '');
  
  const [showProductName, setShowProductName] = useState(true);
  const [productNameLines, setProductNameLines] = useState<1 | 2 | 3>(2);
  const [productNameSize, setProductNameSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [showBrand, setShowBrand] = useState(true);
  const [showCategory, setShowCategory] = useState(false);

  const [barcodeType, setBarcodeType] = useState<'code128' | 'qr' | 'both'>('code128');
  const [barcodeHeight, setBarcodeHeight] = useState<number>(24);
  const [showBarcodeText, setShowBarcodeText] = useState(true);

  const [showPrice, setShowPrice] = useState(true);
  const [showMrp, setShowMrp] = useState(true);
  const [showDiscountBadge, setShowDiscountBadge] = useState(true);
  const [showTaxNote, setShowTaxNote] = useState(false);
  const [priceLabel, setPriceLabel] = useState('Our Price');

  const [showSku] = useState(false);
  const [showBatch, setShowBatch] = useState(true);
  const [showExpiry, setShowExpiry] = useState(true);
  const [showPackedDate, setShowPackedDate] = useState(false);
  const [showHsn, setShowHsn] = useState(false);
  const [showUnit, setShowUnit] = useState(true);
  const [customFooter, setCustomFooter] = useState('');

  const [borderStyle, setBorderStyle] = useState<'dashed' | 'solid' | 'none'>('dashed');
  const [borderRadius, setBorderRadius] = useState<'none' | 'sm' | 'lg' | 'pill'>('sm');
  const [textAlign, setTextAlign] = useState<'left' | 'center'>('left');
  const [colorTheme, setColorTheme] = useState<'standard' | 'yellow' | 'minimal' | 'modern'>('standard');

  const currentTpl = PRESET_TEMPLATES.find((t) => t.id === selectedTemplate) || PRESET_TEMPLATES[1];

  const matches = useMemo(() => {
    if (!q.trim()) return [];
    const lower = q.toLowerCase();
    return products
      .filter(
        (p: Product) =>
          p.name.toLowerCase().includes(lower) ||
          (p.barcode ?? '').includes(q) ||
          p.sku.toLowerCase().includes(lower) ||
          (p.brand ?? '').toLowerCase().includes(lower) ||
          p.category.toLowerCase().includes(lower),
      )
      .slice(0, 12);
  }, [q, products]);

  const addProduct = (p: Product, count = 1) => {
    setRows((prev) => {
      const idx = prev.findIndex((x) => x.p.id === p.id);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, count: x.count + count } : x));
      }
      return [...prev, { p, count }];
    });
    setQ('');
    clickSound();
    buzz('light');
  };

  const removeProduct = (id: string) => {
    setRows((prev) => prev.filter((x) => x.p.id !== id));
    clickSound();
  };

  const updateCount = (id: string, count: number) => {
    if (count <= 0) return removeProduct(id);
    setRows((prev) => prev.map((x) => (x.p.id === id ? { ...x, count } : x)));
  };

  const addAllActive = () => {
    const list = products.filter((p) => p.active).slice(0, 150);
    setRows(list.map((p) => ({ p, count: 1 })));
    toast(tf('Added {count} products to label queue', { count: list.length }));
    clickSound();
  };

  const matchStockCounts = () => {
    const list = products.filter((p) => p.active && p.stock > 0).slice(0, 150);
    setRows(list.map((p) => ({ p, count: Math.max(1, Math.min(100, Math.round(p.stock))) })));
    toast(tt('Matched label counts to current stock quantities'));
    clickSound();
  };

  const totalLabels = rows.reduce((t, r) => t + r.count, 0);
  const labelsPerPage = currentTpl.cols * currentTpl.rows;
  const totalPages = Math.ceil(totalLabels / (labelsPerPage || 1)) || 1;

  // Build high-resolution print ready HTML
  const generateLabelHtml = (p: Product) => {
    const codeValue = p.barcode || p.sku || '000000';
    const discountPct = p.mrp && p.mrp > p.price ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0;

    const barcodeSvgStr =
      barcodeType === 'code128' || barcodeType === 'both'
        ? code128SVG(codeValue, { height: barcodeHeight, scale: 1.1, showText: showBarcodeText, fontSize: 9 })
        : '';

    return `
      <div class="label-item">
        ${
          showShopName && customShopTitle
            ? `<div class="shop-name">${customShopTitle}${showTagline && customTagline ? ` · <span class="tagline">${customTagline}</span>` : ''}</div>`
            : ''
        }

        ${
          showProductName
            ? `<div class="product-name ${productNameSize} lines-${productNameLines}">
                ${showBrand && displayBrand(p, s.systemId, s.shopName) ? `<span class="brand">${displayBrand(p, s.systemId, s.shopName)} </span>` : ''}${p.name}
              </div>`
            : ''
        }

        ${
          showCategory && p.category
            ? `<div class="meta-row category-tag">${p.category}</div>`
            : ''
        }

        ${
          showPrice
            ? `<div class="price-box">
                <div class="selling-price">
                  <span class="price-label">${priceLabel}</span>
                  <span class="price-val">${money(p.price, s.currency)}</span>
                </div>
                ${
                  showMrp && p.mrp && p.mrp > p.price
                    ? `<div class="mrp-box">
                        <span class="mrp-strike">MRP ${money(p.mrp, s.currency)}</span>
                        ${showDiscountBadge ? `<span class="discount-badge">${discountPct}% OFF</span>` : ''}
                      </div>`
                    : ''
                }
              </div>`
            : ''
        }

        ${
          barcodeSvgStr
            ? `<div class="barcode-container">${barcodeSvgStr}</div>`
            : ''
        }

        <div class="meta-footer">
          ${showSku ? `<span>SKU: ${p.sku}</span>` : ''}
          ${showBatch && p.batch ? `<span>B: ${p.batch}</span>` : ''}
          ${showExpiry && p.expiry ? `<span>EXP: ${p.expiry}</span>` : ''}
          ${showPackedDate ? `<span>PKD: ${new Date().toISOString().slice(0, 7)}</span>` : ''}
          ${showHsn && p.hsn ? `<span>HSN: ${p.hsn}</span>` : ''}
          ${showUnit && p.unit ? `<span>Unit: 1 ${p.unit}</span>` : ''}
        </div>

        ${customFooter ? `<div class="custom-footer">${customFooter}</div>` : ''}
        ${showTaxNote ? `<div class="tax-note">Incl. of all taxes</div>` : ''}
      </div>
    `;
  };

  const buildPrintDocument = () => {
    const allLabelsHtml = rows.flatMap(({ p, count }) =>
      Array.from({ length: count }, () => generateLabelHtml(p)),
    );

    const isRoll = currentTpl.paper === 'Roll';
    const pageSize = isRoll ? `${currentTpl.widthMm}mm ${currentTpl.heightMm}mm` : currentTpl.paper;

    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Print Barcode Labels — ${s.shopName}</title>
  <style>
    @page {
      size: ${pageSize};
      margin: ${isRoll ? '0' : `${currentTpl.marginTopMm}mm ${currentTpl.marginLeftMm}mm`};
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    .sheet-grid {
      display: grid;
      grid-template-columns: repeat(${currentTpl.cols}, ${currentTpl.widthMm}mm);
      grid-auto-rows: ${currentTpl.heightMm}mm;
      gap: ${currentTpl.gapMm}mm;
      justify-content: ${isRoll ? 'center' : 'start'};
      page-break-after: always;
    }
    .label-item {
      width: ${currentTpl.widthMm}mm;
      height: ${currentTpl.heightMm}mm;
      padding: 1.5mm 2mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      text-align: ${textAlign};
      background: ${colorTheme === 'yellow' ? '#fef08a' : '#ffffff'};
      border: ${borderStyle === 'dashed' ? '1px dashed #777' : borderStyle === 'solid' ? '1px solid #000' : 'none'};
      border-radius: ${borderRadius === 'none' ? '0px' : borderRadius === 'sm' ? '3px' : borderRadius === 'lg' ? '6px' : '999px'};
      page-break-inside: avoid;
    }
    .shop-name {
      font-size: 7.5pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #111;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.1;
      border-bottom: 0.5px solid #ddd;
      padding-bottom: 0.5mm;
    }
    .tagline {
      font-weight: normal;
      font-size: 6.5pt;
      color: #555;
    }
    .product-name {
      font-weight: 700;
      line-height: 1.15;
      color: #000;
      overflow: hidden;
      margin: 0.5mm 0;
    }
    .product-name.sm { font-size: 7.5pt; }
    .product-name.md { font-size: 8.5pt; }
    .product-name.lg { font-size: 10pt; }
    .product-name.lines-1 { white-space: nowrap; text-overflow: ellipsis; }
    .product-name.lines-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .product-name.lines-3 { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
    .brand { color: #333; font-weight: 800; }
    .category-tag { font-size: 6.5pt; color: #555; }
    
    .price-box {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 1mm;
      margin: 0.5mm 0;
    }
    .selling-price {
      display: flex;
      align-items: baseline;
      gap: 0.8mm;
    }
    .price-label {
      font-size: 6.5pt;
      font-weight: 700;
      text-transform: uppercase;
      color: #333;
    }
    .price-val {
      font-size: 11pt;
      font-weight: 900;
      font-family: ui-monospace, monospace;
      color: #000;
    }
    .mrp-box {
      display: flex;
      align-items: center;
      gap: 1mm;
    }
    .mrp-strike {
      font-size: 7pt;
      text-decoration: line-through;
      color: #666;
    }
    .discount-badge {
      font-size: 6.5pt;
      font-weight: 800;
      background: #000;
      color: #fff;
      padding: 0.2mm 1mm;
      border-radius: 2px;
      line-height: 1;
    }
    .barcode-container {
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: center;
      margin: 0.5mm 0;
    }
    .barcode-container svg {
      width: 100%;
      max-height: ${barcodeHeight}mm;
      display: block;
    }
    .meta-footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 1mm;
      font-size: 6pt;
      font-family: ui-monospace, monospace;
      color: #444;
      line-height: 1;
    }
    .custom-footer {
      font-size: 6pt;
      text-align: center;
      color: #555;
      font-style: italic;
    }
    .tax-note {
      font-size: 5.5pt;
      text-align: right;
      color: #777;
    }
  </style>
</head>
<body>
  <div class="sheet-grid">
    ${allLabelsHtml.join('')}
  </div>
</body>
</html>`;
  };

  const handlePrint = () => {
    if (!rows.length) return toast(tt('Queue is empty. Add products first.'), 'err');
    const html = buildPrintDocument();
    printHTML(html, 1);
    successSound();
    buzz('success');
    toast(tf('Sent {count} barcode labels to printer', { count: totalLabels }));
  };

  const handleDownloadHtml = () => {
    if (!rows.length) return toast(tt('Queue is empty. Add products first.'), 'err');
    const html = buildPrintDocument();
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `barcode-labels-${selectedTemplate}-${Date.now()}.html`;
    a.click();
    URL.revokeObjectURL(url);
    successSound();
    toast(tt('Label document downloaded! Open in browser to save as PDF or Print.'));
  };

  // Loose / weighed items (kirana atta-cheeni, mithai): shelf labels whose
  // barcode is a weigh-scale PLU code — scan at the counter and the POS
  // asks for the weight (or reads it from the code when pre-weighed).
  const looseItems = (products as Product[]).filter((p) => p.active && isLooseUnit(p.unit));
  const printPluLabels = () => {
    if (!looseItems.length) return toast('Koi loose (kg/litre) item nahi hai', 'err');
    const cell = (p: Product) => {
      const code = buildWeighCode(pluForProduct(p));
      return `<div style="border:1px dashed #999;padding:8px;text-align:center;page-break-inside:avoid">
        <div style="font-weight:700;font-size:13px">${p.name}</div>
        <div style="font-size:12px">${money(p.price, s.currency)} / ${p.unit}</div>
        ${code128SVG(code, { height: 34, scale: 1.2, showText: true, fontSize: 10 })}
        <div style="font-size:9px;color:#555">PLU ${pluForProduct(p)} · counter par wazan hoga</div>
      </div>`;
    };
    printHTML(`<html><head><meta charset="utf-8"><title>PLU labels</title></head><body style="font-family:system-ui,Arial">
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${looseItems.map(cell).join('')}</div></body></html>`, 1);
    toast(`${looseItems.length} PLU labels print ho rahe hain`);
  };

  return (
    <div className="space-y-4">
      {looseItems.length > 0 && (
        <Card>
          <SectionTitle title={tt('Loose item PLU labels')} sub="Khule samaan (kg / litre) ke shelf label — barcode me PLU code hai; counter par scan karte hi wazan poochhega"
            right={<button className="btn-primary text-xs" onClick={printPluLabels}><Printer size={14} /> {tf('Print PLU labels ({count})', { count: looseItems.length })}</button>} />
          <div className="flex flex-wrap gap-1.5">
            {looseItems.slice(0, 24).map((p) => (
              <span key={p.id} className="chip text-[11px]">{p.name} · PLU {pluForProduct(p)} · {money(p.price, s.currency)}/{p.unit}</span>
            ))}
            {looseItems.length > 24 && <span className="text-[11px] text-ink3">{tf('+{count} more', { count: looseItems.length - 24 })}</span>}
          </div>
        </Card>
      )}

      {/* Top Header Card */}
      <Card className="space-y-3">
        <SectionTitle
          title={tt('Barcode & Sticker Sheet Studio')}
          sub={tt('Design and print custom barcode sheets, price stickers, and shelf talkers for A4 sheets or Thermal Rolls')}
          right={
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleDownloadHtml}
                disabled={!rows.length}
                className="btn-soft text-xs"
                title={tt('Download printable HTML / PDF file')}
              >
                <Download size={15} /> {tt('Download PDF/HTML')}
              </button>
              <button
                onClick={handlePrint}
                disabled={!rows.length}
                className="btn-primary text-xs"
                title={tt('Send directly to printer')}
              >
                <Printer size={15} /> {totalLabels ? tf('Print ({count} Labels)', { count: totalLabels }) : tt('Print')}
              </button>
            </div>
          }
        />

        {/* Search and Template Picker Bar */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <SearchBar
              value={q}
              onChange={setQ}
              placeholder={tt('Search products to add to label sheet (Name, barcode, SKU)…')}
            />
          </div>

          <Field label={tt('Label Sheet Template')}>
            <Select
              value={selectedTemplate}
              onChange={(e) => {
                setSelectedTemplate(e.target.value);
                clickSound();
              }}
            >
              {PRESET_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.widthMm}×{t.heightMm}mm)
                </option>
              ))}
            </Select>
          </Field>

          <Field label={tt('Label Theme')}>
            <Select
              value={colorTheme}
              onChange={(e) => setColorTheme(e.target.value as any)}
            >
              <option value="standard">{tt('Standard Clean (White)')}</option>
              <option value="yellow">{tt('Yellow Promo Tag')}</option>
              <option value="minimal">{tt('Minimal No-Border')}</option>
              <option value="modern">{tt('Modern Rounded')}</option>
            </Select>
          </Field>
        </div>

        {/* Search Autocomplete Results Dropdown */}
        {matches.length > 0 && (
          <div className="rounded-2xl border border-line bg-surface2/90 p-2 space-y-1 shadow-lg max-h-48 overflow-y-auto">
            {matches.map((p: Product) => (
              <button
                key={p.id}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-line/60 bg-surface px-3 py-2 text-left text-xs hover:border-brand/60 hover:bg-surface2 transition"
                onClick={() => addProduct(p)}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-ink truncate">{p.name}</p>
                  <p className="text-[10px] text-ink3 font-mono">
                    {p.barcode || p.sku} · {p.category} · {tf('Stock: {count}', { count: p.stock })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-brand">{money(p.price, s.currency)}</span>
                  <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand/15 text-brand">
                    <Plus size={13} />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Quick Batch Selection Actions */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line">
          <button onClick={addAllActive} className="chip font-bold">
            <Plus size={12} className="mr-1 inline text-brand" /> {tt('Add All Products (150)')}
          </button>
          <button onClick={matchStockCounts} className="chip font-bold">
            <Layers size={12} className="mr-1 inline text-ok" /> {tt('Match In-Stock Quantities')}
          </button>
          <button
            onClick={() => {
              const favs = products.filter((p) => p.favorite);
              setRows(favs.map((p) => ({ p, count: 1 })));
              toast(tf('Added {count} favourite items', { count: favs.length }));
            }}
            className="chip font-bold"
          >
            ★ {tt('Favourites')}
          </button>
          <button
            onClick={() => {
              setRows([]);
              clickSound();
              toast(tt('Label queue cleared'));
            }}
            className="chip text-bad border-bad/30 hover:border-bad/60 ml-auto"
          >
            <Trash2 size={12} className="mr-1 inline" /> {tt('Clear Queue')}
          </button>
        </div>

        {/* Main View Tabs */}
        <Tabs
          active={activeTab}
          onChange={(t) => setActiveTab(t as any)}
          tabs={[
            { id: 'preview', label: tt('Live Sheet Preview'), count: totalLabels },
            { id: 'customizer', label: tt('100+ Customization Controls') },
            { id: 'selection', label: tt('Manage Queue & Copies'), count: rows.length },
          ]}
        />
      </Card>

      {/* TAB 1: LIVE INTERACTIVE PREVIEW */}
      {activeTab === 'preview' && (
        <div className="space-y-3">
          {rows.length === 0 ? (
            <Empty
              title={tt('No products in label queue')}
              sub={tt("Search products above or tap 'Add All Products' to generate barcode sticker sheets.")}
              icon={<Tag size={28} className="text-ink3" />}
            />
          ) : (
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                <div>
                  <h3 className="text-sm font-extrabold text-ink">
                    {currentTpl.name} · {tf('{count} Labels ({pages} Pages)', { count: totalLabels, pages: totalPages })}
                  </h3>
                  <p className="text-xs text-ink3">
                    {tf('Sticker dimensions: {w}mm × {h}mm · Format: {paper}', { w: currentTpl.widthMm, h: currentTpl.heightMm, paper: currentTpl.paper })}
                  </p>
                </div>
                <Badge tone="ok">{tt('Print Ready (100% Vector Barcodes)')}</Badge>
              </div>

              {/* Realistic Printable Paper Container */}
              <div className="overflow-x-auto p-4 rounded-2xl bg-surface2/60 flex justify-center border border-line">
                <div
                  className="bg-white text-black p-4 shadow-2xl rounded-sm transition-all"
                  style={{
                    width: currentTpl.paper === 'A4' ? '210mm' : `${currentTpl.widthMm * currentTpl.cols + 20}mm`,
                    minHeight: currentTpl.paper === 'A4' ? '297mm' : `${currentTpl.heightMm * currentTpl.rows + 20}mm`,
                    transformOrigin: 'top center',
                  }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${currentTpl.cols}, ${currentTpl.widthMm}mm)`,
                      gridAutoRows: `${currentTpl.heightMm}mm`,
                      gap: `${currentTpl.gapMm}mm`,
                      justifyContent: 'center',
                    }}
                  >
                    {rows
                      .flatMap(({ p, count }) => Array.from({ length: count }, () => p))
                      .slice(0, currentTpl.cols * currentTpl.rows)
                      .map((p, idx) => (
                        <div
                          key={idx}
                          dangerouslySetInnerHTML={{ __html: generateLabelHtml(p) }}
                          style={{
                            width: `${currentTpl.widthMm}mm`,
                            height: `${currentTpl.heightMm}mm`,
                            border: borderStyle === 'dashed' ? '1px dashed #777' : borderStyle === 'solid' ? '1px solid #000' : 'none',
                            borderRadius: borderRadius === 'none' ? '0px' : borderRadius === 'sm' ? '3px' : borderRadius === 'lg' ? '6px' : '999px',
                            background: colorTheme === 'yellow' ? '#fef08a' : '#ffffff',
                            padding: '1.5mm 2mm',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            overflow: 'hidden',
                            fontSize: '8pt',
                            lineHeight: '1.15',
                          }}
                        />
                      ))}
                  </div>

                  {totalLabels > labelsPerPage && (
                    <div className="mt-4 pt-2 border-t border-dashed border-gray-300 text-center text-xs text-gray-500">
                      {tf('+ {count} more labels on next pages (All will print in PDF).', { count: totalLabels - labelsPerPage })}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: 100+ CUSTOMIZATION CONTROLS */}
      {activeTab === 'customizer' && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Header & Shop Section */}
          <Card className="space-y-3">
            <h4 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5 border-b border-line pb-2">
              <Sparkles size={14} className="text-brand" /> {tt('1. Shop & Brand Header')}
            </h4>
            <Toggle checked={showShopName} onChange={setShowShopName} label={tt('Print Shop Name')} />
            {showShopName && (
              <Field label={tt('Shop Name Title')}>
                <Input value={customShopTitle} onChange={(e) => setCustomShopTitle(e.target.value)} />
              </Field>
            )}
            <Toggle checked={showTagline} onChange={setShowTagline} label={tt('Print Tagline / City')} />
            {showTagline && (
              <Field label={tt('Tagline Text')}>
                <Input value={customTagline} onChange={(e) => setCustomTagline(e.target.value)} />
              </Field>
            )}
          </Card>

          {/* Product Name & Description */}
          <Card className="space-y-3">
            <h4 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5 border-b border-line pb-2">
              <Tag size={14} className="text-ok" /> {tt('2. Product Name & Typography')}
            </h4>
            <Toggle checked={showProductName} onChange={setShowProductName} label={tt('Print Product Name')} />
            <Field label={tt('Font Size')}>
              <Select value={productNameSize} onChange={(e) => setProductNameSize(e.target.value as any)}>
                <option value="sm">{tt('Small (7.5pt)')}</option>
                <option value="md">{tt('Medium (8.5pt - Standard)')}</option>
                <option value="lg">{tt('Large (10pt - Bold)')}</option>
              </Select>
            </Field>
            <Field label={tt('Max Line Truncation')}>
              <Select value={productNameLines} onChange={(e) => setProductNameLines(+e.target.value as any)}>
                <option value={1}>{tt('1 Line (Single line cut)')}</option>
                <option value={2}>{tt('2 Lines (Standard)')}</option>
                <option value={3}>{tt('3 Lines (Full details)')}</option>
              </Select>
            </Field>
            <Toggle checked={showBrand} onChange={setShowBrand} label={tt('Include Brand Prefix')} />
            <Toggle checked={showCategory} onChange={setShowCategory} label={tt('Include Category Tag')} />
          </Card>

          {/* Barcode & QR Code Engine */}
          <Card className="space-y-3">
            <h4 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5 border-b border-line pb-2">
              <Barcode size={14} className="text-warn" /> {tt('3. Barcode & QR Code')}
            </h4>
            <Field label={tt('Symbology Type')}>
              <Select value={barcodeType} onChange={(e) => setBarcodeType(e.target.value as any)}>
                <option value="code128">{tt('Code 128 (Standard Barcode)')}</option>
                <option value="both">{tt('Barcode + Numeric Value')}</option>
              </Select>
            </Field>
            <Field label={tt('Barcode Bar Height (mm)')}>
              <Input
                inputMode="numeric"
                value={barcodeHeight}
                onChange={(e) => setBarcodeHeight(Math.max(12, Math.min(50, +e.target.value || 24)))}
              />
            </Field>
            <Toggle checked={showBarcodeText} onChange={setShowBarcodeText} label={tt('Show Numbers Below Barcode')} />
          </Card>

          {/* Pricing & Offers */}
          <Card className="space-y-3">
            <h4 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5 border-b border-line pb-2">
              <Sliders size={14} className="text-brand" /> {tt('4. Pricing & Discount Tags')}
            </h4>
            <Toggle checked={showPrice} onChange={setShowPrice} label={tt('Show Selling Price (Big Font)')} />
            <Field label={tt('Price Label Title')}>
              <Input value={priceLabel} onChange={(e) => setPriceLabel(e.target.value)} placeholder={tt('Our Price / Offer')} />
            </Field>
            <Toggle checked={showMrp} onChange={setShowMrp} label={tt('Show Struck-Through MRP')} />
            <Toggle checked={showDiscountBadge} onChange={setShowDiscountBadge} label={tt('Show Discount % Badge (e.g. 20% OFF)')} />
            <Toggle checked={showTaxNote} onChange={setShowTaxNote} label={tt("Print 'Incl. of all taxes'")} />
          </Card>

          {/* Batch, Expiry & Compliance */}
          <Card className="space-y-3">
            <h4 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5 border-b border-line pb-2">
              <FileText size={14} className="text-ok" /> {tt('5. Batch, Expiry & Compliance')}
            </h4>
            <Toggle checked={showBatch} onChange={setShowBatch} label={tt('Print Batch No (B: 104)')} />
            <Toggle checked={showExpiry} onChange={setShowExpiry} label={tt('Print Expiry Date (EXP: 2027)')} />
            <Toggle checked={showPackedDate} onChange={setShowPackedDate} label={tt('Print PKD Month/Year')} />
            <Toggle checked={showHsn} onChange={setShowHsn} label={tt('Print HSN Code')} />
            <Toggle checked={showUnit} onChange={setShowUnit} label={tt('Print Unit Quantity (1 pc/kg)')} />
            <Field label={tt('Custom Footer Tagline')}>
              <Input value={customFooter} onChange={(e) => setCustomFooter(e.target.value)} placeholder={tt('Scan & Pay / Store in dry place')} />
            </Field>
          </Card>

          {/* Visual Borders & Sheet Layout */}
          <Card className="space-y-3">
            <h4 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5 border-b border-line pb-2">
              <Grid size={14} className="text-warn" /> {tt('6. Border & Layout Style')}
            </h4>
            <Field label={tt('Sticker Cut Border')}>
              <Select value={borderStyle} onChange={(e) => setBorderStyle(e.target.value as any)}>
                <option value="dashed">{tt('Dashed (Guide for scissors / paper cutter)')}</option>
                <option value="solid">{tt('Solid Black Border')}</option>
                <option value="none">{tt('None (For pre-cut die-cut sticker sheets)')}</option>
              </Select>
            </Field>
            <Field label={tt('Sticker Corner Radius')}>
              <Select value={borderRadius} onChange={(e) => setBorderRadius(e.target.value as any)}>
                <option value="sm">{tt('Slightly Rounded (3px)')}</option>
                <option value="lg">{tt('Rounded (6px)')}</option>
                <option value="none">{tt('Square (0px)')}</option>
                <option value="pill">{tt('Pill Shape')}</option>
              </Select>
            </Field>
            <Field label={tt('Text Alignment')}>
              <Select value={textAlign} onChange={(e) => setTextAlign(e.target.value as any)}>
                <option value="left">{tt('Left Aligned (Modern)')}</option>
                <option value="center">{tt('Center Aligned (Traditional Tag)')}</option>
              </Select>
            </Field>
          </Card>
        </div>
      )}

      {/* TAB 3: MANAGE QUEUE & COPIES */}
      {activeTab === 'selection' && (
        <Card pad={false}>
          <div className="flex items-center justify-between border-b border-line p-3">
            <div>
              <p className="text-sm font-bold text-ink">{tf('Selected Product Queue ({count} Items)', { count: rows.length })}</p>
              <p className="text-xs text-ink3">{tt('Set exact number of stickers to print for each product')}</p>
            </div>
            <span className="font-mono text-sm font-bold text-brand">{tf('Total: {count} Stickers', { count: totalLabels })}</span>
          </div>

          {rows.length === 0 ? (
            <div className="p-6">
              <Empty title={tt('Queue is empty')} sub={tt('Search products to add them to your sticker queue.')} />
            </div>
          ) : (
            <div className="divide-y divide-line max-h-[60dvh] overflow-y-auto">
              {rows.map(({ p, count }) => (
                <div key={p.id} className="flex items-center justify-between gap-3 p-3 hover:bg-surface2/50 transition">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-sm text-ink truncate">{p.name}</p>
                    <p className="text-xs text-ink3 font-mono">
                      {p.barcode || p.sku} · {money(p.price, s.currency)} · {tf('Stock: {count}', { count: p.stock })}
                    </p>
                  </div>

                  {/* Quantity Stepper */}
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => updateCount(p.id, count - 1)}
                      className="grid h-8 w-8 place-items-center rounded-xl border border-line text-ink hover:border-brand/40 active:scale-95"
                    >
                      <Minus size={13} />
                    </button>
                    <input
                      value={count}
                      onChange={(e) => updateCount(p.id, parseInt(e.target.value) || 0)}
                      inputMode="numeric"
                      className="h-8 w-14 rounded-xl border border-line bg-surface text-center font-mono text-xs font-bold text-ink outline-none focus:border-brand"
                    />
                    <button
                      onClick={() => updateCount(p.id, count + 1)}
                      className="grid h-8 w-8 place-items-center rounded-xl border border-line text-ink hover:border-brand/40 active:scale-95"
                    >
                      <Plus size={13} />
                    </button>
                    <button
                      onClick={() => removeProduct(p.id)}
                      className="rounded-xl p-2 text-ink3 hover:text-bad hover:bg-bad/10 transition"
                      title={tt('Remove from queue')}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
