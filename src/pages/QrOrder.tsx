import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, CheckCircle2, Lock, Star, Search, X, Phone, Clock3, MapPin, EyeOff, XCircle, Droplets, ReceiptText, Hand, Users } from 'lucide-react';
import {
  decodeQrCfg, fetchMenuSnapshot, submitQrOrder, buildQrLiveOrder, fetchOwnOrder, submitQrFeedback, submitGuestCall,
  qrLineUnitPrice, decodeMenuLink, recordQrView, foodTypeCounts,
  type QrMenuSnapshot, type QrGuestPick, type QrMenuItem,
} from '@/lib/qrorder';
import {
  guestBillForOrder, splitEqually, WAITER_CALL_KINDS, waiterCallAllowed, motionAllowed,
  type GuestBill, type WaiterCallKind,
} from '@/lib/guestbill';
import { StageScene, AnimatedProp } from '@/components/pos/GuestScene';
import GuestGames from '@/components/pos/GuestGames';
import { categoryOpenAt, guestPayChoices, upiPayLink, liveOrderStage, type GuestPayChoice } from '@/lib/rms';
import { categoryHero, itemPhoto, dishDoodleFor, itemDoodles, menuArtUrl, doodlePatternDataUri } from '@/lib/menuArt';
import { qrDataUrl } from '@/lib/upi';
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
 * - "Order mil gaya" TABHI dikhta hai jab order dukaan ke database me
 *   read-back se pusht ho jaye — nakli safalta kabhi nahi.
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
  const [state, setState] = useState<'loading' | 'ready' | 'locked' | 'tracking' | 'error' | 'expired'>('loading');
  const [tableInput, setTableInput] = useState('');
  const table = tableFromQr || tableInput.trim();
  const [picks, setPicks] = useState<Record<string, QrGuestPick>>({});
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [formErr, setFormErr] = useState('');
  const [payChoice, setPayChoice] = useState<GuestPayChoice>('counter');
  const [sending, setSending] = useState(false);
  const [order, setOrder] = useState<LiveOrder | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [orderToken, setOrderToken] = useState<string | undefined>(undefined);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [fbDone, setFbDone] = useState(false);
  const [menuUpdated, setMenuUpdated] = useState(false);
  /* Guest ke apne hath ke upkaran: dish khoj, veg/non-veg/egg filter
   * (ginati ke saath, hamesha chaaro), category chips (scroll-spy),
   * sold-out chhupao, cart ki sthayi patti + sheet, dish detail sheet. */
  const [query, setQuery] = useState('');
  const [foodFilter, setFoodFilter] = useState<'all' | 'veg' | 'nonveg' | 'egg'>('all');
  const [hideSoldOut, setHideSoldOut] = useState(false);
  const [activeCat, setActiveCat] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [upiQr, setUpiQr] = useState('');
  /* Phase 4: guest ki apni motion pasand (auto/off — is device par
   * yaad rehti hai), waiter-call ki haalat, bill split ki ginati. */
  const [motionPref, setMotionPref] = useState<'auto' | 'off'>(() => {
    try { return localStorage.getItem('guest_motion') === 'off' ? 'off' : 'auto'; } catch { return 'auto'; }
  });
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const motionOn = motionAllowed(motionPref, reducedMotion);
  const [callBusy, setCallBusy] = useState<WaiterCallKind | null>(null);
  const [callMsg, setCallMsg] = useState('');
  const [splitN, setSplitN] = useState(2);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const pollRef = useRef<any>(null);
  const viewCountedRef = useRef(false);
  const menuTsRef = useRef(0);
  /* Failed submit par dobara koshish WAHI order (wahi id) bhejti hai —
   * upsert hai, isliye dohra order nahi banta. Cart badal jaye to
   * sign (sig) badal jata hai aur naya order banta hai. */
  const pendingRef = useRef<{ lo: LiveOrder; sig: string } | null>(null);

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
          // Refresh ke baad bhi wahi order — session me apni order id
          // + uska gupt token (Supabase par status usi se khulta hai).
          try {
            const saved = sessionStorage.getItem(storeKey);
            if (saved) {
              const [sid, stok] = saved.split('::');
              setOrderId(sid); if (stok) setOrderToken(stok);
              setState('tracking');
            }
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

  /* Apne order ki haalat — sirf apni id + apne token se, har 8 sec.
   * Bill banne ke baad token ki grace ghadi khatm ho to fetchOwnOrder
   * khaali deta hai — tab page "samay khatm" ki imaandaar haalat
   * dikhata hai (order POS par hamesha rehta hai). */
  useEffect(() => {
    if (!decoded || !orderId) return;
    const pull = () => fetchOwnOrder(decoded.cfg, orderId, orderToken).then((o) => {
      if (o) setOrder(o);
      else setOrder((cur) => { if (cur?.saleId) setState('expired'); return cur; });
    }).catch(() => {});
    pull();
    pollRef.current = setInterval(pull, 8000);
    return () => clearInterval(pollRef.current);
  }, [decoded, orderId, orderToken]);

  const chosen = useMemo(() => Object.values(picks).filter((p) => p.qty > 0), [picks]);
  const itemCount = chosen.reduce((t, p) => t + p.qty, 0);
  const total = chosen.reduce((t, p) => t + qrLineUnitPrice(p) * p.qty, 0);
  const cats = useMemo(() => [...new Set((menu?.items ?? []).map((i) => i.category))], [menu]);
  /* Filter chips ki ginati asal foodType data se — chaaro chips
   * HAMESHA dikhte hain (type kam ho to ginati imaandaari se kam/0). */
  const foodCounts = useMemo(() => foodTypeCounts(menu?.items ?? []), [menu]);
  const specials = useMemo(() => (menu?.items ?? []).filter((i) => i.chefSpecial), [menu]);
  /* Khoj + khana-filter + sold-out chhupao ke baad dikhne wale items. */
  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (menu?.items ?? []).filter((i) => {
      if (foodFilter !== 'all' && i.foodType !== foodFilter) return false;
      if (hideSoldOut && i.soldOut) return false;
      if (q && !`${i.name} ${i.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menu, query, foodFilter, hideSoldOut]);
  const visibleCats = useMemo(
    () => cats.filter((c) => visibleItems.some((i) => i.category === c)),
    [cats, visibleItems],
  );
  const detail = useMemo(
    () => (detailId ? (menu?.items ?? []).find((i) => i.id === detailId) ?? null : null),
    [detailId, menu],
  );

  /* Scroll-spy: jo category is samay screen ke upari hisse me hai,
   * wahi chip roshan rehti hai — guest ko hamesha pata kahan hai. */
  useEffect(() => {
    if (state !== 'ready' || !visibleCats.length) return;
    const root = scrollRef.current;
    if (!root) return;
    const obs = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) setActiveCat((e.target as HTMLElement).dataset.cat || '');
      }
    }, { root, rootMargin: '-25% 0px -65% 0px', threshold: 0 });
    for (const c of visibleCats) {
      const el = sectionRefs.current[c];
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, [state, visibleCats, menu]);

  const scrollToCat = (cat: string) => {
    setActiveCat(cat);
    sectionRefs.current[cat]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const payChoices = useMemo(() => guestPayChoices(menu?.pay), [menu]);
  useEffect(() => { if (!payChoices.some((c) => c.id === payChoice)) setPayChoice('counter'); }, [payChoices, payChoice]);

  const setPick = (item: QrMenuItem, patch: Partial<QrGuestPick>) => {
    setPicks((prev) => {
      const cur: QrGuestPick = prev[item.id] ?? { item, qty: 0 };
      return { ...prev, [item.id]: { ...cur, ...patch, item } };
    });
  };

  /* Add ka bartav: variant/addon wali dish seedha detail sheet se
   * customise hoti hai; saadhi dish ek tap me cart me. */
  const quickAdd = (item: QrMenuItem) => {
    if (item.variants?.length || item.addons?.length) { setDetailId(item.id); return; }
    setPick(item, { qty: (picks[item.id]?.qty ?? 0) + 1 });
  };

  const submit = async () => {
    if (!decoded || !chosen.length) return;
    if (!table) return setFormErr(tt('Table number daalna zaroori hai'));
    if (!name.trim()) return setFormErr(tt('Apna naam daalna zaroori hai'));
    if (phone.replace(/\D/g, '').length < 10) return setFormErr(tt('Sahi phone number daalein (10 ank)'));
    setFormErr('');
    setSending(true);
    const sig = JSON.stringify({
      t: table, n: name.trim(), p: phone.trim(), pay: payChoice,
      items: chosen.map((c) => [c.item.id, c.qty, c.variantName ?? '', (c.addons ?? []).map((a) => a.name).join('+')]),
    });
    const lo = pendingRef.current?.sig === sig
      ? pendingRef.current.lo
      : buildQrLiveOrder({ tableLabel: table, name: name.trim(), phone: phone.trim(), payChoice, items: chosen });
    if (menu?.slug) lo.meta = { ...(lo.meta || {}), slug: menu.slug };
    pendingRef.current = { lo, sig };
    // Safalta = order DB me read-back se pusht — submitQrOrder yahi karta hai.
    const ok = await submitQrOrder(decoded.cfg, lo, 4, menu?.slug);
    setSending(false);
    if (ok) {
      pendingRef.current = null;
      setCartOpen(false);
      setOrder(lo); setOrderId(lo.id); setOrderToken(lo.guestToken); setState('tracking');
      try { sessionStorage.setItem(storeKey, `${lo.id}::${lo.guestToken || ''}`); } catch { /* ignore */ }
    } else setState('error');
  };

  const newOrder = () => {
    setPicks({}); setOrder(null); setOrderId(null); setOrderToken(undefined); setFbDone(false); setRating(0); setComment('');
    pendingRef.current = null;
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

  const rejected = order?.status === 'cancelled';
  const stage = order ? liveOrderStage(order) : 0;
  /* Payment ki pushti — counter ka 'Payment pakka karo' ya bill judna.
   * Isi ke hote hi neeche payment QR gayab hokar PAID wala bill khud
   * dikhta hai — customer ko kuch dabana nahi padta (spec §3). */
  const paidConfirmed = !!order && (order.payState === 'confirmed' || !!order.saleId);
  const bill = useMemo(
    () => (order && menu ? guestBillForOrder(order, menu.items, menu.taxInclusive !== false) : null),
    [order, menu],
  );
  const cartBill = useMemo(
    () => (menu && chosen.length ? guestBillForOrder({
      lines: chosen.map((p) => ({
        productId: p.item.id, name: p.variantName ? `${p.item.name} (${p.variantName})` : p.item.name,
        qty: p.qty, unit: p.item.unit, station: p.item.station || 'Kitchen', status: 'new' as const, price: qrLineUnitPrice(p),
      })), total,
    }, menu.items, menu.taxInclusive !== false) : null),
    [menu, chosen, total],
  );

  /* Waiter bulao — paani / bill / waiter. Ek kind par 60 sec ki
   * thandak (is device par yaad), taaki galti se baadh na aye. */
  const sendCall = async (kind: WaiterCallKind) => {
    if (!decoded || callBusy) return;
    const key = `guest_call_${kind}`;
    let last = 0;
    try { last = Number(localStorage.getItem(key) || 0); } catch { /* ignore */ }
    if (!waiterCallAllowed(last)) { setCallMsg(tt('Ye pukaar abhi-abhi bheji hai — thodi der ruk kar phir bhejein')); return; }
    setCallBusy(kind);
    const ok = await submitGuestCall(decoded.cfg, {
      id: `call_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(), kind, tableLabel: table || undefined, orderNo: order?.orderNo, slug: menu?.slug, status: 'open',
    });
    setCallBusy(null);
    if (ok) {
      try { localStorage.setItem(key, String(Date.now())); } catch { /* ignore */ }
      setCallMsg(kind === 'water' ? tt('Paani ki pukaar bhej di — waiter aa raha hai') : kind === 'bill' ? tt('Bill ki pukaar bhej di') : tt('Waiter ko bula liya hai'));
    } else setCallMsg(tt('Pukaar nahi gayi — counter par bata dein'));
    setTimeout(() => setCallMsg(''), 6000);
  };
  const stageText = rejected ? tt('Order mana kar diya gaya') : stage === 0 ? tt('Order dukaan ko mil gaya hai — counter par hai') : stage === 1 ? tt('Order kitchen ko mil gaya hai') : stage === 2 ? tt('Aapka khana ban raha hai') : stage === 3 ? tt('Khana taiyaar hai — serve ho raha hai') : stage === 4 ? tt('Serve ho gaya — enjoy karein!') : tt('Bill ban gaya — dhanyavaad!');
  const upiLink = order ? upiPayLink(menu?.pay, order.total, `Order ${order.orderNo}`) : null;

  /* UPI QR — order ki ASAL rakam ke saath, wahi UPI string jo deep
   * link me jati hai. Bina gateway ke payment auto-verify NAHI hota:
   * QR ke neeche ye saaf likha milega, "payment ho gaya" kabhi nahi. */
  useEffect(() => {
    if (!order || order.meta?.payChoice !== 'upi' || !upiLink) { setUpiQr(''); return; }
    let on = true;
    qrDataUrl(upiLink, 336).then((u) => { if (on) setUpiQr(u); }).catch(() => { if (on) setUpiQr(''); });
    return () => { on = false; };
  }, [order, upiLink]);

  const stepper = (item: QrMenuItem, qty: number, big = false) => (
    <div className={cx('flex items-center gap-1 rounded-full border border-brand/60 bg-brand/10', big ? 'px-1.5 py-1' : 'px-1 py-0.5')}>
      <button type="button" aria-label={tt('Decrease')} className="grid min-h-[38px] min-w-[38px] place-items-center rounded-full bg-surface2 text-ink active:scale-95" onClick={(e) => { e.stopPropagation(); setPick(item, { qty: Math.max(0, qty - 1) }); }}><Minus size={big ? 16 : 13} /></button>
      <span className={cx('text-center font-mono font-bold', big ? 'w-7 text-base' : 'w-5 text-sm')}>{qty}</span>
      <button type="button" aria-label={tt('Increase')} className="grid min-h-[38px] min-w-[38px] place-items-center rounded-full bg-surface2 text-ink active:scale-95" onClick={(e) => { e.stopPropagation(); setPick(item, { qty: qty + 1 }); }}><Plus size={big ? 16 : 13} /></button>
    </div>
  );

  const addControl = (item: QrMenuItem, disabled: boolean) => {
    if (disabled || viewOnly) return null;
    const qty = picks[item.id]?.qty ?? 0;
    if (qty === 0) {
      return (
        <button className="btn-primary shrink-0 rounded-full px-4 py-2 text-xs uppercase tracking-wide" onClick={(e) => { e.stopPropagation(); quickAdd(item); }}>
          {tt('Add')}
        </button>
      );
    }
    return stepper(item, qty);
  };

  return (
    /* SCROLL KI JAD (owner ki phone-shikayat, Dec 2026): global CSS me
     * html/body/#root par overflow:hidden + height:100% hai (POS shell ke
     * liye) — is page ka purana root sirf min-h tha, apna scroll container
     * nahi, isliye 400-item menu pehle screenful par atka rehta tha aur
     * phone par scroll hota hi nahi tha. Ab ye div KHUD scroll
     * container hai — dono entry (menu.html aur #/order) isi se theek. */
    <div ref={scrollRef} className={cx('no-scrollbar h-[100dvh] overflow-y-auto overscroll-contain bg-amoled', !motionOn && 'guest-motion-off')} style={{ color: '#eef4ff', backgroundImage: doodlePatternDataUri('#e8c98a', 0.055), ['--bg' as any]: '0 0 0', ['--surface' as any]: '14 14 18', ['--surface2' as any]: '24 24 30', ['--surface3' as any]: '34 36 46', ['--ink' as any]: '238 244 255', ['--ink2' as any]: '186 196 218', ['--ink3' as any]: '132 144 170', ['--line' as any]: '42 46 60' }}>
      <DoodleSprite />
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col gap-4 px-4 py-6">
        <header className="relative overflow-hidden rounded-3xl border border-line shadow-card">
          <img src={menuArtUrl('sig-tandoori-platter.webp')} alt="" className="h-52 w-full object-cover" />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(5,5,8,0.08), rgba(5,5,8,0.55) 55%, rgba(5,5,8,0.88))' }} />
          <FloatingDoodles names={['flame', 'tangri', 'sparkle']} color="#ffe9bd" opacity={0.95} />
          <div className="absolute inset-x-0 bottom-0 p-4 text-center">
            <p className="text-[32px] font-black leading-tight" style={{ fontFamily: 'Georgia, "Times New Roman", serif', color: '#fff7e8' }}>{menu?.shop || decoded?.shop || linkMenu?.shop || 'SwiftPOS'}</p>
            <p className="mt-0.5 text-xs font-semibold" style={{ color: '#f3d9a4' }}>
              {tableFromQr
                ? tf('Table {table} · QR se order karein', { table: tableFromQr })
                : tt('QR menu · order karein')}
            </p>
            {(menu?.openHours || menu?.address) && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                {menu?.openHours && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-semibold" style={{ color: '#ffeecf' }}>
                    <Clock3 size={11} /> {menu.openHours}
                  </span>
                )}
                {menu?.address && (
                  <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-semibold" style={{ color: '#ffeecf' }}>
                    <MapPin size={11} /> {menu.address}
                  </span>
                )}
              </div>
            )}
            {menu?.tagline && <p className="mt-1.5 text-[11px]" style={{ color: '#e8dcc0' }}>{menu.tagline}</p>}
          </div>
        </header>

        {menu?.phone && (
          <a href={`tel:${menu.phone.replace(/[^+\d]/g, '')}`} className="btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-center text-sm">
            <Phone size={15} /> {tf('Dukaan ko call karein: {phone}', { phone: menu.phone })}
          </a>
        )}

        <div className="flex justify-end">
          <button className="chip text-[10px]" onClick={() => {
            const next = motionPref === 'off' ? 'auto' : 'off';
            setMotionPref(next);
            try { localStorage.setItem('guest_motion', next); } catch { /* ignore */ }
          }}>
            {motionPref === 'off' ? tt('Animation: band (chaloo karein)') : tt('Animation: chaloo (band karein)')}
          </button>
        </div>

        {menuUpdated && (
          <p className="rounded-2xl border border-ok/40 bg-ok/10 px-4 py-2.5 text-center text-xs font-bold text-ok">
            {tt('Menu abhi-abhi update hua hai — taaza menu dikh raha hai')}
          </p>
        )}

        {state === 'ready' && menu && (
          <div className="sticky top-0 z-30 -mx-4 space-y-2 border-b border-line px-4 py-2.5" style={{ background: 'rgba(3,3,5,0.92)', backdropFilter: 'blur(10px)' }}>
            <div className="flex items-center gap-2 rounded-full border border-line bg-surface2 px-3 py-2">
              <Search size={15} className="shrink-0 text-ink3" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tt('Dish ka naam dhundo…')}
                className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink3" />
              {query && (
                <button onClick={() => setQuery('')} aria-label="clear search" className="shrink-0 p-0.5">
                  <X size={15} className="text-ink3" />
                </button>
              )}
            </div>
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
              <button className={cx('chip shrink-0 text-[11px]', foodFilter === 'all' && 'chip-on')} onClick={() => setFoodFilter('all')}>
                {tt('All')} <span className="opacity-70">{foodCounts.all}</span>
              </button>
              <button className={cx('chip flex shrink-0 items-center gap-1.5 text-[11px]', foodFilter === 'veg' && 'chip-on')} onClick={() => setFoodFilter('veg')}>
                <FoodMark type="veg" size={12} /> {tt('Veg')} <span className="opacity-70">{foodCounts.veg}</span>
              </button>
              <button className={cx('chip flex shrink-0 items-center gap-1.5 text-[11px]', foodFilter === 'nonveg' && 'chip-on')} onClick={() => setFoodFilter('nonveg')}>
                <FoodMark type="nonveg" size={12} /> {tt('Non-veg')} <span className="opacity-70">{foodCounts.nonveg}</span>
              </button>
              <button className={cx('chip flex shrink-0 items-center gap-1.5 text-[11px]', foodFilter === 'egg' && 'chip-on')} onClick={() => setFoodFilter('egg')}>
                <FoodMark type="egg" size={12} /> {tt('Egg')} <span className="opacity-70">{foodCounts.egg}</span>
              </button>
              <button className={cx('chip flex shrink-0 items-center gap-1.5 text-[11px]', hideSoldOut && 'chip-on')} onClick={() => setHideSoldOut((v) => !v)}>
                <EyeOff size={12} /> {tt('Sirf uplabdh')}
              </button>
            </div>
            {visibleCats.length > 1 && (
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
                {visibleCats.map((c) => (
                  <button key={c} className={cx('chip shrink-0 text-[11px]', activeCat === c && 'chip-on')} onClick={() => scrollToCat(c)}>{c}</button>
                ))}
              </div>
            )}
          </div>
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
            <p className="font-bold">{tt('Order ki pushti nahi ho payi')}</p>
            <p className="mt-1 text-xs text-ink2">{tt('Order dukaan tak pahunchna pusht nahi ho paya. Dobara try karein — phir bhi na ho to counter par bata dein.')}</p>
            <button className="btn-primary mt-3" onClick={() => setState('ready')}>{tt('Dobara try')}</button>
          </div>
        )}

        {state === 'expired' && (
          <div className="rounded-2xl border border-line bg-surface p-6 text-center text-ink">
            <CheckCircle2 className="mx-auto mb-2 text-ok" size={30} />
            <p className="font-bold">{tt('Is table ka bill ban chuka hai')}</p>
            <p className="mt-1 text-xs text-ink3">{tt('Purane order ka link samay ke saath band ho jata hai (suraksha ke liye). Naya order karna ho to neeche se shuru karein — bill ki copy counter par milegi.')}</p>
            <button className="btn-primary mt-3" onClick={newOrder}>{tt('Naya order')}</button>
          </div>
        )}

        {state === 'tracking' && (
          <div className="space-y-3">
            {rejected ? (
              <div className="rounded-2xl border border-bad/50 bg-bad/10 p-5 text-center">
                <XCircle className="mx-auto mb-2 text-bad" size={30} />
                <p className="font-bold">{tt('Order mana kar diya gaya')}</p>
                <p className="mt-0.5 font-mono text-xs text-ink2">{order?.orderNo} · {tf('Table {table}', { table: order?.tableLabel || table })}</p>
                {order?.rejectReason && <p className="mt-2 rounded-xl bg-bad/10 px-3 py-2 text-sm font-bold text-bad">{tf('Wajah: {reason}', { reason: order.rejectReason })}</p>}
                <p className="mt-2 text-xs text-ink2">{tt('Kripya counter par sampark karein ya dukaan ko call karein.')}</p>
              </div>
            ) : (
              <div className="rounded-2xl border border-ok/40 bg-ok/10 p-5 text-center">
                <CheckCircle2 className="mx-auto mb-2 text-ok" size={30} />
                <p className="font-bold">{tt('Order mil gaya!')}</p>
                <p className="mt-0.5 font-mono text-xs text-ink2">{order?.orderNo} · {tf('Table {table}', { table: order?.tableLabel || table })}</p>
              </div>
            )}
            {!rejected && (
              <div className="rounded-2xl border border-line bg-surface p-4">
                <p className="mb-1 text-center text-[11px] font-bold uppercase tracking-widest text-ink3">{tt('Aapka order kahan tak pahuncha')}</p>
                <StageScene stage={stage} motion={motionOn} />
                <OrderProgress stage={stage} />
                <p className="mt-3 text-center text-sm font-bold text-ink">{stageText}</p>
              </div>
            )}
            {order && bill && (
              <div className="relative rounded-2xl border border-line bg-surface p-4 text-ink">
                <p className="mb-2 flex items-center gap-2 text-sm font-extrabold">
                  <ReceiptText size={16} className="text-brand" /> {tt('Aapka bill')}
                  {menu?.gstin && <span className="ml-auto font-mono text-[10px] font-semibold text-ink3">GSTIN {menu.gstin}</span>}
                </p>
                {bill.lines.map((l, i) => (
                  <div key={i} className="flex justify-between gap-2 py-1 text-sm">
                    <span className="min-w-0 truncate">{l.qty} × {l.name}</span>
                    <span className="shrink-0 font-mono">{money(l.amount)}</span>
                  </div>
                ))}
                <div className="mt-2 space-y-1 border-t border-line pt-2 text-xs text-ink2">
                  <div className="flex justify-between"><span>{tt('Subtotal (GST se pehle)')}</span><span className="font-mono">{money(bill.subtotal)}</span></div>
                  {bill.byRate.filter((r) => r.gst > 0).map((r) => (
                    <div key={r.rate} className="flex justify-between">
                      <span>{tf('GST @{rate}% (CGST {half}% + SGST {half}%)', { rate: r.rate, half: r.rate / 2 })}</span>
                      <span className="font-mono">{money(r.gst)}</span>
                    </div>
                  ))}
                  {bill.gstAmount === 0 && <div className="flex justify-between"><span>{tt('GST')}</span><span className="font-mono">{money(0)}</span></div>}
                  <p className="text-[10px] text-ink3">{bill.taxInclusive ? tt('Saari keemat GST samet hai') : tt('GST keematon par alag se juda hai')}</p>
                </div>
                <div className="mt-2 flex justify-between border-t border-line pt-2 text-sm font-extrabold">
                  <span>{tt('Total')}</span><span className="font-mono">{money(order.total)}</span>
                </div>
                {/* Barabar hissa — doston me baantna ho to */}
                <div className="mt-3 rounded-xl bg-surface2 px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-ink2"><Users size={13} /> {tt('Bill baantna hai?')}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex items-center gap-1 rounded-full border border-line bg-surface px-1 py-1">
                      <button aria-label="kam log" className="rounded-full bg-surface2 p-1.5" onClick={() => setSplitN((n) => Math.max(1, n - 1))}><Minus size={13} /></button>
                      <span className="w-8 text-center text-sm font-bold">{tf('{n} log', { n: splitN })}</span>
                      <button aria-label="zyada log" className="rounded-full bg-surface2 p-1.5" onClick={() => setSplitN((n) => Math.min(12, n + 1))}><Plus size={13} /></button>
                    </div>
                    <p className="flex-1 text-right text-sm">{tf('Har ek ko: {amount}', { amount: money(splitEqually(order.total, splitN)[0]) })}</p>
                  </div>
                  {splitN > 1 && (
                    <p className="mt-1.5 text-[11px] text-ink3">
                      {splitEqually(order.total, splitN).map((a, i) => `${tt('Hissa')} ${i + 1}: ${money(a)}`).join(' · ')}
                    </p>
                  )}
                </div>
                {!rejected && (
                <div className="mt-3 space-y-1.5 text-xs">
                  <p className="font-bold text-ink3">{tt('Payment')}</p>
                  {paidConfirmed ? (
                    /* Pushti hote hi QR gayab — PAID wala bill khud
                     * saamne. Customer ko kuch dabana nahi padta. */
                    <div className="relative overflow-hidden rounded-xl border border-ok/50 bg-ok/10 px-3 py-3 text-center">
                      <span className={cx('guest-paid-in inline-block rounded-lg border-2 border-ok px-3 py-1 text-base font-black uppercase tracking-widest text-ok', !motionOn && 'rotate-[-4deg]')}>
                        {tt('Paid — paisa mil gaya')}
                      </span>
                      <p className="mt-2 font-semibold text-ink2">
                        {order.payMethod ? tf('{method} se payment pakka ho gaya hai.', { method: order.payMethod }) : tt('Payment pakka ho gaya hai.')}
                        {order.saleId ? ` ${tt('Bill ban gaya hai.')}` : ''}
                      </p>
                      <p className="mt-0.5 text-ink3">{tt('Dhanyavaad! Phir zaroor aaiyega.')}</p>
                    </div>
                  ) : order.meta?.payChoice === 'upi' && upiLink ? (
                    <div className="space-y-2">
                      {upiQr && (
                        <div className="text-center">
                          <img src={upiQr} alt="UPI QR" className="mx-auto h-44 w-44 rounded-2xl bg-white p-2" />
                          <p className="mt-1.5 font-semibold text-ink2">{tt('UPI QR scan karke pay karein')}</p>
                        </div>
                      )}
                      <a href={upiLink} className="btn-primary block w-full py-2.5 text-center">{tf('UPI app se {amount} pay karein', { amount: money(order.total) })}</a>
                      <p className="rounded-xl bg-surface2 px-3 py-2 text-ink2">{tt('Pay karke counter par dikha dein — bina online gateway ke payment ki pushti apne aap nahi hoti, dukaan khud pusht karegi.')}</p>
                    </div>
                  ) : order.meta?.payChoice === 'online' ? (
                    <p className="rounded-xl bg-surface2 px-3 py-2">{tf('Online payment ({providers}) — counter par payment link milega.', { providers: (menu?.pay?.providers ?? []).join(' / ') })}</p>
                  ) : (
                    <p className="rounded-xl bg-surface2 px-3 py-2">{tt('Counter par cash de dein.')}</p>
                  )}
                  {!paidConfirmed && order.meta?.payChoice !== 'counter' && <p className="text-ink3">{tt('Chaaho to counter par cash bhi de sakte hain.')}</p>}
                </div>
                )}
              </div>
            )}
            {order && !rejected && (
              <div className="rounded-2xl border border-line bg-surface p-3.5 text-ink">
                <div className="flex gap-2">
                  {WAITER_CALL_KINDS.map(({ kind, label }) => (
                    <button key={kind} disabled={callBusy !== null} onClick={() => sendCall(kind)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface2 px-2 py-2.5 text-xs font-bold disabled:opacity-50">
                      {kind === 'water' ? <Droplets size={15} className="text-sky-400" /> : kind === 'bill' ? <ReceiptText size={15} className="text-brand" /> : <Hand size={15} className="text-amber-400" />}
                      {tt(label)}
                    </button>
                  ))}
                </div>
                {callMsg && <p className="mt-2 text-center text-xs font-semibold text-ok">{callMsg}</p>}
              </div>
            )}
            {order && !rejected && <GuestGames motion={motionOn} />}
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
            {specials.length > 0 && !query && foodFilter === 'all' && (
              <section>
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-warn">
                  <Star size={13} className="fill-amber-400 text-amber-400" /> {tt('Chef special')}
                </p>
                <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
                  {specials.map((i) => {
                    const photo = itemPhoto(i);
                    const closed = !categoryOpenAt(menu.hours ?? [], i.category);
                    const disabled = closed || !!i.soldOut;
                    const qty = picks[i.id]?.qty ?? 0;
                    return (
                      <div key={i.id} className={cx('qr-card-in w-[150px] shrink-0 rounded-3xl border border-line/70 bg-surface p-2.5 text-ink shadow-card', disabled && 'opacity-60')}>
                        <button className="block w-full text-left" onClick={() => setDetailId(i.id)}>
                          <span className="relative block">
                            {photo
                              ? <img src={photo} alt="" className="h-24 w-full rounded-2xl object-cover" />
                              : <span className="relative flex h-24 items-center justify-center"><ItemDoodleScene item={i} size={88} /><AnimatedProp item={i} size={88} motion={motionOn} /></span>}
                            <span className="absolute left-1.5 top-1.5 rounded-md bg-black/45 p-1"><FoodMark type={i.foodType} size={13} /></span>
                          </span>
                          <span className="mt-2 block truncate text-xs font-bold">{i.name}</span>
                          <span className="mt-0.5 block text-[11px] text-ink3">{money(i.variants?.length ? Math.min(...i.variants.map((v) => v.price)) : i.price)}{i.variants?.length ? '+' : ''}</span>
                        </button>
                        <div className="mt-2 flex justify-end">
                          {disabled
                            ? <span className="rounded bg-bad/15 px-1.5 py-1 text-[9px] font-extrabold text-bad">{i.soldOut ? tt('Sold out today') : tt('Abhi band hai')}</span>
                            : qty === 0
                              ? <button className="btn-primary rounded-full px-3.5 py-1.5 text-[11px] uppercase tracking-wide" onClick={() => quickAdd(i)}>{tt('Add')}</button>
                              : stepper(i, qty)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            {visibleCats.map((cat) => {
              const closed = !categoryOpenAt(menu.hours ?? [], cat);
              const hero = categoryHero(cat);
              const catItems = visibleItems.filter((i) => i.category === cat);
              return (
                <section key={cat} data-cat={cat} ref={(el) => { sectionRefs.current[cat] = el; }} className="scroll-mt-36">
                  {hero ? (
                    <div className="relative mb-2 h-24 overflow-hidden rounded-2xl border border-line">
                      <img src={menuArtUrl(hero)} alt="" className="h-full w-full object-cover" />
                      <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, rgba(5,5,8,0.74), rgba(5,5,8,0.12))' }} />
                      <FloatingDoodles names={itemDoodles({ category: cat })} color="#ffe9bd" opacity={0.9} />
                      <p className="absolute bottom-2 left-3 flex items-center gap-2 text-lg font-black" style={{ fontFamily: 'Georgia, "Times New Roman", serif', color: '#fff7e8' }}>
                        {cat}
                        <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-bold" style={{ fontFamily: 'inherit' }}>{tf('{n} items', { n: catItems.length })}</span>
                        {closed && <span className="rounded bg-bad px-1.5 py-0.5 text-[9px] font-extrabold text-white">{tt('Abhi band hai')}</span>}
                      </p>
                    </div>
                  ) : (
                    <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-ink3">
                      <Doodle name={dishDoodleFor({ category: cat })} size={20} />
                      {cat}
                      <span className="normal-case tracking-normal">{tf('{n} items', { n: catItems.length })}</span>
                      {closed && <span className="rounded bg-bad/15 px-1.5 py-0.5 text-[9px] font-extrabold normal-case tracking-normal text-bad">{tt('Abhi band hai')}</span>}
                    </p>
                  )}
                  <div className="space-y-2.5">
                    {catItems.map((i) => {
                      const pick = picks[i.id];
                      const qty = pick?.qty ?? 0;
                      const disabled = closed || !!i.soldOut || viewOnly;
                      const photo = itemPhoto(i);
                      return (
                        <div key={i.id} className={cx('qr-card-in rounded-3xl border border-line/70 bg-surface p-3 text-ink shadow-card', i.soldOut && 'opacity-60')}>
                          <div className="flex items-center gap-3">
                            <button className="shrink-0" onClick={() => setDetailId(i.id)} aria-label={i.name}>
                              {photo
                                ? <img src={photo} alt="" className="h-20 w-20 rounded-2xl object-cover" />
                                : <span className="relative block"><ItemDoodleScene item={i} size={80} /><AnimatedProp item={i} size={80} motion={motionOn} /></span>}
                            </button>
                            <div className="min-w-0 flex-1">
                              <button className="block w-full text-left" onClick={() => setDetailId(i.id)}>
                                <p className="flex items-center gap-1.5">
                                  <FoodMark type={i.foodType} size={15} />
                                  <span className="truncate text-[15px] font-bold leading-snug">{i.name}</span>
                                </p>
                                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink3">
                                  <span className="text-sm font-extrabold text-ink">{money(i.variants?.length ? Math.min(...i.variants.map((v) => v.price)) : i.price)}{i.variants?.length ? '+' : ''}</span>
                                  {i.unit && i.unit !== 'pc' ? <span>· per {i.unit}</span> : null}
                                  <SpiceStars level={i.spiceLevel} />
                                  {i.prepMins ? <span>· {tf('{mins} min', { mins: i.prepMins })}</span> : null}
                                  {i.comboNote ? <span className="truncate font-semibold text-brand">· {i.comboNote}</span> : null}
                                </p>
                                <p className="mt-1 flex gap-1">
                                  {i.chefSpecial && <span className="rounded bg-warn/20 px-1.5 py-px text-[8px] font-extrabold text-warn">{tt('Chef special')}</span>}
                                  {i.soldOut && <span className="rounded bg-bad/15 px-1.5 py-px text-[8px] font-extrabold text-bad">{tt('Sold out today')}</span>}
                                  {closed && !i.soldOut && <span className="rounded bg-bad/15 px-1.5 py-px text-[8px] font-extrabold text-bad">{tt('Abhi band hai')}</span>}
                                </p>
                              </button>
                            </div>
                            {addControl(i, disabled)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {visibleCats.length === 0 && (
              <div className="rounded-2xl border border-line bg-surface p-6 text-center text-ink">
                <p className="font-bold">{tt('Kuch nahi mila')}</p>
                <button className="btn-soft mt-3 px-4 py-2 text-xs" onClick={() => { setQuery(''); setFoodFilter('all'); setHideSoldOut(false); }}>
                  {tt('Filter saaf karo')}
                </button>
              </div>
            )}
            <p className="pt-1 text-center text-[10px] text-ink3">{menu.shop} · {tt('Menu khatm — dhanyavaad!')}</p>
          </>
        )}

        {/* Sthayi neeche ki patti — cart (ready) ya order ki haalat
         * (tracking). Menu ke kisi bhi hisse se ek tap me cart. */}
        {state === 'ready' && menu && !viewOnly && (
          <div className="sticky bottom-3 z-40 mt-auto" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
            <button type="button" onClick={() => setCartOpen(true)}
              className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-brand/50 px-4 py-3 text-left text-ink shadow-glow transition active:scale-[0.99]"
              style={{ background: 'rgba(16,18,24,0.96)', backdropFilter: 'blur(10px)' }}>
              <span className="relative shrink-0">
                <ShoppingBag size={21} className="text-brand" />
                {itemCount > 0 && <span className="absolute -right-2 -top-2 rounded-full bg-brand px-1.5 py-px text-[10px] font-black text-black">{itemCount}</span>}
              </span>
              {itemCount > 0 ? (
                <span className="min-w-0 flex-1 truncate text-sm">
                  {tf('{n} items', { n: itemCount })} · <b className="font-mono">{money(total)}</b>
                </span>
              ) : (
                <span className="min-w-0 flex-1 truncate text-sm text-ink2">
                  <b className="text-ink">{tt('Cart khaali hai')}</b> · {tt('Menu se items jodein')}
                </span>
              )}
              <span className="btn-primary shrink-0 rounded-full px-4 py-2 text-xs">{tt('Cart dekho')}</span>
            </button>
          </div>
        )}
        {state === 'tracking' && order && (
          <div className="sticky bottom-3 z-40 mt-auto">
            <button onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
              className={cx('w-full rounded-2xl border px-4 py-3 text-left text-ink', rejected ? 'border-bad/50' : 'border-ok/40')}
              style={{ background: 'rgba(16,18,24,0.96)', backdropFilter: 'blur(10px)' }}>
              <span className="flex items-center gap-3">
                {rejected ? <XCircle size={20} className="shrink-0 text-bad" /> : <CheckCircle2 size={20} className="shrink-0 text-ok" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold">{order.orderNo} · {stageText}</span>
                  {!rejected && <span className="mt-1.5 block"><OrderProgress stage={stage} compact /></span>}
                </span>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* ── Cart sheet — items, naam/phone, payment, order bhejna ── */}
      {cartOpen && state === 'ready' && menu && !viewOnly && (
        <div role="dialog" aria-modal="true" aria-label={tt('Aapka cart')} className="fixed inset-0 z-50 flex items-end justify-center" onKeyDown={(e) => { if (e.key === 'Escape') setCartOpen(false); }}>
          <div className="qr-fade-in absolute inset-0 bg-black/65" onClick={() => setCartOpen(false)} />
          <div className="qr-sheet-in no-scrollbar relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-line bg-surface p-4 text-ink"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
            <div className="mb-3 flex items-center gap-2">
              <ShoppingBag size={18} className="text-brand" />
              <p className="flex-1 text-base font-extrabold">{tt('Aapka cart')}</p>
              <button type="button" aria-label={tt('Close')} className="grid min-h-[38px] min-w-[38px] place-items-center rounded-full bg-surface2" onClick={() => setCartOpen(false)}><X size={16} /></button>
            </div>
            {chosen.length === 0 ? (
              <div className="py-8 text-center">
                <ShoppingBag size={34} className="mx-auto text-ink3" />
                <p className="mt-2 font-bold">{tt('Cart khaali hai')}</p>
                <p className="mt-0.5 text-xs text-ink3">{tt('Menu se items jodein')}</p>
                <button className="btn-soft mt-4 px-4 py-2 text-xs" onClick={() => setCartOpen(false)}>{tt('Band karo')}</button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2.5">
                  {chosen.map((p) => {
                    const photo = itemPhoto(p.item);
                    return (
                      <div key={p.item.id} className="flex items-center gap-2.5">
                        {photo
                          ? <img src={photo} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
                          : <span className="relative block"><ItemDoodleScene item={p.item} size={44} /><AnimatedProp item={p.item} size={44} motion={motionOn} /></span>}
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 text-sm font-semibold">
                            <FoodMark type={p.item.foodType} size={12} />
                            <span className="truncate">{p.item.name}</span>
                          </p>
                          <p className="truncate text-[11px] text-ink3">
                            {p.variantName ? `${p.variantName} · ` : ''}{(p.addons ?? []).map((a) => a.name).join(', ')}{(p.addons ?? []).length ? ' · ' : ''}{money(qrLineUnitPrice(p))}
                          </p>
                        </div>
                        {stepper(p.item, p.qty)}
                        <span className="w-16 text-right font-mono text-sm font-bold">{money(qrLineUnitPrice(p) * p.qty)}</span>
                      </div>
                    );
                  })}
                </div>
                {cartBill && (
                  <div className="space-y-1 border-t border-line pt-2.5 text-xs text-ink2">
                    <div className="flex justify-between"><span>{tt('Subtotal (GST se pehle)')}</span><span className="font-mono">{money(cartBill.subtotal)}</span></div>
                    <div className="flex justify-between"><span>{tt('GST')}</span><span className="font-mono">{money(cartBill.gstAmount)}</span></div>
                  </div>
                )}
                <div className="flex justify-between border-t border-line pt-2.5 text-sm font-extrabold">
                  <span>{tt('Total')}</span><span className="font-mono">{money(total)}</span>
                </div>
                {!tableFromQr && (
                  <label className="block text-xs font-bold text-ink2">{tt('Table number')}
                    <input className="input mt-1 w-full" inputMode="numeric" placeholder={tt('e.g. 5')} value={tableInput} onChange={(e) => setTableInput(e.target.value)} />
                  </label>
                )}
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
                  {payChoice === 'upi' && menu.pay?.upiVpa && <p className="mt-1 text-[11px] text-ink3">{tf('Order ke baad is page par hi UPI QR aur pay button aayega — {vpa}', { vpa: menu.pay.upiVpa })}</p>}
                </div>
                {formErr && <p className="rounded-xl bg-bad/10 px-3 py-2 text-xs font-bold text-bad">{formErr}</p>}
                <button className="btn-primary w-full py-3 text-sm" disabled={sending} onClick={submit}>
                  <ShoppingBag size={16} /> {sending ? tt('Bhej rahe hain…') : tf('Order bhejo · {total}', { total: money(total) })}
                </button>
                <p className="text-center text-[10px] text-ink3">{tt('Order seedha kitchen ko jata hai — aap isi page par uski haalat dekh sakenge.')}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Dish detail sheet — bada photo, chinh, variants/addons ── */}
      {detail && menu && (
        <div role="dialog" aria-modal="true" aria-label={detail.name} className="fixed inset-0 z-50 flex items-end justify-center" onKeyDown={(e) => { if (e.key === 'Escape') setDetailId(null); }}>
          <div className="qr-fade-in absolute inset-0 bg-black/65" onClick={() => setDetailId(null)} />
          <div className="qr-sheet-in no-scrollbar relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-line bg-surface p-4 text-ink"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
            {(() => {
              const pick = picks[detail.id];
              const qty = pick?.qty ?? 0;
              const closedCat = !categoryOpenAt(menu.hours ?? [], detail.category);
              const disabled = closedCat || !!detail.soldOut || viewOnly;
              const photo = itemPhoto(detail);
              const unitPrice = pick ? qrLineUnitPrice(pick) : (detail.variants?.length ? Math.min(...detail.variants.map((v) => v.price)) : detail.price);
              return (
                <div>
                  <div className="relative">
                    {photo
                      ? <img src={photo} alt="" className="h-52 w-full rounded-2xl object-cover" />
                      : <div className="relative flex h-52 items-center justify-center rounded-2xl bg-surface2"><ItemDoodleScene item={detail} size={168} /><AnimatedProp item={detail} size={168} motion={motionOn} /></div>}
                    <button type="button" aria-label={tt('Close')} className="absolute right-2 top-2 grid min-h-[38px] min-w-[38px] place-items-center rounded-full bg-black/55 text-white" onClick={() => setDetailId(null)}><X size={16} /></button>
                    {detail.chefSpecial && <span className="menu-float absolute bottom-2 left-2"><Doodle name={dishDoodleFor(detail)} size={26} /></span>}
                  </div>
                  <p className="mt-3 flex items-center gap-2">
                    <FoodMark type={detail.foodType} size={20} />
                    <span className="text-xl font-black leading-tight">{detail.name}</span>
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink3">
                    {detail.foodType && <span className="font-bold">{detail.foodType === 'veg' ? tt('Veg') : detail.foodType === 'nonveg' ? tt('Non-veg') : tt('Egg')}</span>}
                    <span>{detail.category}</span>
                    <SpiceStars level={detail.spiceLevel} />
                    {detail.prepMins ? <span className="inline-flex items-center gap-1"><Clock3 size={11} /> {tf('{mins} min', { mins: detail.prepMins })}</span> : null}
                    {detail.soldOut && <span className="rounded bg-bad/15 px-1.5 py-0.5 font-extrabold text-bad">{tt('Sold out today')}</span>}
                    {closedCat && !detail.soldOut && <span className="rounded bg-bad/15 px-1.5 py-0.5 font-extrabold text-bad">{tt('Abhi band hai')}</span>}
                  </p>
                  {detail.comboNote && <p className="mt-1.5 text-sm font-semibold text-brand">{detail.comboNote}</p>}
                  <p className="mt-2 text-lg font-extrabold">{money(unitPrice)}{detail.variants?.length && qty === 0 ? '+' : ''}{detail.unit && detail.unit !== 'pc' ? <span className="text-xs font-semibold text-ink3"> · per {detail.unit}</span> : null}</p>
                  {!disabled && (detail.variants?.length || detail.addons?.length) ? (
                    <div className="mt-3 space-y-2.5 border-t border-line/60 pt-3">
                      {!!detail.variants?.length && (
                        <div className="flex flex-wrap gap-1.5">
                          {detail.variants.map((v) => (
                            <button key={v.name} className={cx('chip text-[11px]', (pick?.variantName ?? detail.variants![0].name) === v.name && 'chip-on')}
                              onClick={() => setPick(detail, { variantName: v.name, qty: Math.max(1, qty) })}>
                              {v.name} · {money(v.price)}
                            </button>
                          ))}
                        </div>
                      )}
                      {!!detail.addons?.length && (
                        <div className="flex flex-wrap gap-1.5">
                          {detail.addons.map((a) => {
                            const on = (pick?.addons ?? []).some((x) => x.name === a.name);
                            return (
                              <button key={a.id} className={cx('chip text-[11px]', on && 'chip-on')}
                                onClick={() => setPick(detail, {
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
                  {!viewOnly && (
                    <div className="mt-4 flex items-center gap-3">
                      {qty > 0 && !disabled ? stepper(detail, qty, true) : null}
                      {disabled ? (
                        <p className="flex-1 rounded-xl bg-surface2 px-3 py-2.5 text-center text-sm font-bold text-ink2">{detail.soldOut ? tt('Sold out today') : tt('Abhi band hai')}</p>
                      ) : qty === 0 ? (
                        <button className="btn-primary flex-1 py-3 text-sm" onClick={() => setPick(detail, { qty: 1 })}>{tt('Add')} · {money(unitPrice)}</button>
                      ) : (
                        <button className="btn-primary flex-1 py-3 text-sm" onClick={() => { setDetailId(null); setCartOpen(true); }}>
                          {tt('Cart dekho')} · {money(total)}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
