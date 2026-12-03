import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, CheckCircle2, Lock, Star } from 'lucide-react';
import {
  decodeQrCfg, fetchMenuSnapshot, submitQrOrder, buildQrLiveOrder, fetchOwnOrder, submitQrFeedback,
  qrLineUnitPrice, decodeMenuLink, recordQrView, type QrMenuSnapshot, type QrGuestPick, type QrMenuItem,
} from '@/lib/qrorder';
import { categoryOpenAt, guestPayChoices, upiPayLink, stageFromLiveStatus, type GuestPayChoice } from '@/lib/rms';
import { categoryHero, itemPhoto, dishDoodleFor, itemDoodles, menuArtUrl, doodlePatternDataUri } from '@/lib/menuArt';
import { Doodle, ItemDoodleScene, FloatingDoodles, DoodleSprite } from '@/components/pos/MenuDoodles';
import OrderProgress from '@/components/pos/OrderProgress';
import { FoodMark, SpiceStars } from '@/components/pos/FoodMarks';
import { money, cx } from '@/lib/format';
import { useT, tf } from '@/lib/i18n';
import type { LiveOrder } from '@/db/types';

/** Customer-facing table QR order page — AppShell ke BAHAR, bina login ke,
 * POORI TARAH BAND:
 * - Guest ko sirf is table ka menu dikhta hai aur wahi se order hota hai.
 * - Page sirf menu snapshot padhta hai, apna order liveOrders me daalta
 *   hai aur SIRF apne order (uski id se) ki haalat padhta hai — dusri
 *   table, dusro ke order, setting/report tak koi raasta hi nahi hai.
 * - Table number QR se aata hai aur lock rehta hai; QR me table na ho
 *   to guest ko khud dalna padta hai.
 * - Payment me sirf wahi options dikhte hain jo owner ne asal me jode
 *   hain (UPI / jude hue gateways) + hamesha "Counter par cash".
 * Config na mile / menu publish na ho to imandari se band sandesh. */
export default function QrOrder() {
  const tt = useT();
  const [params] = useSearchParams();
  const tableFromQr = params.get('t') || '';
  const decoded = useMemo(() => decodeQrCfg(params.get('cfg')), [params]);
  /* Bina-DB wala view-only link mode: menu link ke andar hi bandha hai
   * (m= param). Order is mode me ho hi nahi sakta — DB hi nahi hai
   * jahan order jaye; page ye saaf kehta hai. */
  const linkMenu = useMemo(() => decodeMenuLink(params.get('m')), [params]);
  const viewOnly = !!linkMenu && !decoded;
  const [menu, setMenu] = useState<QrMenuSnapshot | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'locked' | 'tracking' | 'error'>('loading');
  const [tableInput, setTableInput] = useState('');
  const table = tableFromQr || tableInput.trim();
  const [picks, setPicks] = useState<Record<string, QrGuestPick>>({});
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [formErr, setFormErr] = useState('');
  const [payChoice, setPayChoice] = useState<GuestPayChoice>('counter');
  const [sending, setSending] = useState(false);
  const [order, setOrder] = useState<LiveOrder | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [fbDone, setFbDone] = useState(false);
  const [menuUpdated, setMenuUpdated] = useState(false);
  const pollRef = useRef<any>(null);
  const viewCountedRef = useRef(false);
  const menuTsRef = useRef(0);

  const storeKey = decoded ? `qr_order_${decoded.shop}_${tableFromQr}` : '';

  useEffect(() => {
    if (viewOnly && linkMenu) {
      // Link mode: menu link ke andar se hi — koi DB call nahi.
      setMenu(linkMenu); menuTsRef.current = 0; setState('ready');
      return;
    }
    if (!decoded) { setState('locked'); return; }
    fetchMenuSnapshot(decoded.cfg)
      .then((snap) => {
        if (snap && snap.items.length) {
          setMenu(snap); menuTsRef.current = snap.ts; setState('ready');
          // QR ginati: menu asal me khula — ek view darj (ek baar hi).
          if (!viewCountedRef.current) { viewCountedRef.current = true; recordQrView(decoded.cfg); }
          // Refresh ke baad bhi wahi order — session me sirf apni order id.
          try {
            const saved = sessionStorage.getItem(storeKey);
            if (saved) { setOrderId(saved); setState('tracking'); }
          } catch { /* private mode */ }
        } else setState('locked');
      })
      .catch(() => setState('locked'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decoded, viewOnly, linkMenu]);

  /* Purana chhapa QR bhi HAMESHA taaza menu dikhaye: ready haalat me
   * har 45 sec published version dobara jaancho — naya publish mile
   * to menu wahi badal jaye, guest ko kuch karna na pade. */
  useEffect(() => {
    if (!decoded || viewOnly || state !== 'ready') return;
    const iv = setInterval(() => {
      fetchMenuSnapshot(decoded.cfg)
        .then((snap) => {
          if (snap && snap.ts > menuTsRef.current) {
            menuTsRef.current = snap.ts;
            setMenu(snap);
            setMenuUpdated(true);
            setTimeout(() => setMenuUpdated(false), 6000);
          }
        })
        .catch(() => { /* chup — agla chakkar phir koshish karega */ });
    }, 45000);
    return () => clearInterval(iv);
  }, [decoded, viewOnly, state]);

  /* Apne order ki haalat — sirf apni id se, har 8 sec. */
  useEffect(() => {
    if (!decoded || !orderId) return;
    const pull = () => fetchOwnOrder(decoded.cfg, orderId).then((o) => { if (o) setOrder(o); }).catch(() => {});
    pull();
    pollRef.current = setInterval(pull, 8000);
    return () => clearInterval(pollRef.current);
  }, [decoded, orderId]);

  const chosen = useMemo(() => Object.values(picks).filter((p) => p.qty > 0), [picks]);
  const total = chosen.reduce((t, p) => t + qrLineUnitPrice(p) * p.qty, 0);
  const cats = useMemo(() => [...new Set((menu?.items ?? []).map((i) => i.category))], [menu]);
  const payChoices = useMemo(() => guestPayChoices(menu?.pay), [menu]);
  useEffect(() => { if (!payChoices.some((c) => c.id === payChoice)) setPayChoice('counter'); }, [payChoices, payChoice]);

  const setPick = (item: QrMenuItem, patch: Partial<QrGuestPick>) => {
    setPicks((prev) => {
      const cur: QrGuestPick = prev[item.id] ?? { item, qty: 0 };
      return { ...prev, [item.id]: { ...cur, ...patch, item } };
    });
  };

  const submit = async () => {
    if (!decoded || !chosen.length) return;
    if (!table) return setFormErr(tt('Table number daalna zaroori hai'));
    if (!name.trim()) return setFormErr(tt('Apna naam daalna zaroori hai'));
    if (phone.replace(/\D/g, '').length < 10) return setFormErr(tt('Sahi phone number daalein (10 ank)'));
    setFormErr('');
    setSending(true);
    const lo = buildQrLiveOrder({
      tableLabel: table, name: name.trim(), phone: phone.trim(), payChoice,
      items: chosen,
    });
    const ok = await submitQrOrder(decoded.cfg, lo);
    setSending(false);
    if (ok) {
      setOrder(lo); setOrderId(lo.id); setState('tracking');
      try { sessionStorage.setItem(storeKey, lo.id); } catch { /* ignore */ }
    } else setState('error');
  };

  const newOrder = () => {
    setPicks({}); setOrder(null); setOrderId(null); setFbDone(false); setRating(0); setComment('');
    try { sessionStorage.removeItem(storeKey); } catch { /* ignore */ }
    setState('ready');
  };

  const sendFeedback = async () => {
    if (!decoded || !order || rating < 1) return;
    await submitQrFeedback(decoded.cfg, {
      id: `fb_${Date.now().toString(36)}`, ts: Date.now(), tableLabel: order.tableLabel,
      orderNo: order.orderNo, rating, comment: comment.trim() || undefined, name: name.trim() || undefined,
    });
    setFbDone(true);
  };

  const stage = order ? stageFromLiveStatus(order.status, !!order.saleId) : 0;
  const upiLink = order ? upiPayLink(menu?.pay, order.total, `Order ${order.orderNo}`) : null;

  return (
    <div className="min-h-[100dvh] bg-amoled px-4 py-6" style={{ color: '#eef4ff', backgroundImage: doodlePatternDataUri('#e8c98a', 0.055) }}>
      <DoodleSprite />
      <div className="mx-auto max-w-md space-y-4">
        <header className="relative overflow-hidden rounded-3xl border border-line">
          <img src={menuArtUrl('sig-tandoori-platter.webp')} alt="" className="h-40 w-full object-cover" />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(5,5,8,0.10), rgba(5,5,8,0.80))' }} />
          <FloatingDoodles names={['flame', 'tangri', 'sparkle']} color="#ffe9bd" opacity={0.95} />
          <div className="absolute inset-x-0 bottom-0 p-4 text-center">
            <p className="text-[28px] font-black leading-tight" style={{ fontFamily: 'Georgia, "Times New Roman", serif', color: '#fff7e8' }}>{menu?.shop || decoded?.shop || linkMenu?.shop || 'SwiftPOS'}</p>
            <p className="text-xs" style={{ color: '#f3d9a4' }}>
              {tableFromQr
                ? tf('Table {table} · QR se order karein', { table: tableFromQr })
                : tt('QR menu · order karein')}
            </p>
            {(menu?.tagline || menu?.openHours || menu?.address) && (
              <p className="mt-1 text-[11px]" style={{ color: '#e8dcc0' }}>
                {[menu?.tagline, menu?.openHours ? `${tt('Khula')}: ${menu.openHours}` : '', menu?.address].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </header>

        {menu?.phone && (
          <a href={`tel:${menu.phone.replace(/[^+\d]/g, '')}`} className="btn-primary block w-full py-2.5 text-center text-sm">
            {tf('Dukaan ko call karein: {phone}', { phone: menu.phone })}
          </a>
        )}

        {menuUpdated && (
          <p className="rounded-2xl border border-ok/40 bg-ok/10 px-4 py-2.5 text-center text-xs font-bold text-ok">
            {tt('Menu abhi-abhi update hua hai — taaza menu dikh raha hai')}
          </p>
        )}

        {viewOnly && state === 'ready' && (
          <p className="rounded-2xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-center text-xs font-semibold text-warn">
            {tt('Ye menu sirf dekhne ke liye hai — order ke liye kripya counter par batayein ya dukaan ko call karein.')}
          </p>
        )}

        {state === 'loading' && <p className="py-16 text-center text-sm text-ink3">{tt('Menu load ho raha hai…')}</p>}

        {state === 'locked' && (
          <div className="rounded-2xl border border-line bg-surface p-6 text-center">
            <Lock className="mx-auto mb-2 text-warn" size={28} />
            <p className="font-bold">{tt('Ye dukaan abhi QR order nahi leti')}</p>
            <p className="mt-1 text-xs text-ink3">{tt('Kripya counter par order karein. (Dukaan ne abhi online menu chalu nahi kiya hai.)')}</p>
          </div>
        )}

        {state === 'error' && (
          <div className="rounded-2xl border border-bad/40 bg-bad/10 p-6 text-center">
            <p className="font-bold">{tt('Order nahi gaya')}</p>
            <p className="mt-1 text-xs text-ink2">{tt('Network gadbad hai — counter par bata dijiye, ya dobara try karein.')}</p>
            <button className="btn-primary mt-3" onClick={() => setState('ready')}>{tt('Dobara try')}</button>
          </div>
        )}

        {state === 'tracking' && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-ok/40 bg-ok/10 p-5 text-center">
              <CheckCircle2 className="mx-auto mb-2 text-ok" size={30} />
              <p className="font-bold">{tt('Order mil gaya!')}</p>
              <p className="mt-0.5 font-mono text-xs text-ink2">{order?.orderNo} · {tf('Table {table}', { table: order?.tableLabel || table })}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="mb-3 text-center text-[11px] font-bold uppercase tracking-widest text-ink3">{tt('Aapka order kahan tak pahuncha')}</p>
              <OrderProgress stage={stage} />
              <p className="mt-3 text-center text-sm font-bold text-ink">
                {stage <= 1 ? tt('Order kitchen ko mil gaya hai') : stage === 2 ? tt('Aapka khana ban raha hai') : stage === 3 ? tt('Khana taiyaar hai — serve ho raha hai') : stage === 4 ? tt('Serve ho gaya — enjoy karein!') : tt('Bill ban gaya — dhanyavaad!')}
              </p>
            </div>
            {order && (
              <div className="rounded-2xl border border-line bg-surface p-4 text-ink">
                {order.lines.map((l, i) => (
                  <div key={i} className="flex justify-between py-1 text-sm">
                    <span className="min-w-0 truncate">{l.qty} × {l.name}{l.addons?.length ? <span className="text-ink3"> (+ {l.addons.join(', ')})</span> : ''}</span>
                  </div>
                ))}
                <div className="mt-2 flex justify-between border-t border-line pt-2 text-sm font-extrabold">
                  <span>{tt('Total')}</span><span className="font-mono">{money(order.total)}</span>
                </div>
                <div className="mt-3 space-y-1.5 text-xs">
                  <p className="font-bold text-ink3">{tt('Payment')}</p>
                  {order.meta?.payChoice === 'upi' && upiLink ? (
                    <a href={upiLink} className="btn-primary block w-full py-2.5 text-center">{tf('UPI se {amount} pay karein', { amount: money(order.total) })}</a>
                  ) : order.meta?.payChoice === 'online' ? (
                    <p className="rounded-xl bg-surface2 px-3 py-2">{tf('Online payment ({providers}) — counter par payment link milega.', { providers: (menu?.pay?.providers ?? []).join(' / ') })}</p>
                  ) : (
                    <p className="rounded-xl bg-surface2 px-3 py-2">{tt('Counter par cash de dein.')}</p>
                  )}
                  {order.meta?.payChoice !== 'counter' && <p className="text-ink3">{tt('Chaaho to counter par cash bhi de sakte hain.')}</p>}
                </div>
              </div>
            )}
            {stage >= 4 && !fbDone && (
              <div className="rounded-2xl border border-line bg-surface p-4 text-ink">
                <p className="text-center text-sm font-bold">{tt('Khana kaisa laga?')}</p>
                <div className="mt-2 flex justify-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} onClick={() => setRating(n)} aria-label={`${n} star`} className="p-1">
                      <Star size={26} className={n <= rating ? 'fill-amber-400 text-amber-400' : 'text-ink3'} />
                    </button>
                  ))}
                </div>
                <input className="input mt-2 w-full" placeholder={tt('Kuch kehna hai? (optional)')} value={comment} onChange={(e) => setComment(e.target.value)} />
                <button className="btn-primary mt-2 w-full py-2.5" disabled={rating < 1} onClick={sendFeedback}>{tt('Feedback bhejo')}</button>
              </div>
            )}
            {fbDone && <p className="rounded-2xl border border-ok/40 bg-ok/10 p-3 text-center text-sm font-bold text-ok">{tt('Dhanyavaad! Aapka feedback mil gaya.')}</p>}
            <button className="btn-soft w-full py-2.5" onClick={newOrder}>{tt('Aur order karna hai')}</button>
          </div>
        )}

        {state === 'ready' && menu && (
          <>
            {!tableFromQr && !viewOnly && (
              <div className="rounded-2xl border border-line bg-surface p-3 text-ink">
                <label className="text-xs font-bold text-ink2">{tt('Table number')}
                  <input className="input mt-1 w-full" inputMode="numeric" placeholder={tt('e.g. 5')} value={tableInput} onChange={(e) => setTableInput(e.target.value)} />
                </label>
              </div>
            )}
            {cats.map((cat) => {
              const closed = !categoryOpenAt(menu.hours ?? [], cat);
              const hero = categoryHero(cat);
              return (
                <section key={cat}>
                  {hero ? (
                    <div className="relative mb-2 h-24 overflow-hidden rounded-2xl border border-line">
                      <img src={menuArtUrl(hero)} alt="" className="h-full w-full object-cover" />
                      <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, rgba(5,5,8,0.74), rgba(5,5,8,0.12))' }} />
                      <FloatingDoodles names={itemDoodles({ category: cat })} color="#ffe9bd" opacity={0.9} />
                      <p className="absolute bottom-2 left-3 flex items-center gap-2 text-lg font-black" style={{ fontFamily: 'Georgia, "Times New Roman", serif', color: '#fff7e8' }}>
                        {cat}
                        {closed && <span className="rounded bg-bad px-1.5 py-0.5 text-[9px] font-extrabold text-white">{tt('Abhi band hai')}</span>}
                      </p>
                    </div>
                  ) : (
                    <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-ink3">
                      <Doodle name={dishDoodleFor({ category: cat })} size={20} />
                      {cat}
                      {closed && <span className="rounded bg-bad/15 px-1.5 py-0.5 text-[9px] font-extrabold normal-case tracking-normal text-bad">{tt('Abhi band hai')}</span>}
                    </p>
                  )}
                  <div className="space-y-2">
                    {menu.items.filter((i) => i.category === cat).map((i) => {
                      const pick = picks[i.id];
                      const qty = pick?.qty ?? 0;
                      const disabled = closed || !!i.soldOut || viewOnly;
                      const expanded = openItem === i.id;
                      const photo = itemPhoto(i);
                      return (
                        <div key={i.id} className={cx('rounded-2xl border border-line bg-surface px-3 py-2.5 text-ink', disabled && 'opacity-60')}>
                          <div className="flex items-center gap-3">
                            {photo
                              ? <img src={photo} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                              : <ItemDoodleScene item={i} size={56} />}
                            <button className="min-w-0 flex-1 text-left" onClick={() => setOpenItem(expanded ? null : i.id)}>
                              <p className="flex items-center gap-1.5 text-sm font-semibold">
                                <FoodMark type={i.foodType} size={13} />
                                <span className="truncate">{i.name}</span>
                                {i.chefSpecial && <span className="shrink-0 rounded bg-warn/20 px-1 py-px text-[8px] font-extrabold text-warn">{tt('Chef special')}</span>}
                                {i.chefSpecial && <span className="menu-float shrink-0"><Doodle name={dishDoodleFor(i)} size={17} /></span>}
                                {i.soldOut && <span className="shrink-0 rounded bg-bad/15 px-1 py-px text-[8px] font-extrabold text-bad">{tt('Sold out today')}</span>}
                              </p>
                              <p className="flex items-center gap-1.5 text-xs text-ink3">
                                <span>{money(i.variants?.length ? Math.min(...i.variants.map((v) => v.price)) : i.price)}{i.variants?.length ? '+' : ''}{i.unit && i.unit !== 'pc' ? <span> · per {i.unit}</span> : ''}</span>
                                <SpiceStars level={i.spiceLevel} />
                                {i.prepMins ? <span>· {tf('{mins} min', { mins: i.prepMins })}</span> : null}
                                {i.comboNote ? <span className="truncate font-semibold text-brand">· {i.comboNote}</span> : null}
                              </p>
                            </button>
                            {!disabled && (qty === 0 ? (
                              <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => { setPick(i, { qty: 1 }); setOpenItem(i.id); }}>{tt('Add')}</button>
                            ) : (
                              <div className="flex items-center gap-2">
                                <button className="btn-soft px-2 py-1.5" onClick={() => setPick(i, { qty: Math.max(0, qty - 1) })}><Minus size={13} /></button>
                                <span className="w-5 text-center font-mono text-sm font-bold">{qty}</span>
                                <button className="btn-soft px-2 py-1.5" onClick={() => setPick(i, { qty: qty + 1 })}><Plus size={13} /></button>
                              </div>
                            ))}
                          </div>
                          {expanded && !disabled && (i.variants?.length || i.addons?.length) ? (
                            <div className="mt-2 space-y-2 border-t border-line/60 pt-2">
                              {!!i.variants?.length && (
                                <div className="flex flex-wrap gap-1.5">
                                  {i.variants.map((v) => (
                                    <button key={v.name} className={cx('chip text-[11px]', (pick?.variantName ?? i.variants![0].name) === v.name && 'chip-on')}
                                      onClick={() => setPick(i, { variantName: v.name, qty: Math.max(1, qty) })}>
                                      {v.name} · {money(v.price)}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {!!i.addons?.length && (
                                <div className="flex flex-wrap gap-1.5">
                                  {i.addons.map((a) => {
                                    const on = (pick?.addons ?? []).some((x) => x.name === a.name);
                                    return (
                                      <button key={a.id} className={cx('chip text-[11px]', on && 'chip-on')}
                                        onClick={() => setPick(i, {
                                          qty: Math.max(1, qty),
                                          addons: on ? (pick?.addons ?? []).filter((x) => x.name !== a.name) : [...(pick?.addons ?? []), { name: a.name, price: a.price }],
                                        })}>
                                        + {a.name} · {money(a.price)}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {!viewOnly && (<div className="space-y-2 rounded-2xl border border-line bg-surface p-3 text-ink">
              <input className="input w-full" placeholder={tt('Aapka naam *')} value={name} onChange={(e) => setName(e.target.value)} />
              <input className="input w-full" placeholder={tt('Phone number *')} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <div>
                <p className="mb-1.5 text-xs font-bold text-ink2">{tt('Payment kaise karenge?')}</p>
                <div className="space-y-1.5">
                  {payChoices.map((c) => (
                    <label key={c.id} className={cx('flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm', payChoice === c.id ? 'border-brand bg-brand/10 font-bold' : 'border-line')}>
                      <input type="radio" name="pay" checked={payChoice === c.id} onChange={() => setPayChoice(c.id)} className="h-4 w-4" />
                      {c.id === 'upi' ? tt('UPI (PhonePe / GPay / Paytm)') : c.id === 'online' ? tf('Online payment ({label})', { label: c.label }) : tt('Counter par cash')}
                    </label>
                  ))}
                </div>
                {payChoice === 'upi' && menu.pay?.upiVpa && <p className="mt-1 text-[11px] text-ink3">{tf('Order ke baad is page par hi UPI pay button aayega — {vpa}', { vpa: menu.pay.upiVpa })}</p>}
              </div>
              {formErr && <p className="rounded-xl bg-bad/10 px-3 py-2 text-xs font-bold text-bad">{formErr}</p>}
              <button className="btn-primary w-full py-3 text-sm" disabled={!chosen.length || sending} onClick={submit}>
                <ShoppingBag size={16} /> {sending ? tt('Bhej rahe hain…') : chosen.length ? tf('Order bhejo · {total}', { total: money(total) }) : tt('Pehle kuch chunein')}
              </button>
              <p className="text-center text-[10px] text-ink3">{tt('Order seedha kitchen ko jata hai — aap isi page par uski haalat dekh sakenge.')}</p>
            </div>)}
          </>
        )}
      </div>
    </div>
  );
}
