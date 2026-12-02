import { useEffect, useState } from 'react';
import { Plus, Utensils, Users, QrCode, CloudUpload } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTables, useHolds } from '@/hooks/useData';
import { db, uid } from '@/db/db';
import { Card, Stat, Modal, Field, Input, Empty } from '@/components/ui';
import { useCart } from '@/store/cart';
import { useSettings, useShop } from '@/store/settings';
import { useCloud } from '@/store/cloud';
import { useCatalog } from '@/hooks/useCatalog';
import { liveGate } from '@/lib/live/engine';
import { encodeQrCfg, menuSnapshot, publishMenuSnapshot, qrOrderUrl } from '@/lib/qrorder';
import { printHTML } from '@/lib/receipt';
import { toast } from '@/store/ui';
import { cx } from '@/lib/format';
import { useT, tf } from '@/lib/i18n';
import QRCode from 'qrcode';
import type { Table } from '@/db/types';

export default function Tables() {
  const tt = useT();
  const tables = useTables() || [];
  const holds = useHolds() || [];
  const cart = useCart();
  const nav = useNavigate();
  const { modules } = useShop();
  const s = useSettings();
  const cloud = useCloud();
  const { products } = useCatalog();
  const [open, setOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrImgs, setQrImgs] = useState<Record<string, string>>({});
  const [publishing, setPublishing] = useState(false);
  const [f, setF] = useState({ name: '', area: 'Indoor', seats: '4' });
  const dbOn = liveGate();

  const publishMenu = async () => {
    setPublishing(true);
    const ok = await publishMenuSnapshot(cloud.cfg, menuSnapshot(products as any, s.shopName));
    setPublishing(false);
    toast(ok ? tt('Menu publish ho gaya — ab table QR kaam karega') : tt('Menu publish nahi hua — database connection check karein'), ok ? undefined : 'err');
  };

  useEffect(() => {
    if (!qrOpen || !dbOn) return;
    const cfgParam = encodeQrCfg(cloud.cfg, s.shopName);
    (async () => {
      const out: Record<string, string> = {};
      for (const t of tables as Table[]) {
        out[t.id] = await QRCode.toDataURL(qrOrderUrl(window.location.href, t.name, cfgParam), { width: 220, margin: 1 });
      }
      setQrImgs(out);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrOpen]);

  const printQrs = () => {
    const cards = (tables as Table[]).map((t) => `<div style="display:inline-block;text-align:center;border:1px solid #ccc;border-radius:12px;padding:14px;margin:6px;width:200px"><img src="${qrImgs[t.id]}" style="width:170px;height:170px"/><div style="font-weight:800;font-size:15px">${s.shopName}</div><div style="font-size:12px;color:#555">${t.name} · ${tt('Scan karke order karein')}</div></div>`).join('');
    printHTML(`<html><head><meta charset="utf-8"><title>{tt('Table QR')}</title></head><body style="font-family:system-ui,Arial">${cards}</body></html>`);
  };

  const add = async () => {
    if (!f.name.trim()) return toast(tt('Name required'), 'err');
    await db.restaurantTables.add({ id: uid('t_'), name: f.name, area: f.area, seats: +f.seats || 2, status: 'free' });
    toast(tt('Table added')); setOpen(false); setF({ name: '', area: 'Indoor', seats: '4' });
  };

  const areas = [...new Set(tables.map((t: Table) => t.area))];

  return (
    <div className="space-y-3">
      {!modules.tables && (
        <Card className="border-warn/40 bg-warn/5 text-xs text-warn">
          {tt('Table service is not part of your current shop type. Enable it in Settings → Shop Type → modules, or switch to Restaurant/Cafe.')}
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Tables')} value={tables.length} icon={<Utensils size={16} />} />
        <Stat label={tt('Occupied')} value={tables.filter((t: Table) => t.status !== 'free').length} tone="warn" />
        <Stat label={tt('Free')} value={tables.filter((t: Table) => t.status === 'free').length} tone="ok" />
        <Stat label={tt('Open KOTs')} value={holds.length} icon={<Users size={16} />} />
      </div>

      <Card className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-bold text-ink">{tt('Floor plan')}</p>
        {dbOn ? (
          <>
            <button className="btn-soft ml-auto" onClick={publishMenu} disabled={publishing}><CloudUpload size={15} /> {publishing ? tt('Publish ho raha…') : tt('QR menu publish karo')}</button>
            <button className="btn-soft" onClick={() => setQrOpen(true)}><QrCode size={15} /> {tt('Table QR')}</button>
          </>
        ) : (
          <p className="ml-auto text-[11px] text-ink3">{tt('Table QR ordering ke liye pehle Apna Database jodein (Cloud page) — bina database ke QR order nahi chalta.')}</p>
        )}
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> {tt('Add table')}</button>
      </Card>

      {tables.length === 0 ? <Empty title={tt('No tables configured')} /> : areas.map((area) => (
        <Card key={area}>
          <p className="label">{area}</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
            {tables.filter((t: Table) => t.area === area).map((t: Table) => (
              <button key={t.id} onClick={() => { cart.setTable(t.id); cart.setChannel('counter'); db.restaurantTables.update(t.id, { status: 'occupied' }); toast(tf('{name} selected', { name: t.name })); nav('/pos'); }}
                onContextMenu={async (e) => { e.preventDefault(); await db.restaurantTables.update(t.id, { status: 'free' }); toast(tf('{name} cleared', { name: t.name })); }}
                className={cx('flex aspect-square flex-col items-center justify-center rounded-xl border text-xs font-bold transition',
                  t.status === 'free' ? 'border-line bg-surface2 text-ink2 hover:border-brand/50' : 'border-warn/50 bg-warn/10 text-warn')}>
                <Utensils size={16} className="mb-1" />{t.name}
                <span className="text-[10px] font-normal opacity-70">{tf('{seats} seats', { seats: t.seats })}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-ink3">{tt('Tap to start an order · long-press / right-click to free the table.')}</p>
        </Card>
      ))}

      <Modal open={qrOpen} onClose={() => setQrOpen(false)} title={tt('Table QR codes — print karke table par lagayein')} wide
        footer={<button className="btn-primary w-full" onClick={printQrs}>{tt('Sab QR print karo')}</button>}>
        <p className="mb-3 text-[11px] text-ink3">{tt('Customer QR scan karke menu se order karega — order seedha kitchen/counter live screen par aayega. Menu badle to "QR menu publish karo" dobara dabayein.')}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {(tables as Table[]).map((t) => (
            <div key={t.id} className="rounded-2xl border border-line p-3 text-center">
              {qrImgs[t.id] ? <img src={qrImgs[t.id]} alt={`QR ${t.name}`} className="mx-auto h-36 w-36" /> : <div className="mx-auto grid h-36 w-36 place-items-center text-ink3">…</div>}
              <p className="mt-1 text-xs font-bold text-ink">{t.name}</p>
              <p className="text-[10px] text-ink3">{tt('Scan karke order karein')}</p>
            </div>
          ))}
        </div>
      </Modal>

      <Modal open={open} onClose={() => setOpen(false)} title={tt('Add table')} footer={<button className="btn-primary w-full" onClick={add}>{tt('Add')}</button>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tt('Name')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="T9" autoFocus /></Field>
          <Field label={tt('Area')}><Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} /></Field>
          <Field label={tt('Seats')}><Input inputMode="numeric" value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}
