import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, CheckCircle2, Lock } from 'lucide-react';
import { decodeQrCfg, fetchMenuSnapshot, submitQrOrder, buildQrLiveOrder, type QrMenuSnapshot } from '@/lib/qrorder';
import { money } from '@/lib/format';
import { useT, tf } from '@/lib/i18n';

/** Customer-facing table QR order page — AppShell ke BAHAR, bina
 *  login ke. QR ke andar ki public DB config se menu snapshot padhta
 *  hai aur order seedha live feed (liveOrders) me daalta hai. Config
 *  na mile / menu na published ho to imandari se band sandesh. */
export default function QrOrder() {
  const tt = useT();
  const [params] = useSearchParams();
  const table = params.get('t') || 'Table';
  const decoded = useMemo(() => decodeQrCfg(params.get('cfg')), [params]);
  const [menu, setMenu] = useState<QrMenuSnapshot | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'locked' | 'sent' | 'error'>('loading');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!decoded) { setState('locked'); return; }
    fetchMenuSnapshot(decoded.cfg)
      .then((snap) => { if (snap && snap.items.length) { setMenu(snap); setState('ready'); } else setState('locked'); })
      .catch(() => setState('locked'));
  }, [decoded]);

  const chosen = useMemo(() => (menu?.items ?? []).filter((i) => (qty[i.id] ?? 0) > 0), [menu, qty]);
  const total = chosen.reduce((t, i) => t + i.price * (qty[i.id] ?? 0), 0);
  const cats = useMemo(() => [...new Set((menu?.items ?? []).map((i) => i.category))], [menu]);

  const submit = async () => {
    if (!decoded || !chosen.length) return;
    setSending(true);
    const lo = buildQrLiveOrder({
      tableLabel: table, name, phone,
      items: chosen.map((item) => ({ item, qty: qty[item.id] })),
    });
    const ok = await submitQrOrder(decoded.cfg, lo);
    setSending(false);
    setState(ok ? 'sent' : 'error');
  };

  return (
    <div className="min-h-[100dvh] bg-amoled px-4 py-6 text-ink">
      <div className="mx-auto max-w-md space-y-4">
        <header className="text-center">
          <p className="text-2xl font-black">{menu?.shop || decoded?.shop || 'SwiftPOS'}</p>
          <p className="text-xs text-ink3">{tf('Table {table} · QR se order karein — bill counter par milega', { table })}</p>
        </header>

        {state === 'loading' && <p className="py-16 text-center text-sm text-ink3">{tt('Menu load ho raha hai…')}</p>}

        {state === 'locked' && (
          <div className="rounded-2xl border border-line bg-surface p-6 text-center">
            <Lock className="mx-auto mb-2 text-warn" size={28} />
            <p className="font-bold">{tt('Ye dukaan abhi QR order nahi leti')}</p>
            <p className="mt-1 text-xs text-ink3">{tt('Kripya counter par order karein. (Dukaan ne abhi online menu chalu nahi kiya hai.)')}</p>
          </div>
        )}

        {state === 'sent' && (
          <div className="rounded-2xl border border-ok/40 bg-ok/10 p-6 text-center">
            <CheckCircle2 className="mx-auto mb-2 text-ok" size={32} />
            <p className="font-bold">{tt('Order mil gaya! 🎉')}</p>
            <p className="mt-1 text-xs text-ink2">{tf('Aapka khana taiyaar ho raha hai — table {table} par hi serve hoga.', { table })}</p>
          </div>
        )}

        {state === 'error' && (
          <div className="rounded-2xl border border-bad/40 bg-bad/10 p-6 text-center">
            <p className="font-bold">{tt('Order nahi gaya')}</p>
            <p className="mt-1 text-xs text-ink2">{tt('Network gadbad hai — counter par bata dijiye, ya dobara try karein.')}</p>
            <button className="btn-primary mt-3" onClick={() => setState('ready')}>{tt('Dobara try')}</button>
          </div>
        )}

        {state === 'ready' && menu && (
          <>
            {cats.map((cat) => (
              <section key={cat}>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink3">{cat}</p>
                <div className="space-y-2">
                  {menu.items.filter((i) => i.category === cat).map((i) => (
                    <div key={i.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{i.name}</p>
                        <p className="text-xs text-ink3">{money(i.price)} / {i.unit}</p>
                      </div>
                      {(qty[i.id] ?? 0) === 0 ? (
                        <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => setQty({ ...qty, [i.id]: 1 })}>{tt('Add')}</button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button className="btn-soft px-2 py-1.5" onClick={() => setQty({ ...qty, [i.id]: Math.max(0, (qty[i.id] ?? 0) - 1) })}><Minus size={13} /></button>
                          <span className="w-5 text-center font-mono text-sm font-bold">{qty[i.id]}</span>
                          <button className="btn-soft px-2 py-1.5" onClick={() => setQty({ ...qty, [i.id]: (qty[i.id] ?? 0) + 1 })}><Plus size={13} /></button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))}
            <div className="space-y-2 rounded-2xl border border-line bg-surface p-3">
              <input className="input w-full" placeholder={tt('Aapka naam (optional)')} value={name} onChange={(e) => setName(e.target.value)} />
              <input className="input w-full" placeholder={tt('Phone (optional)')} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <button className="btn-primary w-full py-3 text-sm" disabled={!chosen.length || sending} onClick={submit}>
                <ShoppingBag size={16} /> {sending ? tt('Bhej rahe hain…') : chosen.length ? tf('Order bhejo · {total}', { total: money(total) }) : tt('Pehle kuch chunein')}
              </button>
              <p className="text-center text-[10px] text-ink3">{tt('Payment counter par — cash / UPI / card.')}</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
