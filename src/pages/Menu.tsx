import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, QrCode, Printer, Download, MessageCircle, Star, Rocket, RefreshCw, Link2, Eye, ShoppingBag, Check } from 'lucide-react';
import { useCatalog, useDebounced, searchProducts } from '@/hooks/useCatalog';
import { useTables } from '@/hooks/useData';
import { useSettings } from '@/store/settings';
import { useCloud } from '@/store/cloud';
import { liveGate } from '@/lib/live/engine';
import {
  encodeQrCfg, platformGuestUrl, GUEST_SITE_BASE, encodeMenuLink, shopSlug, isValidSlug, menuFingerprint, checkSlugAvailable,
  fetchQrStats, menuLinkFits, countUntypedItems, fetchGuestOrderHealth,
  type QrStats, type GuestOrderHealth,
} from '@/lib/qrorder';
import { buildShopSnapshot, publishShopMenu } from '@/lib/qrpublish';
import QRCode from 'qrcode';
import { money, num, cx } from '@/lib/format';
import { download } from '@/lib/csv';
import { qrDataUrl } from '@/lib/upi';
import { printHTML, waLink } from '@/lib/receipt';
import { Card, Stat, Empty, Badge, Input, Select, SearchBar, SectionTitle, Toggle, Tabs } from '@/components/ui';
import { toast } from '@/store/ui';
import { useT, tf } from '@/lib/i18n';
import { FoodMark, SpiceStars } from '@/components/pos/FoodMarks';
import { categoryOpenAt } from '@/lib/rms';
import { categoryHero, categoryDoodle, itemPhoto, dishDoodleFor, menuArtUrl, doodlePatternDataUri, doodleSvg, doodleDefsString, doodleUseSvg } from '@/lib/menuArt';
import { Doodle, ItemDoodleScene, DoodleSprite } from '@/components/pos/MenuDoodles';

/** Digital menu / catalogue — build a shareable QR menu or printable price card from your stock. */
export default function Menu() {
  const tt = useT();
  const { products } = useCatalog();
  const s = useSettings();
  const [tab, setTab] = useState<'build' | 'publish' | 'qr'>('build');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 150);
  const [cat, setCat] = useState('');
  const [cols, setCols] = useState(2);
  const [showImages, setShowImages] = useState(false);
  const [hideOut, setHideOut] = useState(true);
  const [onlyFav, setOnlyFav] = useState(false);
  const [title, setTitle] = useState('');
  /* QR ka default HAMESHA band guest menu (#/order) hai — app ka root
   * (POS) kabhi default nahi banta (owner ke phone par pakda gaya bug:
   * purana default root URL tha, scan karte hi pura POS khul jata tha). */
  const cloud = useCloud();
  const tables = (useTables() || []) as any[];
  const [qrMode, setQrMode] = useState<'guest' | 'table' | 'custom'>('guest');
  const [qrTableId, setQrTableId] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [qr, setQr] = useState('');
  const dbOn = liveGate();
  const cfgParam = useMemo(
    () => (dbOn ? encodeQrCfg(cloud.cfg, s.shopName) : ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dbOn, cloud.cfg, s.shopName],
  );
  const selTable = tables.find((t) => t.id === qrTableId) ?? tables[0];
  /* Dukaan ka apna code (slug) — har guest link me s= bankar jata hai. */
  const slug = shopSlug(s.qrSlug, s.shopName);
  /* Phase 4: QR ab ALAG platform guest site ke bante hain (POS app ke
   * pate se koi sambandh nahi) — link me slug dikhta hai, pehchan cfg
   * me bandhi hai. Purane menu.html wale QR bhi chalte rahenge. */
  const qrUrl = qrMode === 'custom'
    ? customUrl.trim()
    : qrMode === 'table' && selTable
      ? platformGuestUrl(slug, cfgParam || undefined, selTable.name)
      : platformGuestUrl(slug, cfgParam || undefined);

  /* ---------- Publish Centre ki haalat ---------- */
  const [publishing, setPublishing] = useState(false);
  const [slugDraft, setSlugDraft] = useState('');
  const [slugMsg, setSlugMsg] = useState('');
  const [stats, setStats] = useState<QrStats | null>(null);
  const [statsBusy, setStatsBusy] = useState(false);
  const [health, setHealth] = useState<GuestOrderHealth | null>(null);
  const currentSnap = useMemo(() => buildShopSnapshot(products as any, s), [products, s]);
  const untypedCount = useMemo(() => countUntypedItems(currentSnap.items), [currentSnap]);
  const hasUpiId = (s.upiAccounts ?? []).some((u: any) => (u.vpa || '').trim());
  const currentHash = useMemo(() => menuFingerprint(currentSnap), [currentSnap]);
  const menuChanged = s.qrMenuVersion > 0 && s.qrMenuPublishedHash !== '' && currentHash !== s.qrMenuPublishedHash;
  const autoBusyRef = useRef(false);

  const doPublish = async (silent = false) => {
    if (!dbOn) return;
    setPublishing(true);
    const { ok, snap, hash } = await publishShopMenu(cloud.cfg, products as any, s);
    if (ok) {
      s.set({ qrMenuVersion: snap.version ?? 1, qrMenuPublishedTs: snap.ts, qrMenuPublishedHash: hash });
      if (!silent) toast(tt('Menu LIVE ho gaya — QR par ab yahi menu dikhega'));
    } else if (!silent) {
      toast(tt('Menu publish nahi hua — database connection check karein'), 'err');
    }
    setPublishing(false);
  };

  /* Auto-publish (owner ka toggle, default OFF): menu badle aur
   * Publish Centre khula ho to 6 sec me khud live. */
  useEffect(() => {
    if (!s.qrAutoPublish || !dbOn || !menuChanged || autoBusyRef.current) return;
    const t = setTimeout(async () => {
      autoBusyRef.current = true;
      await doPublish(true);
      autoBusyRef.current = false;
    }, 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.qrAutoPublish, dbOn, menuChanged, currentHash]);

  const loadStats = async () => {
    if (!dbOn) return;
    setStatsBusy(true);
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    setStats(await fetchQrStats(cloud.cfg, dayStart.getTime()));
    setHealth(await fetchGuestOrderHealth(cloud.cfg));
    setStatsBusy(false);
  };
  useEffect(() => { if (tab === 'publish') loadStats(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tab, dbOn]);

  const saveSlug = async () => {
    const v = slugDraft.trim().toLowerCase();
    if (!isValidSlug(v)) { setSlugMsg(tt('Code aisa rakho: chhote akshar, ank aur - hi, 3-24 akshar (e.g. zaffraan-dilli)')); return; }
    if (dbOn) {
      const r = await checkSlugAvailable(cloud.cfg, v, s.shopName);
      if (r === 'taken') { setSlugMsg(tt('Ye code is database me kisi aur dukaan ne le rakha hai — dusra chuno')); return; }
    }
    s.set({ qrSlug: v });
    setSlugDraft('');
    setSlugMsg(tt('Code save ho gaya — guest link aur QR me ab yahi code lagega'));
  };

  /* Bina-DB view-only link (chhota menu link me sama jaye tabhi) */
  const linkSnap = currentSnap;
  const linkFits = useMemo(() => { try { return menuLinkFits(linkSnap); } catch { return false; } }, [linkSnap]);
  const viewLink = linkFits ? `${GUEST_SITE_BASE}?s=${encodeURIComponent(slug)}&m=${encodeMenuLink(linkSnap)}` : '';

  const cats = useMemo(() => [...new Set<string>((products as any[]).map((p) => p.category).filter(Boolean))].sort(), [products]);

  const items = useMemo(() => {
    let list: any[] = products as any[];
    if (dq.trim()) list = searchProducts(list as any, dq, 500) as any[];
    if (cat) list = list.filter((p) => p.category === cat);
    if (hideOut) list = list.filter((p) => !p.trackStock || p.stock > 0);
    if (onlyFav) list = list.filter((p) => p.favorite);
    return list.slice(0, 400);
  }, [products, dq, cat, hideOut, onlyFav]);

  const grouped = useMemo(() => {
    const m = new Map<string, any[]>();
    items.forEach((p) => m.set(p.category || 'Other', [...(m.get(p.category || 'Other') || []), p]));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  useEffect(() => {
    if (!qrUrl) { setQr(''); return; }
    qrDataUrl(qrUrl, 320).then(setQr).catch(() => setQr(''));
  }, [qrUrl]);

  /* Har table ke liye usi table ke QR ke saath table tent — ek print me
   * saari tables ke tent (har QR me wahi table bandha hua). Table na ho
   * to abhi wala QR hi ek tent par print hota hai. */
  const printTableTents = async () => {
    const initial = esc((title || s.shopName).trim().charAt(0).toUpperCase() || 'S');
    const tent = (qrImg: string, heading: string, sub: string) => `<div style="display:inline-block;text-align:center;border:1.5px solid #c9a45c;border-radius:14px;padding:0 14px 16px;margin:6px;width:230px;vertical-align:top;overflow:hidden">
      <div style="background:linear-gradient(90deg,#8a5a17,#c9a45c);margin:0 -14px 10px;padding:10px 8px">
        <span style="display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#fffaf0;color:#8a5a17;font-weight:900;font-size:17px;font-family:Georgia,serif">${initial}</span>
        <h1 style="margin:4px 0 0;font-size:17px;color:#fff7e8;font-family:Georgia,serif">${esc(heading)}</h1>
      </div>
      <p style="color:#666;margin:0 0 8px;font-size:12px">${esc(sub)}</p>
      <img src="${qrImg}" style="width:200px;height:200px"/><p style="color:#666;font-size:11px;margin:6px 0 0">${esc(s.phone || '')}</p></div>`;
    if (tables.length) {
      const cards: string[] = [];
      for (const t of tables) {
        const img = await QRCode.toDataURL(platformGuestUrl(slug, cfgParam || undefined, t.name), { width: 260, margin: 1 });
        cards.push(tent(img, title || s.shopName, `${t.name} · ${tt('Scan karke order karein')}`));
      }
      printHTML(`<div style="text-align:center;font-family:system-ui;padding:16px">${cards.join('')}</div>`);
    } else if (qr) {
      printHTML(`<div style="text-align:center;font-family:system-ui;padding:40px">${tent(qr, title || s.shopName, 'Scan for menu')}</div>`);
    }
  };

  /* QR Studio: har table ka QR ek jagah — thumbnail + alag download. */
  const [tableQrs, setTableQrs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (tab !== 'qr' || !tables.length) return;
    (async () => {
      const out: Record<string, string> = {};
      for (const t of tables) {
        out[t.id] = await QRCode.toDataURL(platformGuestUrl(slug, cfgParam || undefined, t.name), { width: 220, margin: 1 });
      }
      setTableQrs(out);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, tables.length, slug, cfgParam]);

  const menuHTML = () => {
    const head = title || s.shopName;
    const mark = (t?: string) => {
      if (!t) return '';
      const col = t === 'veg' ? '#16a34a' : t === 'nonveg' ? '#b91c1c' : '#d97706';
      return `<svg width="13" height="13" viewBox="0 0 20 20" style="vertical-align:-2px;margin-right:5px"><rect x="1.5" y="1.5" width="17" height="17" rx="3" fill="none" stroke="${col}" stroke-width="2"/><circle cx="10" cy="10" r="4.2" fill="${col}"/></svg>`;
    };
    const body = grouped.map(([c, list]) => {
      const hero = categoryHero(c);
      const closedTag = !categoryOpenAt(s.menuCategoryHours, c) ? ' <span class="closed">· Closed now</span>' : '';
      const doodle = doodleSvg(categoryDoodle(c), { size: 25, mono: hero ? '#ffe9bd' : '#a4712f' });
      const headHtml = hero
        ? `<div class="cat-hero"><img src="${menuArtUrl(hero)}" alt=""/><div class="cat-shade"></div><div class="cat-title">${doodle}<h2>${esc(c)}</h2>${closedTag}</div></div>`
        : `<div class="cat-plain"><span class="rule"></span>${doodle}<h2>${esc(c)}</h2>${closedTag}<span class="rule"></span></div>`;
      const rows = list.map((p) => {
        const photo = itemPhoto(p);
        const dishDoodle = dishDoodleFor(p);
        const base = p.variants?.length ? Math.min(...p.variants.map((v: any) => v.price)) : p.price;
        const meta = [
          p.brand ? esc(p.brand) : '',
          p.unit && p.unit !== 'pc' ? `per ${esc(p.unit)}` : '',
          p.prepMins ? `${p.prepMins} min` : '',
          p.spiceLevel ? `<span class="spice">${'★'.repeat(Math.min(3, p.spiceLevel))}</span>` : '',
        ].filter(Boolean).join(' · ');
        return `<div class="it"${p.soldOut ? ' style="opacity:.55"' : ''}>
          ${photo ? `<img class="thumb" src="${photo}" alt=""/>` : `<span class="iscene">${doodleUseSvg(dishDoodle, 24)}</span>`}
          <div class="main">
            <div class="row"><span class="n">${mark(p.foodType)}${esc(p.name)}${p.chefSpecial ? '<span class="tag">Chef special</span>' : ''}${p.soldOut ? '<span class="tag sold">Sold out</span>' : ''}</span><span class="dots"></span><span class="p">${money(base, s.currency)}${p.variants?.length ? '+' : ''}</span></div>
            ${meta ? `<div class="meta">${meta}</div>` : ''}
            ${p.variants?.length ? `<div class="meta">${p.variants.map((v: any) => `${esc(v.name)} ${money(v.price, s.currency)}`).join(' · ')}</div>` : ''}
            ${p.addons?.length ? `<div class="meta">Add-ons: ${p.addons.map((a: any) => `${esc(a.name)} +${money(a.price, s.currency)}`).join(', ')}</div>` : ''}
            ${p.comboNote ? `<div class="combo">${esc(p.comboNote)}</div>` : ''}
          </div>
        </div>`;
      }).join('');
      return `<section>${headHtml}<div class="items">${rows}</div></section>`;
    }).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(head)} — Menu</title><style>
*{box-sizing:border-box}
body{margin:0;background:#efe3cb;background-image:${doodlePatternDataUri('#b98a4a', 0.10)};font-family:Georgia,'Times New Roman',serif;color:#2b2118;padding:22px 14px}
.paper{max-width:880px;margin:0 auto;background:#fffaf0;border:1.5px solid #c9a45c;outline:1px solid #c9a45c;outline-offset:5px;padding:30px 34px 22px;box-shadow:0 6px 30px rgba(90,60,10,.18)}
header{text-align:center}
.orn{display:flex;align-items:center;justify-content:center;gap:10px}
h1{margin:8px 0 2px;font-size:37px;font-weight:700;letter-spacing:.5px}
.addr{color:#8a7554;font-size:11.5px;margin-top:3px;font-family:system-ui,sans-serif}
.menuword{font-size:12px;letter-spacing:6px;color:#a4712f;font-family:system-ui,sans-serif;font-weight:700}
.cover{width:100%;height:180px;object-fit:cover;border-radius:10px;margin-top:14px}
section{margin-top:22px}
.cat-hero{position:relative;height:104px;border-radius:10px;overflow:hidden;break-inside:avoid;margin-bottom:4px}
.cat-hero img{width:100%;height:100%;object-fit:cover}
.cat-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(43,28,8,.74),rgba(43,28,8,.10))}
.cat-title{position:absolute;left:16px;bottom:10px;display:flex;align-items:center;gap:9px;color:#fff7e8}
.cat-title h2{margin:0;font-size:21px;letter-spacing:2.5px;text-transform:uppercase}
.cat-plain{display:flex;align-items:center;justify-content:center;gap:10px;break-inside:avoid}
.cat-plain h2{margin:0;font-size:19px;letter-spacing:2.5px;text-transform:uppercase;color:#6b4423}
.rule{flex:0 0 64px;border-top:1.5px solid #c9a45c}
.closed{color:#e2574c;font-size:11px;font-family:system-ui,sans-serif;letter-spacing:0;text-transform:none}
.items{columns:var(--c);column-gap:36px;margin-top:8px}
.it{display:flex;gap:9px;padding:7px 1px;border-bottom:1px solid #eee0c6;break-inside:avoid}
.thumb{width:42px;height:42px;border-radius:8px;object-fit:cover;flex:0 0 auto}
.iscene{display:inline-flex;align-items:flex-end;gap:1px;flex:0 0 auto;padding-top:1px}
.main{flex:1;min-width:0}
.row{display:flex;align-items:baseline}
.n{font-size:14.5px;font-weight:600}
.dots{flex:1;border-bottom:2px dotted #cbb27f;margin:0 7px 3px;min-width:18px}
.p{font-weight:700;font-size:14.5px;white-space:nowrap}
.meta{color:#8a7554;font-size:11px;font-family:system-ui,sans-serif;margin-top:1px}
.spice{color:#c93a2e}
.tag{display:inline-block;background:#b45309;color:#fff;font-size:8.5px;font-weight:700;border-radius:20px;padding:1.5px 7px;margin-left:6px;vertical-align:2px;font-family:system-ui,sans-serif;letter-spacing:.4px}
.tag.sold{background:#c0392b}
.combo{color:#1d7a4f;font-size:11.5px;font-style:italic;margin-top:1px}
footer{margin-top:26px;text-align:center;color:#8a7554;font-size:11px;border-top:1px solid #e3d3ac;padding-top:12px;font-family:system-ui,sans-serif}
@media print{body{background:#fff;padding:0}.paper{box-shadow:none}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
@media(max-width:640px){.items{columns:1}.paper{padding:20px 16px}h1{font-size:29px}}
</style></head><body>
${doodleDefsString()}
<div class="paper" style="--c:${cols}">
<header>
  <div class="orn">${doodleSvg('wheat', { size: 22, mono: '#a4712f' })}${doodleSvg('flame', { size: 24, mono: '#a4712f' })}${doodleSvg('wheat', { size: 22, mono: '#a4712f' })}</div>
  <h1>${esc(head)}</h1>
  <div class="addr">${esc(s.address || '')} ${s.phone ? '· ' + esc(s.phone) : ''}</div>
  <div class="orn" style="margin-top:14px"><span class="rule"></span><span class="menuword">MENU</span><span class="rule"></span></div>
  <img class="cover" src="${menuArtUrl('hero-tandoor.webp')}" alt=""/>
</header>
${body}
<footer>${num(items.length)} items · Prices inclusive of taxes where applicable · Powered by SwiftPOS Pro</footer>
</div>
</body></html>`;
  };

  const textMenu = () => [`*${title || s.shopName}*`, '', ...grouped.map(([c, list]) =>
    [`*${c}*`, ...list.slice(0, 40).map((p) => `• ${p.name} — ${money(p.price, s.currency)}`)].join('\n')).slice(0, 12), '',
    s.phone ? `Order: ${s.phone}` : ''].join('\n');

  return (
    <div className="space-y-3">
      <DoodleSprite />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Items on menu')} value={num(items.length)} tone="brand" icon={<BookOpen size={16} />} />
        <Stat label={tt('Sections')} value={num(grouped.length)} tone="ok" />
        <Stat label={tt('Catalogue size')} value={num(products.length)} tone="ok" />
        <Stat label={tt('Favourites')} value={num((products as any[]).filter((p) => p.favorite).length)} tone="warn" icon={<Star size={16} />} />
      </div>

      <Card>
        <SectionTitle title={tt('Digital menu & QR catalogue')} sub={tt('Apne stock se hi menu/price-list banaiye — print, WhatsApp ya QR se share')}
          right={<div className="flex flex-wrap gap-2">
            <button className="btn-soft" onClick={() => window.open(waLink('', textMenu()), '_blank')}><MessageCircle size={15} /> WhatsApp</button>
            <button className="btn-soft" onClick={() => download(`menu-${Date.now()}.html`, menuHTML(), 'text/html')}><Download size={15} /> {tt('Download HTML')}</button>
            <button className="btn-primary" onClick={() => { printHTML(menuHTML()); toast(tt('Print dialog khul raha hai')); }}><Printer size={15} /> {tt('Print menu')}</button>
          </div>} />
        <Tabs active={tab} onChange={(t) => setTab(t as any)} tabs={[{ id: 'build', label: tt('Build menu') }, { id: 'publish', label: tt('Publish Centre') }, { id: 'qr', label: tt('QR Studio') }]} />
      </Card>

      {tab === 'build' && (
        <>
          <Card>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs text-ink3">{tt('Menu title')}<Input className="mt-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={s.shopName} /></label>
              <label className="text-xs text-ink3">{tt('Section / category')}
                <Select className="mt-1" value={cat} onChange={(e) => setCat(e.target.value)}>
                  <option value="">{tt('All categories')}</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select></label>
              <label className="text-xs text-ink3">{tt('Columns')}
                <Select className="mt-1" value={cols} onChange={(e) => setCols(+e.target.value)}>
                  <option value={1}>{tt('1 column')}</option><option value={2}>{tt('2 columns')}</option><option value={3}>{tt('3 columns')}</option>
                </Select></label>
              <div className="flex flex-col justify-end gap-1.5">
                <Toggle checked={hideOut} onChange={setHideOut} label={tt('Hide out-of-stock')} />
                <Toggle checked={onlyFav} onChange={setOnlyFav} label={tt('Only favourites')} />
                <Toggle checked={showImages} onChange={setShowImages} label={tt('Show item codes')} />
              </div>
            </div>
            <div className="mt-3"><SearchBar value={q} onChange={setQ} placeholder={tt('Filter items for the menu…')} /></div>
          </Card>

          {grouped.length === 0 ? <Empty title={tt('No items match')} icon={<BookOpen size={22} />} /> : (
            <Card>
              <p className="mb-2 text-[11px] uppercase tracking-widest text-ink3">{tt('Live preview')}</p>
              <div className="rounded-xl border border-line bg-surface p-4" style={{ backgroundImage: doodlePatternDataUri('#b98a4a', 0.05) }}>
                <div className="border-b border-line pb-2 text-center">
                  <p className="flex items-center justify-center gap-2 text-lg font-extrabold text-ink">
                    <Doodle name="flame" size={20} />{title || s.shopName}<Doodle name="wheat" size={20} />
                  </p>
                  <p className="text-[11px] text-ink3">{s.address} {s.phone ? '· ' + s.phone : ''}</p>
                </div>
                {grouped.map(([c, list]) => {
                  const closed = !categoryOpenAt(s.menuCategoryHours, c);
                  return (
                  <div key={c} className="mt-3">
                    <p className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-brand">
                      {categoryHero(c) && <img src={menuArtUrl(categoryHero(c)!)} alt="" className="h-8 w-12 rounded-md object-cover" />}
                      <Doodle name={categoryDoodle(c)} size={18} />
                      {c}
                      {closed && <span className="rounded bg-bad/15 px-1.5 py-0.5 text-[9px] font-extrabold normal-case tracking-normal text-bad">{tt('Closed now (menu hours)')}</span>}
                    </p>
                    <div className={cx('grid gap-1.5', cols === 1 ? 'grid-cols-1' : cols === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3')}>
                      {list.slice(0, 60).map((p) => (
                        <div key={p.id} className={cx('flex items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-1.5', p.soldOut && 'opacity-60')}>
                          <span className="flex min-w-0 items-center gap-1.5">
                            {itemPhoto(p)
                              ? <img src={itemPhoto(p)} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />
                              : <ItemDoodleScene item={p} size={32} />}
                            <span className="min-w-0">
                              <span className="flex items-center gap-1 truncate text-xs font-bold text-ink">
                                <FoodMark type={p.foodType} size={12} />
                                <span className="truncate">{p.name}</span>
                                {p.chefSpecial && <span className="shrink-0 rounded bg-warn/20 px-1 py-px text-[8px] font-extrabold text-warn">{tt('Chef special')}</span>}
                                {p.soldOut && <span className="shrink-0 rounded bg-bad/15 px-1 py-px text-[8px] font-extrabold text-bad">{tt('Sold out today')}</span>}
                              </span>
                              <span className="flex items-center gap-1.5 text-[10px] text-ink3">
                                <SpiceStars level={p.spiceLevel} />
                                {p.prepMins ? <span>{tf('{mins} min', { mins: p.prepMins })}</span> : null}
                                {p.variants?.length ? <span>{tf('{n} variants', { n: p.variants.length })}</span> : null}
                                {p.addons?.length ? <span>{tf('{n} add-ons', { n: p.addons.length })}</span> : null}
                                {showImages && p.barcode ? <span>· {p.barcode}</span> : null}
                              </span>
                              {p.comboNote && <span className="block truncate text-[10px] font-semibold text-brand">{p.comboNote}</span>}
                            </span>
                          </span>
                          <span className="whitespace-nowrap font-mono text-xs font-bold text-ink">{money(p.variants?.length ? Math.min(...p.variants.map((v: any) => v.price)) : p.price, s.currency)}{p.variants?.length ? '+' : ''}</span>
                        </div>
                      ))}
                    </div>
                    {list.length > 60 && <p className="mt-1 text-[10px] text-ink3">{tf('+{count} more items in the exported menu', { count: list.length - 60 })}</p>}
                  </div>
                  );
                })}
              </div>
            </Card>
          )}
        </>
      )}

      {tab === 'publish' && (
        <>
          <Card>
            <SectionTitle title={tt('Menu Live karo — Publish Centre')}
              sub={tt('Ek hi app link hai; har dukaan ki pehchan uske code aur uske apne database se hoti hai — alag hosting nahi chahiye')} />
            {!dbOn ? (
              <div className="space-y-3">
                <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2.5 text-xs font-semibold text-warn">
                  {tt('Live menu aur QR order ke liye pehle database (Supabase/Firebase) jodna hoga — menu aur order dukaan ke apne database me rehte hain, isiliye har dukaan ka menu alag aur surakshit rehta hai. Database jode bina menu LIVE nahi ho sakta.')}
                </p>
                {linkFits ? (
                  <div className="rounded-xl border border-line bg-surface2 p-3">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-ink"><Link2 size={13} /> {tt('Tab tak: sirf menu dekhne wala link')}</p>
                    <p className="mt-1 text-[11px] text-ink3">{tt('Aapka menu chhota hai — poora menu is ek link ke andar sama jata hai. Customer menu dekh sakega, par order nahi kar payega (order ke liye database lazmi hai).')}</p>
                    <p className="mt-2 break-all rounded-lg border border-line bg-surface px-2.5 py-2 font-mono text-[10px] text-ink3">{viewLink}</p>
                    <div className="mt-2 flex gap-2">
                      <button className="btn-soft" onClick={() => { navigator.clipboard?.writeText(viewLink).catch(() => {}); toast(tt('Link copy ho gaya')); }}><Link2 size={14} /> {tt('Link copy karo')}</button>
                      <button className="btn-soft" onClick={() => window.open(waLink('', viewLink), '_blank')}><MessageCircle size={14} /> {tt('WhatsApp par bhejo')}</button>
                    </div>
                  </div>
                ) : (
                  <p className="rounded-lg border border-line bg-surface2 px-3 py-2.5 text-xs text-ink2">
                    {tt('Aapka menu bada hai — itna bada menu ek link ke andar nahi sama sakta. Is size par bina database ke menu link nahi banega; live menu ke liye database jodna hi hoga.')}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button className="btn-primary px-4 py-2.5" disabled={publishing} onClick={() => doPublish()}>
                    <Rocket size={16} /> {publishing ? tt('Live ho raha hai…') : s.qrMenuVersion === 0 ? tt('Menu Live karo') : tt('Naya version live karo')}
                  </button>
                  <div className="text-xs text-ink2">
                    {s.qrMenuVersion > 0 ? (
                      <>
                        <p className="font-bold text-ink">{tf('Version {v} LIVE hai', { v: s.qrMenuVersion })}</p>
                        <p>{tf('Aakhri publish: {when} · {n} items live hain', { when: new Date(s.qrMenuPublishedTs).toLocaleString(), n: currentSnap.items.length })}</p>
                      </>
                    ) : (
                      <p className="font-bold text-ink">{tt('Menu abhi tak LIVE nahi hai — pehla publish baki hai')}</p>
                    )}
                  </div>
                </div>
                {menuChanged && (
                  <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2.5 text-xs font-semibold text-warn">
                    {tt('Menu badla hai — naya version live karna baki hai. (Item, keemat ya sold-out badla hai; QR par abhi purana menu dikh raha hai.)')}
                  </p>
                )}
                {!menuChanged && s.qrMenuVersion > 0 && (
                  <p className="flex items-center gap-1.5 rounded-lg border border-ok/40 bg-ok/10 px-3 py-2.5 text-xs font-semibold text-ok">
                    <Check size={14} /> {tt('Menu taaza hai — jo app me hai, wahi QR par live hai.')}
                  </p>
                )}
                <Toggle checked={s.qrAutoPublish} onChange={(v) => s.set({ qrAutoPublish: v })}
                  label={tt('Auto-publish: menu badlte hi khud live ho jaye (sold-out jaise taaza badlav ke liye)')} />
                <Toggle checked={s.qrGuestUpi} onChange={(v) => s.set({ qrGuestUpi: v })}
                  label={tt('Guest page par UPI payment dikhao (QR + UPI app button)')} />
                {!hasUpiId && (
                  <p className="text-[11px] font-semibold text-warn">{tt('Settings me UPI ID joda hi nahi hai — pehle UPI ID jodein, tabhi guest ko UPI QR dikhega.')}</p>
                )}
                {untypedCount > 0 && (
                  <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2.5 text-xs font-semibold text-warn">
                    {tf('{n} items par veg/non-veg chinh set nahi hai', { n: untypedCount })}
                    <span className="mt-0.5 block text-[11px] font-medium text-ink2">{tt('Inpar guest menu me chinh nahi dikhega aur Veg/Non-veg filter me ye nahi ayenge. Menu editor (Build menu) me har dish ka type bhar dein.')}</span>
                  </p>
                )}
                {!s.appLockPin && (
                  <div className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2.5">
                    <p className="text-xs font-bold text-warn">{tt('Menu live hai — POS ko PIN se band karna behtar rahega')}</p>
                    <p className="mt-0.5 text-[11px] text-ink2">{tt('Guest QR alag page par sirf menu kholta hai — POS usme hai hi nahi. Phir bhi dukaan ke device par app khulte hi PIN mange, iske liye Settings → Security me app lock PIN laga lo.')}</p>
                    <Link to="/settings?tab=security" className="btn-soft mt-2 inline-flex px-3 py-1.5 text-[11px] font-bold">{tt('PIN lagane jao')}</Link>
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card>
            <SectionTitle title={tt('Dukaan ka apna code')} sub={tt('Guest link me yahi code dikhta hai — yaad rakhna aur bolna aasan')} />
            <p className="mb-2 break-all rounded-lg border border-line bg-surface2 px-2.5 py-2 font-mono text-[10px] text-ink3">
              {platformGuestUrl(slug, cfgParam || undefined)}
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-52 flex-1 text-xs text-ink3">{tt('Apna code (chhote akshar, ank, -)')}
                <Input className="mt-1" value={slugDraft} onChange={(e) => setSlugDraft(e.target.value)} placeholder={slug} />
              </label>
              <button className="btn-soft" onClick={saveSlug}>{tt('Code save karo')}</button>
            </div>
            {slugMsg && <p className="mt-2 text-[11px] font-semibold text-ink2">{slugMsg}</p>}
            <label className="mt-3 block text-xs text-ink3">{tt('Khulne ka samay (guest menu me dikhega)')}
              <Input className="mt-1" value={s.openHours} onChange={(e) => s.set({ openHours: e.target.value })} placeholder="11 AM – 11 PM" />
            </label>
            <p className="mt-2 text-[11px] text-ink3">{tt('Naam, pata aur phone Settings se aata hai — guest menu ke upar wahi dikhta hai, phone par call ka button bhi. Badlav agle publish se live hoga.')}</p>
          </Card>

          {dbOn && (
            <Card>
              <SectionTitle title={tt('QR ginati')} sub={tt('QR se kitne log menu dekh rahe hain, kitne order aa rahe hain')}
                right={<button className="btn-soft" disabled={statsBusy} onClick={loadStats}><RefreshCw size={14} /> {tt('Taaza karo')}</button>} />
              <div className="grid grid-cols-3 gap-3">
                <Stat label={tt('Aaj menu khule')} value={num(stats?.views ?? 0)} tone="brand" icon={<Eye size={15} />} />
                <Stat label={tt('Aaj QR order')} value={num(stats?.orders ?? 0)} tone="ok" icon={<ShoppingBag size={15} />} />
                <Stat label={tt('Kul QR order')} value={num(stats?.totalOrders ?? 0)} tone="ok" />
              </div>
              <p className="mt-2 text-[11px] text-ink3">{tf('Aaj QR se {views} menu khule, {orders} order aye', { views: stats?.views ?? 0, orders: stats?.orders ?? 0 })}</p>
              {health && (
                <p className={cx('mt-2 rounded-lg border px-3 py-2 text-[11px] font-semibold', health.ok ? 'border-line bg-surface2 text-ink2' : 'border-bad/40 bg-bad/10 text-bad')}>
                  {!health.ok
                    ? tt('DB se guest orders ki jaanch nahi ho payi')
                    : health.latestTs > 0
                      ? tf('DB me guest orders: {n} · aakhri order: {when} · jaanch: {at}', { n: health.count, when: new Date(health.latestTs).toLocaleString(), at: new Date(health.checkedAt).toLocaleTimeString() })
                      : tf('DB me guest orders: {n} · jaanch: {at}', { n: health.count, at: new Date(health.checkedAt).toLocaleTimeString() })}
                </p>
              )}
            </Card>
          )}
        </>
      )}

      {tab === 'qr' && (
        <Card>
          <SectionTitle title={tt('QR Studio')} sub={tt('Table par chipka dijiye — customer scan karke SIRF guest menu dekhega, POS nahi khulega')} />
          <div className="flex flex-wrap gap-1.5">
            <button className={cx('chip', qrMode === 'guest' && 'chip-on')} onClick={() => setQrMode('guest')}>{tt('App ka guest menu (suggested)')}</button>
            <button className={cx('chip', qrMode === 'table' && 'chip-on')} onClick={() => setQrMode('table')}>{tt('Har table ka alag QR')}</button>
            <button className={cx('chip', qrMode === 'custom' && 'chip-on')} onClick={() => setQrMode('custom')}>{tt('Apna custom link')}</button>
          </div>

          {qrMode === 'table' && (
            <label className="mt-3 block text-xs text-ink3">{tt('Table chunein — QR me yahi table bandha rahega, guest ko table number nahi dalna padega')}
              <Select className="mt-1" value={selTable?.id ?? ''} onChange={(e) => setQrTableId(e.target.value)}>
                {tables.length === 0 && <option value="">{tt('Koi table nahi hai — pehle Tables me table jodein')}</option>}
                {tables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select></label>
          )}
          {qrMode === 'custom' && (
            <label className="mt-3 block text-xs text-ink3">{tt('Apna link — QR scan karne par yahi link khulega')}
              <Input className="mt-1" value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} placeholder="https://…" /></label>
          )}
          {qrMode !== 'custom' && (
            <p className="mt-3 break-all rounded-lg border border-line bg-surface2 px-2.5 py-2 font-mono text-[10px] text-ink3">{qrUrl}</p>
          )}
          {!dbOn && qrMode !== 'custom' && (
            <p className="mt-2 rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-2 text-[11px] font-semibold text-warn">
              {tt('Guest menu asal me khulne ke liye pehle database (Supabase/Firebase) connect karein aur Publish Centre se menu LIVE karein. Bina database ke bhi QR sirf guest page ka band sandesh dikhayega — POS kabhi nahi khulega.')}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-4">
            {qr
              ? <div className="rounded-xl bg-white p-3 text-center"><img src={qr} alt="Menu QR" className="h-52 w-52" /><p className="mt-1 text-[11px] font-bold text-black">{title || s.shopName}{qrMode === 'table' && selTable ? ` · ${selTable.name}` : ''}</p></div>
              : <p className="text-xs text-ink3">{tt('QR banane ke liye link bharein')}</p>}
            <div className="space-y-2 text-xs text-ink3">
              <Badge tone="brand"><QrCode size={10} /> 320px PNG</Badge>
              <p>{tt('1. Scan karte hi customer ko sirf guest menu dikhega — menu, order aur apne order ki haalat. POS/sidebar/billing bilkul nahi khulega.')}</p>
              <p>{tt('2. Menu badle to Publish Centre se dobara LIVE karein — QR wahi rahega, menu naya khulega.')}</p>
              <p>{tt('3. Har table ka alag QR print karke usi table par lagaiye — guest ko table number nahi dalna padega.')}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button className="btn-soft" onClick={() => qr && download('menu-qr.png', dataUrlToBlob(qr), 'image/png')}><Download size={15} /> {tt('Save QR')}</button>
                <button className="btn-soft" onClick={printTableTents}><Printer size={15} /> {tt('Saare table tent print karo')}</button>
                {qrMode !== 'custom' && <button className="btn-soft" onClick={() => window.open(waLink('', `${s.shopName} — Menu: ${qrUrl}`), '_blank')}><MessageCircle size={15} /> {tt('Link WhatsApp par bhejo')}</button>}
              </div>
            </div>
          </div>

          {tables.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="mb-2 text-xs font-bold text-ink">{tt('Har table ke QR — ek jagah')}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {tables.map((t) => (
                  <div key={t.id} className="rounded-xl border border-line bg-white p-2.5 text-center">
                    {tableQrs[t.id]
                      ? <img src={tableQrs[t.id]} alt={t.name} className="mx-auto h-32 w-32" />
                      : <div className="mx-auto grid h-32 w-32 place-items-center text-[10px] text-neutral-400">{tt('QR ban raha hai…')}</div>}
                    <p className="mt-1 text-[11px] font-bold text-black">{s.shopName}</p>
                    <p className="text-[10px] text-neutral-500">{t.name}</p>
                    <button className="btn-soft mt-1.5 px-2 py-1 text-[10px]" disabled={!tableQrs[t.id]}
                      onClick={() => tableQrs[t.id] && download(`qr-${t.name}.png`, dataUrlToBlob(tableQrs[t.id]), 'image/png')}>
                      <Download size={12} /> {tt('Download')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

const esc = (x: string) => String(x || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
function dataUrlToBlob(u: string) {
  const [meta, b64] = u.split(',');
  const bin = atob(b64); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: meta.split(':')[1].split(';')[0] });
}
