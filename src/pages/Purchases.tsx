import { useCatalog } from '@/hooks/useCatalog';
import { useMemo, useState } from 'react';
import { Plus, Truck, Check, Trash2, Download, PackageCheck, X, Camera, Send, FileJson } from 'lucide-react';
import { licenceState } from '@/lib/pharmacy';
import { waLink } from '@/lib/receipt';
import { useUnlocked } from '@/lib/integrations';
import { aiVisionJson } from '@/lib/integrationsActions';
import { usePOs, useVendors } from '@/hooks/useData';
import { db, uid, addStockLog, logActivity } from '@/db/db';
import { money, moneyShort, num, dt } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { Card, Stat, Modal, Field, Input, Select, Empty, Badge, Tabs, SearchBar } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { toast } from '@/store/ui';
import type { POItem, PurchaseOrder } from '@/db/types';

export default function Purchases() {
  const pos = usePOs() || [];
  const vendors = useVendors() || [];
  const { products } = useCatalog();
  const s = useSettings();
  const tt = useT();
  const [tab, setTab] = useState('all');
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<PurchaseOrder | null>(null);

  const list = pos.filter((p: PurchaseOrder) => tab === 'all' || p.status === tab);
  const pending = pos.filter((p: PurchaseOrder) => ['ordered', 'partial', 'draft'].includes(p.status));
  const spend = pos.filter((p: PurchaseOrder) => p.status === 'received').reduce((t: number, p: PurchaseOrder) => t + p.total, 0);

  const receive = async (po: PurchaseOrder) => {
    // Drug-licence check: sirf WARNING — receive kabhi rukta nahi
    // (Freedom First). Malik chahe to khud vendor badal le.
    const vendor = vendors.find((v: any) => v.id === po.vendorId);
    if (vendor && licenceState(vendor) === 'expired') {
      toast(`⚠ ${vendor.name} ka drug licence EXPIRE ho chuka hai (${vendor.licenceValidTill}) — phir bhi stock receive ho gaya. Licence renew karwayein.`, 'err');
    } else if (vendor && licenceState(vendor) === 'expiring') {
      toast(`⚠ ${vendor.name} ka licence jald expire hoga (${vendor.licenceValidTill})`);
    }
    await db.transaction('rw', [db.products, db.purchaseOrders, db.stockLogs, db.activity], async () => {
      for (const it of po.items) {
        const p = await db.products.get(it.productId);
        if (!p) continue;
        const after = +(p.stock + it.qty).toFixed(3);
        await db.products.update(p.id, { stock: after, cost: it.cost || p.cost, updatedAt: Date.now() });
        await addStockLog(p.id, p.name, 'purchase', it.qty, p.stock, after, po.poNo);
      }
      await db.purchaseOrders.update(po.id, { status: 'received', receivedAt: Date.now(), items: po.items.map((i) => ({ ...i, received: i.qty })) });
    });
    await logActivity('purchase', `Received ${po.poNo} · ₹${po.total}`);
    toast(tt('Stock received')); setDetail(null);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Purchase orders')} value={num(pos.length)} icon={<Truck size={16} />} />
        <Stat label={tt('Pending')} value={num(pending.length)} tone="warn" />
        <Stat label={tt('Received spend')} value={moneyShort(spend, s.currency)} tone="ok" />
        <Stat label={tt('Open value')} value={moneyShort(pending.reduce((t: number, p: PurchaseOrder) => t + p.total, 0), s.currency)} />
      </div>

      <Card className="flex flex-wrap items-center gap-2">
        <Tabs active={tab} onChange={setTab} tabs={[
          { id: 'all', label: tt('All') }, { id: 'draft', label: tt('Draft') }, { id: 'ordered', label: tt('Ordered') },
          { id: 'received', label: tt('Received') }, { id: 'cancelled', label: tt('Cancelled') },
        ]} />
        <button className="btn-primary ml-auto" onClick={() => setOpen(true)}><Plus size={16} /> {tt('New PO')}</button>
        <button className="btn-ghost" onClick={() => downloadCSV('purchase-orders.csv', pos.map((p: PurchaseOrder) => ({ po: p.poNo, vendor: p.vendorName, items: p.items.length, total: p.total, status: p.status, created: dt(p.createdAt) })))}><Download size={15} /></button>
      </Card>

      {list.length === 0 ? <Empty title={tt('No purchase orders')} sub={tt('Create one to restock from a vendor.')} /> : (
        <div className="space-y-2">
          {list.map((p: PurchaseOrder) => (
            <Card key={p.id} className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-bold text-ink">{p.poNo} <Badge tone={p.status === 'received' ? 'ok' : p.status === 'cancelled' ? 'bad' : 'warn'}>{p.status}</Badge></p>
                <p className="text-[11px] text-ink3">{p.vendorName} · {tf('{count} items', { count: p.items.length })} · {dt(p.createdAt)}</p>
              </div>
              <span className="font-mono text-sm font-bold text-ink">{money(p.total, s.currency)}</span>
              <div className="flex gap-1">
                <button className="btn-ghost px-2 py-1.5" onClick={() => setDetail(p)}>{tt('View')}</button>
                {p.status !== 'received' && p.status !== 'cancelled' && <button className="btn-primary px-2 py-1.5" onClick={() => receive(p)}><PackageCheck size={14} /></button>}
                <button className="btn-ghost px-2 py-1.5" onClick={async () => { await db.purchaseOrders.delete(p.id); toast(tt('Deleted')); }}><Trash2 size={14} /></button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <POBuilder open={open} onClose={() => setOpen(false)} vendors={vendors} products={products} count={pos.length} />
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.poNo} wide
        footer={detail && detail.status !== 'received' && <button className="btn-primary w-full" onClick={() => receive(detail)}><Check size={15} /> {tt('Receive all & update stock')}</button>}>
        {detail && (
          <div>
            <table className="w-full text-xs">
              <thead><tr><th className="th">{tt('Item')}</th><th className="th text-right">{tt('Qty')}</th><th className="th text-right">{tt('Cost')}</th><th className="th text-right">{tt('Total')}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {detail.items.map((i, k) => (
                  <tr key={k}><td className="td text-ink">{i.name}</td><td className="td text-right">{i.qty}</td>
                    <td className="td text-right font-mono">{money(i.cost, s.currency)}</td><td className="td text-right font-mono text-ink">{money(i.qty * i.cost, s.currency)}</td></tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <span className="text-[11px] font-bold uppercase tracking-wide text-ink3">Distributor ko bhejo:</span>
              <button className="btn-soft px-2 py-1.5 text-[11px]" onClick={() => downloadCSV(`${detail.poNo}.csv`, detail.items.map((i) => ({ item: i.name, qty: i.qty, rate: i.cost, amount: +(i.qty * i.cost).toFixed(2) })))}><Download size={13} /> CSV</button>
              <button className="btn-soft px-2 py-1.5 text-[11px]" onClick={() => {
                const blob = new Blob([JSON.stringify({ poNo: detail.poNo, shop: s.shopName, vendor: detail.vendorName, total: detail.total, items: detail.items.map((i) => ({ name: i.name, qty: i.qty, cost: i.cost })) }, null, 2)], { type: 'application/json' });
                const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${detail.poNo}.json`; a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 4000);
              }}><FileJson size={13} /> JSON</button>
              {(() => { const v = vendors.find((x: any) => x.id === detail.vendorId); return v?.phone ? (
                <button className="btn-primary px-2 py-1.5 text-[11px]" onClick={() => window.open(waLink(v.phone, `Namaste, ${s.shopName} se naya order ${detail.poNo}:\n${detail.items.map((i) => `• ${i.name} × ${i.qty}`).join('\n')}\nTotal: ${money(detail.total, s.currency)}\nKripya confirm karein.`), '_blank')}><Send size={13} /> {tt('WhatsApp order')}</button>
              ) : null; })()}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function POBuilder({ open, onClose, vendors, products, count }: any) {
  const s = useSettings();
  const tt = useT();
  const geminiOn = useUnlocked('gemini');
  const [scanning, setScanning] = useState(false);
  const [vendorId, setVendorId] = useState('');
  const [items, setItems] = useState<POItem[]>([]);
  const [q, setQ] = useState('');

  // Supplier bill ki photo → AI line items → EDITABLE draft (save se
  // pehle har line badal sakte hain). Gemini na juda ho to button hi
  // nahi dikhta — baaki integrations ki tarah gated.
  const scanBill = async (file: File) => {
    setScanning(true);
    try {
      const dataUrl = await new Promise<string>((res, rej) => {
        const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file);
      });
      const out = await aiVisionJson(dataUrl, 'Is supplier bill / invoice ki photo se saare line items nikalo. Sirf JSON do: {"items":[{"name":"...","qty":1,"rate":0}]}. Qty number, rate per-unit price number rakho.');
      const parsed: { name: string; qty: number; rate: number }[] = out.json?.items ?? [];
      if (!out.ok || !parsed.length) { toast(out.message || 'Bill se items nahi padh paye — photo saaf karke dobara try karein', 'err'); return; }
      const draft: POItem[] = parsed.map((it) => {
        const match = products.find((p: any) => p.name.toLowerCase() === String(it.name).toLowerCase())
          || products.find((p: any) => p.name.toLowerCase().includes(String(it.name).toLowerCase().slice(0, 8)));
        return { productId: match?.id ?? '', name: String(it.name), qty: +it.qty || 1, cost: +it.rate || match?.cost || 0, received: 0 };
      });
      setItems([...items, ...draft]);
      toast(`${draft.length} items bill se draft me aa gaye — check karke save karein`);
    } finally { setScanning(false); }
  };
  const matches = useMemo(() => q.trim() ? products.filter((p: any) => p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : [], [q, products]);
  const total = items.reduce((t, i) => t + i.qty * i.cost, 0);
  const vendor = vendors.find((v: any) => v.id === vendorId);

  const save = async (status: 'draft' | 'ordered') => {
    if (!vendorId) return toast(tt('Select a vendor'), 'err');
    if (!items.length) return toast(tt('Add at least one item'), 'err');
    await db.purchaseOrders.add({
      id: uid('po_'), poNo: 'PO-' + String(count + 1).padStart(4, '0'), vendorId, vendorName: vendor?.name ?? '',
      items, status, total, paid: 0, createdAt: Date.now(),
    });
    toast(tt('Purchase order created')); setItems([]); setVendorId(''); onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={tt('New purchase order')} wide
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={() => save('draft')}>{tt('Save draft')}</button><button className="btn-primary flex-1" onClick={() => save('ordered')}>{tf('Place order · {amount}', { amount: money(total, s.currency) })}</button></div>}>
      <Field label={tt('Vendor')}>
        <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
          <option value="">{tt('Select vendor…')}</option>{vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </Select>
      </Field>
      {geminiOn && (
        <label className="btn-soft mt-3 w-full cursor-pointer justify-center">
          <Camera size={15} /> {scanning ? 'Bill padh rahe hain…' : 'Bill ki photo se entry (AI)'}
          <input type="file" accept="image/*" capture="environment" className="hidden" disabled={scanning}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) scanBill(f); e.target.value = ''; }} />
        </label>
      )}
      <div className="mt-3"><SearchBar value={q} onChange={setQ} placeholder={tt('Search products to add…')} /></div>
      {matches.length > 0 && (
        <div className="mt-2 space-y-1">
          {matches.map((p: any) => (
            <button key={p.id} className="flex w-full items-center gap-2 rounded-lg border border-line px-3 py-2 text-left text-xs hover:border-brand/50"
              onClick={() => { setItems([...items, { productId: p.id, name: p.name, qty: Math.max(1, p.lowStock * 2 - p.stock), cost: p.cost, received: 0 }]); setQ(''); }}>
              <span className="flex-1 truncate text-ink">{p.name}</span><span className="text-ink3">{tf('Stock {count}', { count: p.stock })}</span>
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 space-y-1.5">
        {items.map((i, k) => (
          <div key={k} className="flex items-center gap-2 rounded-xl border border-line p-2">
            <span className="min-w-0 flex-1 truncate text-xs text-ink">{i.name}</span>
            <Input className="w-16 py-1 text-center text-xs" value={i.qty} onChange={(e) => setItems(items.map((x, j) => j === k ? { ...x, qty: +e.target.value || 0 } : x))} />
            <Input className="w-20 py-1 text-center text-xs" value={i.cost} onChange={(e) => setItems(items.map((x, j) => j === k ? { ...x, cost: +e.target.value || 0 } : x))} />
            <button className="text-ink3 hover:text-bad" onClick={() => setItems(items.filter((_, j) => j !== k))}><X size={14} /></button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
