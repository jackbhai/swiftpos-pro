import { useMemo, useRef, useState } from 'react';
import { Plus, Download, Upload, Star, Pencil, Trash2, PackagePlus, ArrowUpDown, AlertTriangle, CalendarClock, Boxes, Grid3x3, List, Camera, ChevronDown, Tags } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useVendors, useStockLogs, usePOs } from '@/hooks/useData';
import { purchaseHistory } from '@/lib/kirana';
import { useCatalog, useDebounced, searchProducts } from '@/hooks/useCatalog';
import { VirtualList } from '@/components/ui/Virtual';
import { db, uid, addStockLog, logActivity } from '@/db/db';
import { money, moneyShort, num, cx, dt } from '@/lib/format';
import { stockState, expiryState, expiryBuckets } from '@/lib/calc';
import { downloadCSV, download } from '@/lib/csv';
import { exportCatalog } from '@/lib/shopFormats';
import { Card, Stat, Modal, Field, Input, Select, Empty, SearchBar, Badge, Tabs, Toggle } from '@/components/ui';
import { useSettings, useShop } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { toast, toastUndo } from '@/store/ui';
import ProductImage from '@/components/ui/ProductImage';
import { Sparkles } from 'lucide-react';
import { useUnlocked } from '@/lib/integrations';
import { exactProductDupCount, dupNeedsConfirm } from '@/lib/duplicates';
import {
  productFormLayout, filledMoreFields, productFieldLabel, scheduleTagOf, withScheduleTag,
  displayBrand, type ProductFormField,
} from '@/lib/productFormFields';
import { useManagedCategories } from '@/lib/categoryCatalog';
import CategoryManager from '@/components/CategoryManager';
import { aiVisionJson } from '@/lib/integrationsActions';
import ImagePickerModal from '@/components/ui/ImagePickerModal';
import type { Product } from '@/db/types';

type SortKey = 'name' | 'stock' | 'price' | 'value' | 'updated';

const blank = (gst: number): Product => ({
  id: '', name: '', sku: '', barcode: '', category: 'General', unit: 'pc', cost: 0, price: 0, mrp: 0,
  stock: 0, lowStock: 10, gst, active: true, trackStock: true, kind: 'product', createdAt: Date.now(), updatedAt: Date.now(),
});

import Scanner from '@/components/pos/Scanner';

export default function Inventory() {
  const { products, loading } = useCatalog();
  const vendors = useVendors() || [];
  const logs = useStockLogs() || [];
  const s = useSettings();
  const { terms, modules } = useShop();
  const tt = useT();

  const [q, setQ] = useState('');
  // Alerts Centre / bell se aane wala ?filter= — pehle ye param
  // padha hi nahi jata tha, isiliye bell dabane par aam inventory
  // khul jati thi. Ab low/out/expiry/alerts seedha wahi tab kholta
  // hai jiski suchna mili thi.
  const [invParams] = useSearchParams();
  const [tab, setTab] = useState(() => {
    const f = invParams.get('filter');
    return f && ['low', 'out', 'expiry', 'alerts'].includes(f) ? f : 'all';
  });
  const [cat, setCat] = useState('All');
  const [sort, setSort] = useState<SortKey>('name');
  const [asc, setAsc] = useState(true);
  const [edit, setEdit] = useState<Product | null>(null);
  const [adjust, setAdjust] = useState<Product | null>(null);
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [logsOpen, setLogsOpen] = useState(false);
  const [catMgrOpen, setCatMgrOpen] = useState(false);
  // Khud-banane wale trades (mithai/bakery/cafe/restaurant) me brand
  // khaali ho to dukaan ka naam hi brand dikhta hai — DB me kuch nahi likhta.
  const brandText = (p: Product) => displayBrand(p, s.systemId, s.shopName);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const dq = useDebounced(q, 140);

  const handleInventoryScan = (code: string) => {
    const clean = code.trim();
    const existing = products.find((p: Product) => p.barcode === clean || p.sku === clean);
    if (existing) {
      setEdit(existing);
      toast(tf('Found product: {name}', { name: existing.name }));
    } else {
      const newProd = blank(s.defaultGst);
      newProd.barcode = clean;
      setEdit(newProd);
      toast(tf('New barcode: {code} — add product details', { code: clean }));
    }
  };

  // Shared expiry buckets — identical counts to Dashboard / Reports.
  const expB = useMemo(() => expiryBuckets(products as any, s.expiryAlertDays), [products, s.expiryAlertDays]);

  const categories = useMemo(() => ['All', ...new Set(products.map((p: Product) => p.category))].slice(0, 60), [products]);

  const filtered = useMemo(() => {
    let list = [...products] as Product[];
    if (tab === 'low') list = list.filter((p) => stockState(p) === 'low');
    if (tab === 'out') list = list.filter((p) => stockState(p) === 'out');
    if (tab === 'expiry') { const ids = new Set(expB.attention.map((p) => p.id)); list = list.filter((p) => ids.has(p.id)); }
    if (tab === 'alerts') { const ids = new Set(expB.attention.map((p) => p.id)); list = list.filter((p) => stockState(p) !== 'ok' || ids.has(p.id)); }
    if (tab === 'fav') list = list.filter((p) => p.favorite);
    if (tab === 'inactive') list = list.filter((p) => !p.active);
    if (cat !== 'All') list = list.filter((p) => p.category === cat);
    if (dq.trim()) return searchProducts(list as any, dq, 600) as any[];
    const dir = asc ? 1 : -1;
    {
      list.sort((a, b) => {
        switch (sort) {
          case 'stock': return (a.stock - b.stock) * dir;
          case 'price': return (a.price - b.price) * dir;
          case 'value': return (a.stock * a.cost - b.stock * b.cost) * dir;
          case 'updated': return (a.updatedAt - b.updatedAt) * dir;
          default: return a.name.localeCompare(b.name) * dir;
        }
      });
    }
    return list;
  }, [products, dq, tab, cat, sort, asc, expB]);

  const stockValue = products.reduce((t: number, p: Product) => t + p.cost * p.stock, 0);
  const retailValue = products.reduce((t: number, p: Product) => t + p.price * p.stock, 0);
  const lowCount = products.filter((p: Product) => stockState(p) === 'low').length;
  const outCount = products.filter((p: Product) => stockState(p) === 'out').length;

  const savingRef = useRef(false);
  const save = async (p: Product) => {
    // Double-tap guard: Save par tez do click = pehle background me do
    // record ban jate the (owner bug, 2026-11-30). Dusra click ignore.
    if (savingRef.current) return;
    if (!p.name.trim()) return toast(tt('Name is required'), 'err');
    // Exact-duplicate niyam: naam + rate bilkul same wale 2 se zyada
    // banane se pehle confirmation (sirf naya record, edit par nahi).
    if (!p.id) {
      const dups = exactProductDupCount(products as Product[], p.name, p.price);
      if (dupNeedsConfirm(dups) && !window.confirm(
        `Bilkul aisa hi ${terms.product.toLowerCase()} (naam + rate ${p.price}) pehle se ${dups} baar bana hua hai.\nPhir bhi ek aur banana hai?`,
      )) {
        toast('Naya record nahi bana — pehle wala hi istemal karein', 'info');
        return;
      }
    }
    savingRef.current = true;
    try {
      const rec = { ...p, updatedAt: Date.now(), sku: p.sku || 'SKU' + Date.now().toString().slice(-6) };
      if (p.id) { await db.products.put(rec); toast(tf('{term} updated', { term: terms.product })); }
      else { rec.id = uid('p_'); await db.products.add(rec); await logActivity('product', `Added ${rec.name}`); toast(`✓ ${terms.product} jud gaya — ${rec.name}`); }
      setEdit(null);
    } finally {
      savingRef.current = false;
    }
  };

  const deleteProduct = async (p: Product) => {
    if (!p.id) return;
    const backup = await db.products.get(p.id);
    await db.products.delete(p.id);
    setEdit(null);
    toastUndo(tf('{name} deleted', { name: p.name }), async () => { if (backup) { await db.products.put(backup); toast(tt('Restored')); } });
  };

  const exportAll = () => downloadCSV(`inventory-${Date.now()}.csv`, filtered.map((p) => ({
    name: p.name, sku: p.sku, barcode: p.barcode ?? '', brand: p.brand ?? '', category: p.category,
    unit: p.unit, cost: p.cost, price: p.price, mrp: p.mrp ?? '', stock: p.stock, low_stock: p.lowStock,
    gst: p.gst, hsn: p.hsn ?? '', batch: p.batch ?? '', expiry: p.expiry ?? '', rack: p.rack ?? '',
    stock_value: +(p.cost * p.stock).toFixed(2),
  })));

  const exportJson = () => {
    const payload = exportCatalog(filtered, { systemId: s.systemId, shopType: s.shopType, shopName: s.shopName });
    download(`inventory-${s.systemId}-${Date.now()}.json`, JSON.stringify(payload, null, 2), 'application/json');
    toast(tf('JSON exported · {format} format', { format: s.systemId }));
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={terms.products} value={num(products.length)} icon={<Boxes size={16} />} sub={tf('{count} active', { count: products.filter((p: Product) => p.active).length })} />
        <Stat label={tt('Stock value')} value={moneyShort(stockValue, s.currency)} icon={<PackagePlus size={16} />} sub={tf('Retail {amount}', { amount: moneyShort(retailValue, s.currency) })} tone="ok" />
        <Stat label={tt('Low stock')} value={lowCount} tone="warn" icon={<AlertTriangle size={16} />} />
        <Stat label={tt('Out of stock')} value={outCount} tone="bad" icon={<CalendarClock size={16} />} />
      </div>

      <Card pad={false} className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchBar value={q} onChange={setQ} placeholder={tf('Search {term}…', { term: terms.products.toLowerCase() })} />
          <button className="btn-primary" onClick={() => setEdit(blank(s.defaultGst))}><Plus size={16} /> {tt('Add')}</button>
          <button className="btn-soft" onClick={() => setCatMgrOpen(true)} title="Categories manage karein — nayi banao, naam badlo, hatao"><Tags size={15} /> {tt('Categories')}</button>
          <button className="btn-soft" onClick={() => setScannerOpen(true)} title={tt('Scan product box with camera to auto-intake')}><Camera size={15} /> {tt('Camera Intake')}</button>
          <Link className="btn-ghost" to="/settings?tab=json"><Upload size={15} /> {tt('Import')}</Link>
          <button className="btn-ghost" onClick={exportAll}><Download size={15} /> CSV</button>
          <button className="btn-ghost" onClick={exportJson}><Download size={15} /> JSON</button>
          <button className="btn-ghost" onClick={() => setLogsOpen(true)}><ArrowUpDown size={15} /> {tt('Stock log')}</button>
          <button className="btn-ghost px-3" onClick={() => setView(view === 'list' ? 'grid' : 'list')}>{view === 'list' ? <Grid3x3 size={15} /> : <List size={15} />}</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Tabs active={tab} onChange={setTab} tabs={[
            { id: 'all', label: tt('All'), count: products.length },
            { id: 'low', label: tt('Low'), count: lowCount },
            { id: 'out', label: tt('Out'), count: outCount },
            { id: 'expiry', label: tf('Expiry ({soon} soon · {expired} expired)', { soon: expB.soon.length, expired: expB.expired.length }), count: expB.attention.length },
            { id: 'alerts', label: tt('Alerts'), count: products.filter((p: Product) => p.active && (stockState(p) !== 'ok' || expB.attention.some((x) => x.id === p.id))).length },
            { id: 'fav', label: tt('Favourites') },
            { id: 'inactive', label: tt('Inactive') },
          ]} />
          <select className="input w-auto py-1.5 text-xs" value={cat} onChange={(e) => setCat(e.target.value)}>
            {categories.map((c: string) => <option key={c}>{c}</option>)}
          </select>
          <select className="input w-auto py-1.5 text-xs" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="name">{tt('Name')}</option><option value="stock">{tt('Stock')}</option><option value="price">{tt('Price')}</option>
            <option value="value">{tt('Stock value')}</option><option value="updated">{tt('Updated')}</option>
          </select>
          <button className="btn-ghost px-2 py-1.5" onClick={() => setAsc(!asc)}><ArrowUpDown size={14} /> {asc ? tt('Asc') : tt('Desc')}</button>
        </div>
      </Card>

      {loading ? <div className="grid h-64 place-items-center text-ink3">{tt('Indexing catalogue…')}</div>
      : filtered.length === 0 ? (
        <Empty title={tf('No {term} match', { term: terms.products.toLowerCase() })} sub={tt('Adjust filters or import a catalogue.')} action={<Link className="btn-primary mt-2" to="/settings?tab=json"><Upload size={15} /> {tt('Import JSON')}</Link>} />
      ) : (
        <Card pad={false}>
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-2.5">
            <label className="flex items-center gap-2 text-[11px] font-semibold text-ink2">
              <input type="checkbox" className="h-4 w-4 accent-cyan-400"
                checked={selected.size > 0 && selected.size >= Math.min(filtered.length, 500)}
                onChange={(e) => setSelected(e.target.checked ? new Set(filtered.slice(0, 500).map((p) => p.id)) : new Set())} />
              {tf('Select {what}', { what: filtered.length > 500 ? tt('first 500') : tt('all') })}
            </label>
            <span className="text-[11px] text-ink3">{tf('{shown} shown · {selected} selected', { shown: num(filtered.length), selected: selected.size })}</span>
            {selected.size > 0 && <>
              <button className="btn-soft ml-auto px-2 py-1 text-xs" onClick={() => setBulkOpen(true)}><Pencil size={13} /> {tt('Bulk edit')}</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={async () => {
                const ids = [...selected];
                const backup = (await db.products.bulkGet(ids)).filter(Boolean) as any[];
                await db.products.bulkDelete(ids);
                setSelected(new Set());
                toastUndo(tf('{count} deleted', { count: ids.length }), async () => { await db.products.bulkPut(backup); toast(tt('Restored')); });
              }}><Trash2 size={13} /> {tt('Delete')}</button>
            </>}
          </div>
          <VirtualList
            items={filtered}
            rowHeight={view === 'list' ? 62 : 180}
            columns={view === 'list' ? 1 : (typeof window !== 'undefined' && window.innerWidth > 1024 ? 5 : 2)}
            gap={view === 'list' ? 0 : 10}
            height="calc(100dvh - 330px)"
            className={view === 'grid' ? 'p-3' : ''}
            render={(p: any) => view === 'list' ? (
              <InvRow p={p} brandText={brandText(p)} currency={s.currency} expiryDays={s.expiryAlertDays} hideCost={s.hideCostPrices}
                checked={selected.has(p.id)}
                onCheck={(v: boolean) => setSelected((prev) => { const n = new Set(prev); v ? n.add(p.id) : n.delete(p.id); return n; })}
                onEdit={() => setEdit(p)} onAdjust={() => setAdjust(p)}
                onFav={() => db.products.update(p.id, { favorite: !p.favorite })}
                onQuickDelta={async (d: number) => {
                  const next = Math.max(0, +(p.stock + d).toFixed(3));
                  if (next === p.stock) return;
                  await db.products.update(p.id, { stock: next, updatedAt: Date.now() });
                  await addStockLog(p.id, p.name, 'adjust', next - p.stock, p.stock, next, 'quick');
                }}
                onDelete={async () => {
                  const backup = await db.products.get(p.id);
                  await db.products.delete(p.id);
                  toastUndo(tf('{name} deleted', { name: p.name }), async () => { if (backup) { await db.products.put(backup); toast(tt('Restored')); } });
                }} />
            ) : (
              <button onClick={() => setEdit(p)} className="card card-hover h-full w-full p-2.5 text-left flex flex-col justify-between overflow-hidden">
                <div className="w-full">
                  <div className="h-16 w-full overflow-hidden rounded-xl bg-surface2/60 border border-line/50 mb-1.5 flex items-center justify-center">
                    <ProductImage src={p.image} alt={p.name} emojiClassName="text-3xl" />
                  </div>
                  <p className="line-clamp-2 text-xs font-bold text-ink leading-tight">{p.name}</p>
                  <p className="text-[10px] text-ink3 truncate mt-0.5">{p.category}{brandText(p) ? ' · ' + brandText(p) : ''}</p>
                </div>
                <div className="mt-1 pt-1 border-t border-line/40 flex items-end justify-between w-full">
                  <span className="font-mono text-xs sm:text-sm font-extrabold text-brand">{money(p.price, s.currency)}</span>
                  <span className={cx('text-[10px] font-bold', stockState(p) === 'out' ? 'text-bad' : stockState(p) === 'low' ? 'text-warn' : 'text-ink2')}>{p.stock} {p.unit}</span>
                </div>
              </button>
            )}
          />
        </Card>
      )}

      <BulkEdit open={bulkOpen} onClose={() => setBulkOpen(false)} ids={[...selected]} onDone={() => { setSelected(new Set()); setBulkOpen(false); }} />

      <ProductEditor product={edit} onClose={() => setEdit(null)} onSave={save} onDelete={deleteProduct} vendors={vendors} modules={modules} terms={terms} />
      <CategoryManager open={catMgrOpen} onClose={() => setCatMgrOpen(false)} />
      <AdjustModal product={adjust} onClose={() => setAdjust(null)} />
      <Scanner
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleInventoryScan}
        title={tt('Scan Barcode (Inventory)')}
        subtitle={tt('If product exists, it will open for editing. If new, Add Product page will open with barcode pre-filled.')}
      />
      <Modal open={logsOpen} onClose={() => setLogsOpen(false)} title={tt('Stock movement log')} wide>
        <div className="space-y-1.5">
          {logs.length === 0 && <Empty title={tt('No movements yet')} />}
          {logs.slice(0, 120).map((l: any) => (
            <div key={l.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2 text-xs">
              <Badge tone={l.qty > 0 ? 'ok' : 'bad'}>{l.type}</Badge>
              <span className="min-w-0 flex-1 truncate text-ink">{l.productName}</span>
              <span className="font-mono text-ink2">{l.before} → {l.after}</span>
              <span className="shrink-0 text-ink3">{dt(l.ts)}</span>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

function ProductEditor({ product, onClose, onSave, onDelete, vendors, terms }: any) {
  const tt = useT();
  const [f, setF] = useState<Product | null>(product);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [catMgrOpen, setCatMgrOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const aiOn = useUnlocked('gemini') || useUnlocked('openai');
  const s = useSettings();
  const { profile } = useShop();
  const allPOs = usePOs() || [];
  const purch = f?.id ? purchaseHistory(allPOs as any, f.id) : null;
  const { products: catalogAll } = useCatalog();
  const { system, caps } = useShop();
  const { list: managedCats } = useManagedCategories();
  const serviceOptions = (catalogAll as Product[]).filter((p) => p.active && (p.kind === 'service' || p.unit === 'service'));
  const stockOptions = (catalogAll as Product[]).filter((p) => p.active && p.kind !== 'service' && p.unit !== 'service');

  useMemo(() => setF(product), [product]);

  // Trade-aware layout: core sabke liye, trade sirf is dukaan ke matlab
  // ke fields, baaki sab "Aur details" band dibbe me (lib/productFormFields).
  const layout = productFormLayout(system.id);
  const [moreOpen, setMoreOpen] = useState(false);
  useMemo(() => {
    // Edit par dibba khud khule agar uske kisi field me pehle se value
    // saved hai — data kabhi chhupa nahi rehta. Naya product: band.
    setMoreOpen(!!product?.id && filledMoreFields(product, productFormLayout(system.id)).length > 0);
  }, [product?.id]);

  if (!f) return null;

  // Functional setState lazmi hai: kuch handlers ek saath do-teen up()
  // chalate hain (Item type → kind + trackStock; AI photo → name/category/
  // price). Purana `{...f}` wala roop stale snapshot par har baad wali
  // call se pehli ko mita deta tha — Service chunne par kind 'product'
  // hi reh jata tha (verify-fix, 2026-11-30).
  const up = (k: keyof Product, v: any) => setF((prev) => (prev ? ({ ...prev, [k]: v } as Product) : prev));
  const margin = f.price > 0 ? ((f.price - f.cost) / f.price) * 100 : 0;
  const filledMore = filledMoreFields(f, layout);
  const L = (field: ProductFormField) => productFieldLabel(system.id, field, terms.vendor);

  const renderField = (field: ProductFormField) => {
    switch (field) {
      case 'category':
        return (
          <Field key={field} label={L(field)}>
            <div className="flex gap-1.5">
              <Input list="cats" className="min-w-0 flex-1" value={f.category} onChange={(e) => up('category', e.target.value)} />
              <button type="button" className="btn-ghost shrink-0 px-2" title="Categories manage karein — nayi banao, naam badlo, hatao"
                onClick={() => setCatMgrOpen(true)}>
                <Tags size={14} />
              </button>
            </div>
            <datalist id="cats">
              {[...new Set([...managedCats, f.category].filter(Boolean))].map((c: string) => <option key={c} value={c} />)}
            </datalist>
          </Field>
        );
      case 'price':
        return <Field key={field} label={`${L(field)} · margin ${margin.toFixed(0)}%`}><Input inputMode="decimal" value={f.price} onChange={(e) => up('price', +e.target.value || 0)} /></Field>;
      case 'cost':
        return <Field key={field} label={L(field)}><Input inputMode="decimal" value={f.cost} onChange={(e) => up('cost', +e.target.value || 0)} /></Field>;
      case 'stock':
        return <Field key={field} label={terms.stock}><Input inputMode="decimal" value={f.stock} onChange={(e) => up('stock', +e.target.value || 0)} /></Field>;
      case 'unit':
        return (
          <Field key={field} label={L(field)}>
            <Select value={f.unit} onChange={(e) => up('unit', e.target.value)}>
              {[...new Set([...profile.units, 'pc', 'kg', 'g', 'l', 'ml', 'box', 'pack', 'dozen'])].map((u) => <option key={u} value={u}>{u}</option>)}
            </Select>
          </Field>
        );
      case 'gst':
        return <Field key={field} label={L(field)}><Input inputMode="decimal" value={f.gst} onChange={(e) => up('gst', +e.target.value || 0)} /></Field>;
      case 'mrp':
        return <Field key={field} label={L(field)}><Input inputMode="decimal" value={f.mrp ?? 0} onChange={(e) => up('mrp', +e.target.value || 0)} /></Field>;
      case 'lowStock':
        return <Field key={field} label={L(field)}><Input inputMode="decimal" value={f.lowStock} onChange={(e) => up('lowStock', +e.target.value || 0)} /></Field>;
      case 'brand':
        return <Field key={field} label={L(field)}><Input value={f.brand ?? ''} onChange={(e) => up('brand', e.target.value)} /></Field>;
      case 'barcode':
        return <Field key={field} label={L(field)}><Input value={f.barcode ?? ''} onChange={(e) => up('barcode', e.target.value)} /></Field>;
      case 'sku':
        return <Field key={field} label={L(field)}><Input value={f.sku} onChange={(e) => up('sku', e.target.value)} /></Field>;
      case 'hsn':
        return <Field key={field} label={L(field)}><Input value={f.hsn ?? ''} onChange={(e) => up('hsn', e.target.value)} /></Field>;
      case 'vendor':
        return (
          <Field key={field} label={L(field)}>
            <Select value={f.vendorId ?? ''} onChange={(e) => up('vendorId', e.target.value)}>
              <option value="">—</option>{vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </Select>
          </Field>
        );
      case 'rack':
        return <Field key={field} label={L(field)}><Input value={f.rack ?? ''} onChange={(e) => up('rack', e.target.value)} /></Field>;
      case 'station':
        return <Field key={field} label={L(field)} hint="Kitchen / Tandoor / Mithai Counter / Packing — live screens par item yahi jayega"><Input value={f.station ?? ''} onChange={(e) => up('station', e.target.value)} placeholder="Kitchen" /></Field>;
      case 'salt':
        return <Field key={field} label={L(field)}><Input value={f.salt ?? ''} onChange={(e) => up('salt', e.target.value)} placeholder="Paracetamol, Amoxicillin…" /></Field>;
      case 'batch':
        return <Field key={field} label={L(field)}><Input value={f.batch ?? ''} onChange={(e) => up('batch', e.target.value)} /></Field>;
      case 'expiry':
        return <Field key={field} label={L(field)}><Input type="date" value={f.expiry ?? ''} onChange={(e) => up('expiry', e.target.value)} /></Field>;
      case 'daysSupply':
        return <Field key={field} label={L(field)}><Input inputMode="numeric" value={f.daysSupply ?? ''} onChange={(e) => up('daysSupply', +e.target.value || undefined)} placeholder="30" /></Field>;
      case 'schedule':
        return (
          <Field key={field} label={L(field)} hint="H / H1 / X wali dawai par bill par prescription (Rx) ka nishan lagega">
            <Select value={scheduleTagOf(f.tags)} onChange={(e) => up('tags', withScheduleTag(f.tags, e.target.value))}>
              <option value="">Koi flag nahi — aam dawai</option>
              <option value="OTC">OTC — bina prescription aam bikri</option>
              <option value="H">Schedule H — prescription jaruri</option>
              <option value="H1">Schedule H1 — register me entry jaruri</option>
              <option value="X">Schedule X — sakht niyam</option>
            </Select>
          </Field>
        );
      case 'warranty':
        return <Field key={field} label={L(field)} hint="Bill par is item ki warranty itne mahine default milegi"><Input inputMode="numeric" value={f.warrantyMonths ?? ''} onChange={(e) => up('warrantyMonths', +e.target.value || undefined)} placeholder="12" /></Field>;
      case 'variants': {
        // Variants editor sirf un systems me jahan variants chalte hain —
        // ya jahan product par pehle se variants saved hain (data hamesha dikhe).
        if (!caps('variants') && !(f.variants?.length)) return null;
        return (
          <div key={field} className="sm:col-span-2 rounded-xl border border-line p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink3">{L(field)}</p>
              <button type="button" className="btn-soft px-2 py-1 text-[11px]" onClick={() => up('variants', [...(f.variants ?? []), { name: '', price: f.price, stock: f.stock }])}>{tt('+ Add')}</button>
            </div>
            {(f.variants ?? []).length === 0 && <p className="text-[11px] text-ink3">Jaise Size: S / M / L / XL, Colour: Red / Blue, ya Pack: Half / Full — har variant ka apna rate.</p>}
            {(f.variants ?? []).map((v, i) => (
              <div key={i} className="mb-1.5 flex items-center gap-2">
                <Input className="h-8 min-w-0 flex-1 text-xs" placeholder="Variant naam — M, Red, Large…" value={v.name}
                  onChange={(e) => up('variants', (f.variants ?? []).map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <Input className="h-8 w-24 text-center font-mono text-xs" inputMode="decimal" value={v.price}
                  onChange={(e) => up('variants', (f.variants ?? []).map((x, j) => (j === i ? { ...x, price: +e.target.value || 0 } : x)))} />
                <button type="button" className="rounded-lg p-1 text-ink3 hover:text-bad" onClick={() => up('variants', (f.variants ?? []).filter((_, j) => j !== i))}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        );
      }
      case 'foodMenu': {
        // RMS menu engineering: veg/non-veg chinh, mirch, prep time,
        // chef special, sold-out aur keemat wale add-ons — sab ek dibbe me.
        const setAddons = (list: { id: string; name: string; price: number }[]) => up('addons', list);
        return (
          <div key={field} className="sm:col-span-2 rounded-xl border border-line p-3 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink3">{L(field)}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={tt('Veg / Non-veg')}>
                <Select value={f.foodType ?? ''} onChange={(e) => up('foodType', (e.target.value || undefined) as any)}>
                  <option value="">{tt('Not set')}</option>
                  <option value="veg">{tt('Veg')}</option>
                  <option value="nonveg">{tt('Non-veg')}</option>
                  <option value="egg">{tt('Egg')}</option>
                </Select>
              </Field>
              <Field label={tt('Spice level')}>
                <Select value={String(f.spiceLevel ?? 0)} onChange={(e) => up('spiceLevel', +e.target.value || undefined)}>
                  <option value="0">{tt('No spice')}</option>
                  <option value="1">{tt('Mild')}</option>
                  <option value="2">{tt('Medium spicy')}</option>
                  <option value="3">{tt('Very spicy')}</option>
                </Select>
              </Field>
              <Field label={tt('Prep time (minutes)')}>
                <Input inputMode="numeric" value={f.prepMins ?? ''} onChange={(e) => up('prepMins', +e.target.value || undefined)} placeholder="15" />
              </Field>
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-bold text-ink2">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" className="h-4 w-4" checked={!!f.chefSpecial} onChange={(e) => up('chefSpecial', e.target.checked || undefined)} />
                {tt('Chef special')}
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" className="h-4 w-4" checked={!!f.soldOut} onChange={(e) => up('soldOut', e.target.checked || undefined)} />
                {tt('Sold out today')}
              </label>
            </div>
            <Field label={tt('Combo / meal deal note')}>
              <Input value={f.comboNote ?? ''} onChange={(e) => up('comboNote', e.target.value || undefined)} placeholder={tt('e.g. Burger + Fries + Coke combo')} />
            </Field>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink3">{tt('Add-ons (extra charges)')}</p>
                <button type="button" className="btn-soft px-2 py-1 text-[11px]" onClick={() => setAddons([...(f.addons ?? []), { id: `ad_${Math.random().toString(36).slice(2, 8)}`, name: '', price: 0 }])}>{tt('+ Add')}</button>
              </div>
              {(f.addons ?? []).length === 0 && <p className="text-[11px] text-ink3">{tt('Like Extra Cheese, Extra Butter, Extra Paneer — each with its own price.')}</p>}
              {(f.addons ?? []).map((a, i) => (
                <div key={a.id} className="mb-1.5 flex items-center gap-2">
                  <Input className="h-8 min-w-0 flex-1 text-xs" placeholder={tt('Add-on name — Extra Cheese…')} value={a.name}
                    onChange={(e) => setAddons((f.addons ?? []).map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <Input className="h-8 w-24 text-center font-mono text-xs" inputMode="decimal" value={a.price}
                    onChange={(e) => setAddons((f.addons ?? []).map((x, j) => (j === i ? { ...x, price: +e.target.value || 0 } : x)))} />
                  <button type="button" className="rounded-lg p-1 text-ink3 hover:text-bad" onClick={() => setAddons((f.addons ?? []).filter((_, j) => j !== i))}><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          </div>
        );
      }
      default:
        return null;
    }
  };

  return (
    <>
      <Modal
        open={!!product}
        onClose={onClose}
        wide
        title={f.id ? tf('Edit {term}', { term: terms.product }) : tf('New {term}', { term: terms.product })}
        footer={
          <div className="flex gap-2">
            <button className="btn-ghost flex-1" onClick={onClose}>
              {tt('Cancel')}
            </button>
            {/* Grid view / editor se delete ka raasta pehle tha hi nahi —
                sirf list view ke chhote icon se hota tha (owner bug). */}
            {f.id && onDelete && (
              <button className="btn-ghost flex-1 border-bad/40 text-bad" disabled={busy}
                onClick={() => { if (window.confirm(`${f.name} delete karein? (Undo toast se wapas aa jayega)`)) onDelete(f); }}>
                <Trash2 size={14} className="mr-1 inline" />{tt('Delete')}
              </button>
            )}
            <button className="btn-primary flex-1" disabled={busy}
              onClick={async () => { if (busy) return; setBusy(true); try { await onSave(f); } finally { setBusy(false); } }}>
              {busy ? tt('Saving…') : tf('Save {term}', { term: terms.product })}
            </button>
          </div>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {/* Product Image Selector Card */}
          <div className="sm:col-span-2 rounded-2xl border border-line bg-surface2/40 p-3.5 flex items-center gap-4">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-brand/40 bg-surface shadow-sm flex items-center justify-center">
              <ProductImage src={f.image} alt={f.name} emojiClassName="text-3xl" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-ink">{tt('Product Image / Photo')}</p>
              <p className="text-[11px] text-ink3 truncate mt-0.5">
                {f.image
                  ? f.image.startsWith('data:')
                    ? tt('Local uploaded photo')
                    : f.image.startsWith('http')
                    ? f.image
                    : f.image.startsWith('icon:') ? tf('Icon: {name}', { name: f.image.slice(5) }) : tt('Icon selected')
                  : tt('No photo selected (displays by default)')}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setImageModalOpen(true)}
                  className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5 shadow-none"
                >
                  <Camera size={13} /> {tt('Choose / Upload Photo')}
                </button>
                {f.image && (
                  <button
                    type="button"
                    onClick={() => up('image', '')}
                    className="btn-ghost text-xs py-1.5 px-2.5 flex items-center gap-1 text-bad hover:border-bad/40"
                  >
                    <Trash2 size={13} /> {tt('Remove')}
                  </button>
                )}
                {aiOn && f.image?.startsWith('data:') && (
                  <button
                    type="button"
                    className="btn-soft text-xs py-1.5 px-2.5 flex items-center gap-1"
                    onClick={async () => {
                      toast('AI photo dekh raha hai…');
                      const r = await aiVisionJson(f.image, 'Is product photo ko dekho. Sirf JSON do: {"name":"product ka naam (English/Hinglish)","category":"category","priceGuess":number} — priceGuess Bharat me aam MRP ka andaz, nahi pata to 0.');
                      if (!r.ok) { toast(r.message, 'err'); return; }
                      const j = r.json as any;
                      if (j?.name) up('name', String(j.name));
                      if (j?.category) up('category', String(j.category));
                      if (j?.priceGuess > 0 && !f.price) up('price', +j.priceGuess);
                      toast('AI ne naam/category bhar diya — check karke save karo');
                    }}
                  >
                    <Sparkles size={13} /> AI se photo pehchano
                  </button>
                )}
              </div>
            </div>
          </div>

          <Field label={tt('Name')} className="sm:col-span-2">
            <Input value={f.name} onChange={(e) => up('name', e.target.value)} autoFocus />
          </Field>
          <Field label={tt('Item type')}>
            <Select
              value={f.kind ?? 'product'}
              onChange={(e) => {
                const kind = e.target.value as 'product' | 'service';
                up('kind', kind);
                if (kind === 'service') up('trackStock', false);
              }}
            >
              <option value="product">{tt('Product — stock item')}</option>
              <option value="service">{tt('Service — no stock (haircut, repair, labour)')}</option>
            </Select>
          </Field>
          <div className="hidden sm:block" />
          {/* ── CORE — har dukaan ke buniyadi fields ── */}
          {layout.core.map(renderField)}
          {(f.kind ?? 'product') === 'service' && (
            <>
              <Field label={tt('Duration (minutes)')}><Input inputMode="numeric" value={f.durationMin ?? ''} onChange={(e) => up('durationMin', +e.target.value || undefined)} placeholder="30" /></Field>
              <Field label={tt('Staff commission %')}><Input inputMode="decimal" value={f.commissionPct ?? ''} onChange={(e) => up('commissionPct', +e.target.value || undefined)} placeholder="40" /></Field>
              {system.id === 'garage' && (
                <Field label={tt('Next service due (days)')}><Input inputMode="numeric" value={f.serviceDueDays ?? ''} onChange={(e) => up('serviceDueDays', +e.target.value || undefined)} placeholder="90" /></Field>
              )}
              <div className="sm:col-span-2 rounded-xl border border-line p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-ink3">Service me lagne wala samaan (consumables) — bill hote hi stock katega</p>
                  <button type="button" className="btn-soft px-2 py-1 text-[11px]" onClick={() => up('consumables', [...(f.consumables ?? []), { productId: '', qty: 1 }])}>{tt('+ Add')}</button>
                </div>
                {(f.consumables ?? []).length === 0 && <p className="text-[11px] text-ink3">Kuch nahi set — jaise ek facial me 20 ml serum, hair spa me oil.</p>}
                {(f.consumables ?? []).map((c, i) => (
                  <div key={i} className="mb-1.5 flex items-center gap-2">
                    <Select className="h-8 min-w-0 flex-1 text-xs" value={c.productId}
                      onChange={(e) => up('consumables', (f.consumables ?? []).map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)))}>
                      <option value="">Product chunein…</option>
                      {stockOptions.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
                    </Select>
                    <Input className="h-8 w-20 text-center font-mono text-xs" inputMode="decimal" value={c.qty}
                      onChange={(e) => up('consumables', (f.consumables ?? []).map((x, j) => (j === i ? { ...x, qty: +e.target.value || 0 } : x)))} />
                    <button type="button" className="rounded-lg p-1 text-ink3 hover:text-bad" onClick={() => up('consumables', (f.consumables ?? []).filter((_, j) => j !== i))}><Trash2 size={13} /></button>
                  </div>
                ))}
              </div>
            </>
          )}
          {caps('packages') && (
            <>
              <Field label={tt('Package visits (0 = package nahi)')}><Input inputMode="numeric" value={f.packageVisits ?? ''} onChange={(e) => up('packageVisits', +e.target.value || undefined)} placeholder="10" /></Field>
              <Field label="Package kis service ke liye hai">
                <Select value={f.packageServiceId ?? ''} onChange={(e) => up('packageServiceId', e.target.value || undefined)}>
                  <option value="">— Yahi item (agar service hai) —</option>
                  {serviceOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </Field>
            </>
          )}
          {/* ── TRADE — sirf is dukaan ke matlab ke fields ── */}
          {layout.trade.length > 0 && (
            <div className="sm:col-span-2 mt-1 flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-brand">{system.short} ke khaas fields</span>
              <span className="h-px flex-1 bg-line" />
            </div>
          )}
          {layout.trade.map(renderField)}
          {['kg', 'g', 'l', 'ml'].includes(String(f.unit)) && (
            <div className="sm:col-span-2 rounded-xl border border-brand/30 bg-brand/5 p-3 text-[11px] text-ink2">
              <p className="font-bold text-ink">{tt('POS weight packs')}</p>
              Kirana aur sweets billing par 250 gram / 500 gram / 750 gram / 1 kg (ya ml / liter) ke buttons aaenge. Custom wazan bhi type ho sakta hai.
            </div>
          )}
          {purch && (
            <div className="sm:col-span-2 rounded-xl border border-line bg-surface2/40 p-3 text-[11px] text-ink2">
              <p className="font-bold text-ink">{tt('Supplier rate memory')}</p>
              <p className="mt-0.5">
                {tt('Last bought:')} <b className="text-ink">{money(purch.lastCost, s.currency)}</b> {tt('from')} {purch.lastVendor} · {dt(purch.lastTs)} ({purch.lastPoNo})
                {purch.cheapestCost < purch.lastCost && <> · sabse sasta kabhi: <b className="text-ok">{money(purch.cheapestCost, s.currency)}</b> {tt('from')} {purch.cheapestVendor}</>}
                {' '}· kul {purch.times} baar kharida
              </p>
            </div>
          )}
          {/* ── AUR DETAILS — band dibba; bhare hue fields header me dikhte hain ── */}
          <div className="sm:col-span-2 rounded-xl border border-line">
            <button type="button" className="flex w-full items-center gap-2 px-3 py-2.5 text-left" onClick={() => setMoreOpen(!moreOpen)}>
              <ChevronDown size={15} className={cx('shrink-0 text-ink3 transition-transform', moreOpen && 'rotate-180')} />
              <span className="text-xs font-bold text-ink">Aur details <span className="font-medium text-ink3">(chaaho to)</span></span>
              {!moreOpen && filledMore.length > 0 && (
                <span className="ml-auto truncate text-[11px] text-ink3">
                  {filledMore.length} bhare hue: {filledMore.map((x) => L(x)).join(', ')}
                </span>
              )}
            </button>
            {moreOpen && (
              <div className="grid gap-3 border-t border-line p-3 sm:grid-cols-2">
                {layout.more.map(renderField)}
              </div>
            )}
          </div>
          <div className="space-y-2 sm:col-span-2 pt-2 border-t border-line">
            <Toggle checked={f.active} onChange={(v) => up('active', v)} label={tt('Active in POS')} hint={tt('Visible on terminal billing screen')} />
            <Toggle checked={f.trackStock} onChange={(v) => up('trackStock', v)} label={tt('Track stock')} hint={tt('Deduct quantity automatically on each sale')} />
            <Toggle checked={!!f.favorite} onChange={(v) => up('favorite', v)} label={tt('Favourite')} hint={tt('Pin to top favourites row')} />
          </div>
        </div>
      </Modal>

      <CategoryManager open={catMgrOpen} onClose={() => setCatMgrOpen(false)} />
      <ImagePickerModal
        open={imageModalOpen}
        onClose={() => setImageModalOpen(false)}
        value={f.image}
        productName={f.name || 'Product'}
        onSelect={(img) => up('image', img || '')}
      />
    </>
  );
}

function AdjustModal({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const tt = useT();
  const [qty, setQty] = useState('');
  const [type, setType] = useState<'purchase' | 'adjust' | 'damage' | 'return'>('purchase');
  if (!product) return null;
  const apply = async (sign: number) => {
    const n = parseFloat(qty) || 0;
    if (!n) return toast(tt('Enter a quantity'), 'err');
    const after = +(product.stock + sign * n).toFixed(3);
    await db.products.update(product.id, { stock: after, updatedAt: Date.now() });
    await addStockLog(product.id, product.name, type, sign * n, product.stock, after, 'manual');
    toast(tf('Stock updated → {stock}', { stock: after })); setQty(''); onClose();
  };
  return (
    <Modal open={!!product} onClose={onClose} title={tf('Adjust stock · {name}', { name: product.name })}>
      <p className="mb-3 text-center font-mono text-3xl font-extrabold text-brand">{product.stock} <span className="text-sm text-ink3">{product.unit}</span></p>
      <Field label={tt('Quantity')}><Input inputMode="decimal" autoFocus value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
      <div className="mt-2 flex flex-wrap gap-1.5">{[1, 5, 10, 25, 50, 100].map((n) => <button key={n} className="chip" onClick={() => setQty(String(n))}>+{n}</button>)}</div>
      <Field label={tt('Reason')} className="mt-3">
        <Select value={type} onChange={(e) => setType(e.target.value as any)}>
          <option value="purchase">{tt('Purchase / restock')}</option><option value="adjust">{tt('Manual correction')}</option>
          <option value="damage">{tt('Damage / expiry')}</option><option value="return">{tt('Customer return')}</option>
        </Select>
      </Field>
      <div className="mt-4 flex gap-2">
        <button className="btn-danger flex-1" onClick={() => apply(-1)}>{tt('− Remove')}</button>
        <button className="btn-primary flex-1" onClick={() => apply(1)}>{tt('+ Add')}</button>
      </div>
    </Modal>
  );
}

function InvRow({ p, brandText, currency, expiryDays, hideCost, checked, onCheck, onEdit, onAdjust, onFav, onQuickDelta, onDelete }: any) {
  const tt = useT();
  const st = stockState(p); const ex = expiryState(p, expiryDays);
  const margin = p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : 0;
  return (
    <div className="flex h-full items-center gap-2.5 border-b border-line px-3 hover:bg-surface2/50 overflow-hidden">
      <input type="checkbox" className="h-4 w-4 shrink-0 accent-cyan-400" checked={checked} onChange={(e) => onCheck(e.target.checked)} />
      <button onClick={onFav} className="shrink-0"><Star size={13} className={p.favorite ? 'fill-warn text-warn' : 'text-ink3'} /></button>
      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-surface2 border border-line/60 flex items-center justify-center">
        <ProductImage src={p.image} alt={p.name} emojiClassName="text-base" />
      </div>
      <button onClick={onEdit} className="min-w-0 flex-1 text-left">
        <p className="truncate text-sm font-semibold text-ink">{p.name}</p>
        <p className="truncate text-[11px] text-ink3">{p.sku}{brandText ? ' · ' + brandText : ''} · {p.category}{p.batch ? ' · B:' + p.batch : ''}</p>
      </button>
      {ex === 'expired' && <Badge tone="bad">{tt('expired')}</Badge>}
      {ex === 'soon' && <Badge tone="warn">{tt('expiring')}</Badge>}
      {!hideCost && <span className="hidden w-16 shrink-0 text-right font-mono text-xs text-ink3 lg:block">{money(p.cost, currency)}</span>}
      <span className="w-20 shrink-0 text-right font-mono text-sm text-ink">{money(p.price, currency)}</span>
      {!hideCost && <span className={cx('hidden w-12 shrink-0 text-right font-mono text-xs lg:block', margin < 10 ? 'text-bad' : margin < 25 ? 'text-warn' : 'text-ok')}>{margin.toFixed(0)}%</span>}
      <div className="flex shrink-0 items-center gap-1">
        {p.trackStock && (
          <button type="button" onClick={() => onQuickDelta(-1)} className="hidden h-6 w-6 place-items-center rounded-md border border-line text-xs font-bold text-ink3 hover:border-brand hover:text-ink sm:grid">−</button>
        )}
        <button onClick={onAdjust} className={cx('w-16 shrink-0 text-center font-mono text-sm font-bold', st === 'out' ? 'text-bad' : st === 'low' ? 'text-warn' : 'text-ink')}>{p.stock} {p.unit}</button>
        {p.trackStock && (
          <button type="button" onClick={() => onQuickDelta(1)} className="hidden h-6 w-6 place-items-center rounded-md border border-line text-xs font-bold text-ink3 hover:border-brand hover:text-ink sm:grid">+</button>
        )}
      </div>
      <button className="shrink-0 rounded-lg p-1.5 text-ink3 hover:text-brand" onClick={onEdit}><Pencil size={14} /></button>
      <button className="shrink-0 rounded-lg p-1.5 text-ink3 hover:text-bad" onClick={onDelete}><Trash2 size={14} /></button>
    </div>
  );
}

function BulkEdit({ open, onClose, ids, onDone }: { open: boolean; onClose: () => void; ids: string[]; onDone: () => void }) {
  const tt = useT();
  const [op, setOp] = useState('price-pct');
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = async () => {
    const n = parseFloat(val);
    if (op !== 'category' && op !== 'active-on' && op !== 'active-off' && op !== 'fav-on' && !Number.isFinite(n)) return toast(tt('Enter a value'), 'err');
    setBusy(true);
    const items = await db.products.bulkGet(ids);
    const updates = items.filter(Boolean).map((p: any) => {
      const u: any = { ...p, updatedAt: Date.now() };
      switch (op) {
        case 'price-pct': u.price = +(p.price * (1 + n / 100)).toFixed(2); break;
        case 'price-set': u.price = n; break;
        case 'margin': u.price = +(p.cost * (1 + n / 100)).toFixed(2); break;
        case 'cost-pct': u.cost = +(p.cost * (1 + n / 100)).toFixed(2); break;
        case 'gst': u.gst = n; break;
        case 'low': u.lowStock = n; break;
        case 'stock-add': u.stock = +(p.stock + n).toFixed(3); break;
        case 'stock-set': u.stock = n; break;
        case 'category': u.category = val || p.category; break;
        case 'active-on': u.active = true; break;
        case 'active-off': u.active = false; break;
        case 'fav-on': u.favorite = true; break;
      }
      return u;
    });
    await db.products.bulkPut(updates);
    await logActivity('bulk', `Bulk update (${op}) on ${updates.length} products`);
    setBusy(false); toast(tf('{count} products updated', { count: updates.length })); onDone();
  };

  return (
    <Modal open={open} onClose={onClose} title={tf('Bulk edit · {count} items', { count: ids.length })}
      footer={<button className="btn-primary w-full" disabled={busy} onClick={apply}>{busy ? tt('Applying…') : tf('Apply to {count} items', { count: ids.length })}</button>}>
      <Field label={tt('Operation')}>
        <Select value={op} onChange={(e) => setOp(e.target.value)}>
          <option value="price-pct">{tt('Change price by %')}</option>
          <option value="price-set">{tt('Set price to')}</option>
          <option value="margin">{tt('Set price from cost + margin %')}</option>
          <option value="cost-pct">{tt('Change cost by %')}</option>
          <option value="gst">{tt('Set GST %')}</option>
          <option value="low">{tt('Set low-stock level')}</option>
          <option value="stock-add">{tt('Add to stock')}</option>
          <option value="stock-set">{tt('Set stock to')}</option>
          <option value="category">{tt('Change category')}</option>
          <option value="active-on">{tt('Mark active')}</option>
          <option value="active-off">{tt('Mark inactive')}</option>
          <option value="fav-on">{tt('Mark favourite')}</option>
        </Select>
      </Field>
      {!['active-on', 'active-off', 'fav-on'].includes(op) && (
        <Field label={tt('Value')} className="mt-3"><Input value={val} onChange={(e) => setVal(e.target.value)} placeholder={op === 'category' ? tt('New category') : 'e.g. 10'} autoFocus /></Field>
      )}
      <p className="mt-3 rounded-xl border border-warn/30 bg-warn/10 p-3 text-[11px] text-warn">
        {tt("Bulk changes are written straight to your local database. Take a backup first if you're unsure.")}
      </p>
    </Modal>
  );
}
