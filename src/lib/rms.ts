/** RMS (Restaurant Management System) — saari restaurant ginati ka ek
 * hi ghar: line ki asal keemat (addons ke saath), KOT number/haalat,
 * table merge/split/transfer, bill split, category ke samay (menu
 * hours), recipe se stock ki khapat, aur RMS reports. Saare function
 * shudh (pure) hain — UI aur tests dono yahi istemal karte hain. */
import type { CartLine, HeldBill, KotLineState, LiveOrder, Order, Product, Recipe, Sale, Table } from '@/db/types';

/* ------------------------------------------------------------ line math */
/** Ek line ki unit keemat — base price + chune hue addons. Bill ki
 * har ginati (calc, receipt, KOT) yahi istemal kare. */
export function lineUnitPrice(l: Pick<CartLine, 'price' | 'addons'>): number {
  const add = (l.addons ?? []).reduce((t, a) => t + (a.price || 0), 0);
  return +(l.price + add).toFixed(2);
}

export function lineTotal(l: Pick<CartLine, 'price' | 'addons' | 'qty' | 'discount'>): number {
  return +(lineUnitPrice(l) * l.qty - (l.discount || 0)).toFixed(2);
}

/** Addon toggle — chuna hua addon dobara dabane par hat jata hai. */
export function toggleAddon(
  line: Pick<CartLine, 'addons'>, addon: { name: string; price: number },
): { name: string; price: number }[] {
  const cur = line.addons ?? [];
  return cur.some((a) => a.name === addon.name)
    ? cur.filter((a) => a.name !== addon.name)
    : [...cur, { name: addon.name, price: addon.price }];
}

/* ------------------------------------------------------------- courses */
export const COURSES = [
  { id: 'starter', label: 'Starters' },
  { id: 'main', label: 'Main course' },
  { id: 'dessert', label: 'Dessert' },
  { id: 'drink', label: 'Drinks' },
] as const;

export const courseRank = (c?: string): number => {
  const i = COURSES.findIndex((x) => x.id === c);
  return i < 0 ? 1 : i; // course na ho to main course ke saath ginna
};

/** KOT ke liye lines ko course ke kram me sajao (starters pehle). */
export function sortByCourse<T extends { course?: string }>(lines: T[]): T[] {
  return [...lines].sort((a, b) => courseRank(a.course) - courseRank(b.course));
}

/* ----------------------------------------------------------------- KOT */
export const KOT_FLOW: KotLineState[] = ['pending', 'cooking', 'ready', 'served'];

export function nextKotState(s: KotLineState): KotLineState | null {
  if (s === 'void') return null;
  const i = KOT_FLOW.indexOf(s);
  return i >= 0 && i < KOT_FLOW.length - 1 ? KOT_FLOW[i + 1] : null;
}

export function kotLineState(hold: Pick<HeldBill, 'lineStates'>, lineId: string): KotLineState {
  return hold.lineStates?.[lineId] ?? 'pending';
}

/** Din ka agla KOT number — maujooda KOTs me sabse bade se ek aage. */
export function nextKotNo(holds: Pick<HeldBill, 'kotNo' | 'ts'>[], now = Date.now()): string {
  const day = new Date(now).toDateString();
  let max = 0;
  for (const h of holds) {
    if (new Date(h.ts).toDateString() !== day || !h.kotNo) continue;
    const n = parseInt(String(h.kotNo).replace(/\D/g, ''), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `KOT-${max + 1}`;
}

/** Ek KOT kitni der se khula hai aur kya wo deri par hai (sabse zyada
 * prep time wale item ke hisaab se + 5 min ki saans). */
export function kotAge(hold: Pick<HeldBill, 'ts'>, now = Date.now()): number {
  return Math.max(0, Math.floor((now - hold.ts) / 60000));
}

export function kotIsLate(hold: Pick<HeldBill, 'ts' | 'lines'>, products: Map<string, Pick<Product, 'prepMins'>>, now = Date.now()): boolean {
  const prep = Math.max(0, ...hold.lines.map((l) => products.get(l.productId)?.prepMins ?? 0));
  const limit = (prep || 15) + 5;
  return kotAge(hold, now) > limit;
}

/* --------------------------------------------------------------- tables */
export type TableTone = 'ok' | 'brand' | 'violet' | 'warn';

export function tableTone(status: Table['status']): TableTone {
  return status === 'free' ? 'ok' : status === 'occupied' ? 'brand' : status === 'billed' ? 'violet' : 'warn';
}

export function sessionMinutes(table: Pick<Table, 'since'>, now = Date.now()): number | null {
  if (!table.since) return null;
  return Math.max(0, Math.floor((now - table.since) / 60000));
}

/** Do tables ko ek karna: dusri table pehli me mil jati hai (naam
 * mergedNames me), dusri khaali ho jati hai. Shudh data badlav —
 * DB likhna UI ka kaam hai. */
export function mergeTablePair(main: Table, other: Table): { main: Table; other: Table } {
  const names = [...(main.mergedNames ?? []), other.name, ...(other.mergedNames ?? [])];
  return {
    main: { ...main, mergedNames: names, seats: main.seats + other.seats, status: main.status === 'free' ? other.status : main.status, since: main.since ?? other.since, holdId: main.holdId ?? other.holdId },
    other: { ...other, status: 'free', holdId: undefined, since: undefined, waiterName: undefined, mergedNames: undefined, reservationId: undefined },
  };
}

/** Merge ulta karna: mili hui tables phir se alag khaali tables. */
export function splitMergedNames(main: Table): string[] {
  return main.mergedNames ?? [];
}

/** Order (hold) ko dusri table par transfer — hold aur dono tables
 * ke naye roop wapas. */
export function transferHold(hold: HeldBill, from: Table, to: Table): { hold: HeldBill; from: Table; to: Table } {
  return {
    hold: { ...hold, tableId: to.id, tableName: to.name },
    from: { ...from, status: 'free', holdId: undefined, since: undefined, waiterName: undefined },
    to: { ...to, status: 'occupied', holdId: hold.id, since: to.since ?? from.since ?? hold.ts, waiterName: to.waiterName ?? hold.waiterName },
  };
}

/* ------------------------------------------------------------ bill split */
/** Bill ko barabar hisson me baanto — paisa ghata/badhaye bina
 * (aakhri hisse par round ka bacha hua). */
export function splitBillEqual(total: number, parts: number): number[] {
  const n = Math.max(1, Math.floor(parts) || 1);
  const each = Math.floor((total / n) * 100) / 100;
  const out = Array.from({ length: n }, () => each);
  out[n - 1] = +(total - each * (n - 1)).toFixed(2);
  return out;
}

/** Item ke hisaab se split: chuni hui lines ka kul (dusra hissa =
 * kul − ye). */
export function splitByItems(lines: CartLine[], pickedIds: Set<string>): { picked: number; rest: number; total: number } {
  const total = lines.reduce((t, l) => t + lineTotal(l), 0);
  const picked = lines.filter((l) => pickedIds.has(l.id)).reduce((t, l) => t + lineTotal(l), 0);
  return { picked: +picked.toFixed(2), rest: +(total - picked).toFixed(2), total: +total.toFixed(2) };
}

/* ------------------------------------------------------------ menu hours */
/** Category ke khulne ka samay — jaise Breakfast 07:00–11:30.
 * Settings me owner rakhta hai; khaali suchi = sab hamesha khula. */
export interface CategoryHours { category: string; from: string; to: string }

export function categoryOpenAt(hours: CategoryHours[], category: string, at = new Date()): boolean {
  const h = hours.find((x) => x.category === category);
  if (!h) return true;
  const cur = at.getHours() * 60 + at.getMinutes();
  const [fh, fm] = h.from.split(':').map(Number);
  const [th, tm] = h.to.split(':').map(Number);
  const from = (fh || 0) * 60 + (fm || 0);
  const to = (th || 0) * 60 + (tm || 0);
  return from <= to ? cur >= from && cur < to : cur >= from || cur < to;
}

/** Guest menu par dikhne wale items: band (soldOut) bhi dikhte hain
 * par "Aaj khatam" ke saath — isliye ye sirf inactive hatata hai. */
export function guestMenuItems<T extends Pick<Product, 'active'>>(products: T[]): T[] {
  return products.filter((p) => p.active !== false);
}

/* ---------------------------------------------------------------- recipe */
/** Ek sale ki lines se recipe ke hisaab se samagri ki khapat.
 * Recipe yield = us batch se banti dishes ki sankhya (Recipes page
 * ka wahi matlab jo foodcost.ts rakhta hai). */
export function recipeMovesForLines(
  lines: Pick<CartLine, 'productId' | 'qty'>[],
  recipes: Recipe[],
): { productId: string; qty: number }[] {
  const byDish = new Map(recipes.map((r) => [r.productId, r]));
  const out = new Map<string, number>();
  for (const l of lines) {
    const r = byDish.get(l.productId);
    if (!r) continue;
    const per = l.qty / Math.max(1, r.yield || 1);
    for (const it of r.items) {
      out.set(it.productId, +((out.get(it.productId) ?? 0) + it.qty * per).toFixed(3));
    }
  }
  return [...out.entries()].map(([productId, qty]) => ({ productId, qty }));
}

/* --------------------------------------------------------------- reports */
export interface TableTurnoverRow { table: string; bills: number; revenue: number; avgBill: number }
export function tableTurnover(sales: Sale[]): TableTurnoverRow[] {
  const m = new Map<string, { bills: number; revenue: number }>();
  for (const s of sales) {
    if (s.status === 'void') continue;
    const t = (s.meta?.tableName as string) || (s.meta?.tableNo as string) || (s.meta?.tableId ? 'Table' : '');
    if (!t) continue;
    const r = m.get(t) ?? { bills: 0, revenue: 0 };
    r.bills += 1; r.revenue = +(r.revenue + s.total).toFixed(2);
    m.set(t, r);
  }
  return [...m.entries()].map(([table, r]) => ({ table, ...r, avgBill: r.bills ? +(r.revenue / r.bills).toFixed(2) : 0 }))
    .sort((a, b) => b.revenue - a.revenue);
}

export interface DishMixRow { name: string; qty: number; revenue: number; sharePct: number }
export function dishMix(sales: Sale[]): DishMixRow[] {
  const m = new Map<string, { qty: number; revenue: number }>();
  let total = 0;
  for (const s of sales) {
    if (s.status === 'void') continue;
    for (const l of s.lines) {
      const r = m.get(l.name) ?? { qty: 0, revenue: 0 };
      r.qty += l.qty; r.revenue = +(r.revenue + lineTotal(l)).toFixed(2);
      total += lineTotal(l);
      m.set(l.name, r);
    }
  }
  return [...m.entries()].map(([name, r]) => ({ name, ...r, sharePct: total ? +((r.revenue / total) * 100).toFixed(1) : 0 }))
    .sort((a, b) => b.revenue - a.revenue);
}

export interface WaiterRow { waiter: string; bills: number; revenue: number }
export function waiterPerformance(sales: Sale[]): WaiterRow[] {
  const m = new Map<string, { bills: number; revenue: number }>();
  for (const s of sales) {
    if (s.status === 'void') continue;
    const w = (s.meta?.waiterName as string) || '';
    if (!w) continue;
    const r = m.get(w) ?? { bills: 0, revenue: 0 };
    r.bills += 1; r.revenue = +(r.revenue + s.total).toFixed(2);
    m.set(w, r);
  }
  return [...m.entries()].map(([waiter, r]) => ({ waiter, ...r })).sort((a, b) => b.revenue - a.revenue);
}

/** KOT/order ka ausat banne ka samay (minute) — readyAt wale orders. */
export function avgKotPrepMinutes(orders: Order[]): number {
  const arr = orders.filter((o) => o.readyAt && o.readyAt > o.ts).map((o) => (o.readyAt! - o.ts) / 60000);
  return arr.length ? +(arr.reduce((t, v) => t + v, 0) / arr.length).toFixed(1) : 0;
}

export interface VoidReasonRow { reason: string; count: number; amount: number }
/** Void/cancel ke kaaran — sale voids (voidReason) + cancelled orders. */
export function voidReasonReport(sales: Sale[], orders: Order[]): VoidReasonRow[] {
  const m = new Map<string, { count: number; amount: number }>();
  const add = (reason: string, amount: number) => {
    const r = m.get(reason) ?? { count: 0, amount: 0 };
    r.count += 1; r.amount = +(r.amount + amount).toFixed(2);
    m.set(reason, r);
  };
  for (const s of sales) if (s.status === 'void') add(s.voidReason || 'No reason given', s.total);
  for (const o of orders) if (o.status === 'cancelled') add(o.note ? `Order cancel: ${o.note}` : 'Order cancelled', o.total);
  return [...m.entries()].map(([reason, r]) => ({ reason, ...r })).sort((a, b) => b.count - a.count);
}

/** Order type ka chinh-naam — KOT/bill par chhapne ke liye ek hi jagah. */
export const ORDER_TYPE_LABEL: Record<string, string> = {
  'dine-in': 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery',
  counter: 'Dine-in', online: 'Online', pickup: 'Pickup', qr: 'QR order',
};

/* ================= ORDER PROGRESS — EK hi status source =================
 * Har screen (kitchen, counter, floor, guest) yahi stages dikhati hai:
 * 0 Order mila -> 1 KOT bana -> 2 Ban raha hai -> 3 Taiyaar -> 4 Serve ho gaya -> 5 Bill ban gaya.
 * Poora pattern (Dec 2026): guest order pehle sirf counter par ata hai
 * (stage 0 Received) — counter 'Chef ko bhejo' dabaye tab KOT (stage 1)
 * banta hai aur order kitchen me dikhta hai; chef ke checkpoint
 * (Banana shuru / Taiyaar) stage 2–3 hain; counter ka 'Serve ho gaya'
 * stage 4; POS me bill bante hi (saleId judte hi) stage 5. */
export const ORDER_STAGE_KEYS = ['Received', 'KOT', 'Cooking', 'Ready', 'Served', 'Billed'] as const;
export type OrderStage = 0 | 1 | 2 | 3 | 4 | 5;

/** kotSent = order kitchen ko bheja ja chuka hai (KOT bana hai).
 * Billing se bane orders paida hi KOT ke saath hote hain (default
 * true); guest (QR) order par counter ke bhejne se pehle false —
 * wahi stage 0 (sirf Received) hai. */
export function stageFromLiveStatus(status: string, billed = false, kotSent = true): OrderStage {
  if (billed) return 5;
  switch (status) {
    case 'new': return kotSent ? 1 : 0;
    case 'preparing': return 2;
    case 'ready': case 'packed': return 3;
    case 'delivered': return 4;
    default: return 0;
  }
}

/** Ek LiveOrder ki asal stage — saari screens SIRF yahi istemal
 * karengi (koi screen apna stage hisaab nahi banayegi). Bill jud
 * gaya (saleId) to 5; serve ho gaya (servedAt) to 4; guest order
 * par KOT tabhi jab counter ne bheja ho (kotAt) — billing wale
 * orders hamesha KOT-samet gine jate hain. */
export function liveOrderStage(o: Pick<LiveOrder, 'status' | 'saleId' | 'kotAt' | 'servedAt' | 'channel'>): OrderStage {
  if (o.saleId) return 5;
  if (o.servedAt) return 4;
  const kotSent = o.kotAt != null || o.channel !== 'qr';
  return stageFromLiveStatus(o.status, false, kotSent);
}

export function stageFromKot(hold: { lineStates?: Record<string, KotLineState> }, billed = false): OrderStage {
  if (billed) return 5;
  const states = Object.values(hold.lineStates ?? {}).filter((s) => s !== 'void');
  if (!states.length) return 1;
  if (states.every((s) => s === 'served')) return 4;
  if (states.every((s) => s === 'ready' || s === 'served')) return 3;
  if (states.some((s) => s === 'cooking' || s === 'ready' || s === 'served')) return 2;
  return 1;
}

/* ================= GUEST PAYMENT =================
 * Guest ko sirf wahi payment dikhta hai jo owner ne asal me joda hai:
 * UPI (settings ka default UPI account) + jude hue payment integrations ke naam,
 * aur hamesha "Counter par cash". Kuch na juda ho to sirf counter-cash. */
export interface GuestPayOptions { upiVpa?: string; upiPayee?: string; providers: string[]; counterCash: true }
export type GuestPayChoice = 'upi' | 'online' | 'counter';
export function guestPayChoices(pay: GuestPayOptions | undefined): { id: GuestPayChoice; label: string }[] {
  const out: { id: GuestPayChoice; label: string }[] = [];
  if (pay?.upiVpa) out.push({ id: 'upi', label: 'UPI' });
  if (pay?.providers?.length) out.push({ id: 'online', label: pay.providers.join(' / ') });
  out.push({ id: 'counter', label: 'Counter par cash' });
  return out;
}
export function upiPayLink(pay: GuestPayOptions | undefined, amount: number, note: string): string | null {
  if (!pay?.upiVpa) return null;
  const q = new URLSearchParams({ pa: pay.upiVpa, pn: pay.upiPayee || 'Store', cu: 'INR', tn: note.slice(0, 60) });
  if (amount > 0) q.set('am', amount.toFixed(2));
  return `upi://pay?${q.toString()}`;
}

/* ================= KOT SLIP (print) ================= */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** KOT ki chhapai — course ke kram me, void lines kata hua chinh ke saath. */
export function kotHTML(h: HeldBill, shop: string): string {
  const lines = sortByCourse(h.lines.filter((l) => (h.lineStates?.[l.id] ?? 'pending') !== 'void'));
  const rows = lines.map((l) => `
    <tr><td style="padding:3px 0;font-weight:700">${esc(l.name)}${l.variant ? ` (${esc(l.variant)})` : ''}${l.course ? ` · ${esc(l.course)}` : ''}
      ${(l.addons ?? []).map((a) => `<div style="font-weight:400;font-size:11px">+ ${esc(a.name)}</div>`).join('')}
      ${l.note ? `<div style="font-weight:400;font-size:11px">Note: ${esc(l.note)}</div>` : ''}</td>
      <td style="text-align:right;font-weight:800;font-size:15px">×${l.qty}</td></tr>`).join('');
  return `<div style="font-family:monospace;width:280px;color:#000">
    <h2 style="text-align:center;margin:0">${esc(shop)}</h2>
    <p style="text-align:center;margin:2px 0;font-weight:800">KOT ${h.kotNo ?? ''} · ${ORDER_TYPE_LABEL[h.orderType ?? ''] ?? 'Dine-in'}${h.tableName ? ` · Table ${esc(h.tableName)}` : ''}</p>
    <p style="text-align:center;margin:0;font-size:11px">${new Date(h.ts).toLocaleString('en-IN')}${h.waiterName ? ` · Waiter: ${esc(h.waiterName)}` : ''}</p>
    <hr/><table style="width:100%;border-collapse:collapse">${rows}</table><hr/>
    ${h.deliveryAddress ? `<p style="font-size:11px">Delivery: ${esc(h.deliveryAddress)}${h.riderName ? ` · Rider: ${esc(h.riderName)}` : ''}</p>` : ''}
  </div>`;
}

/** Category-wise bikri mix — dishMix ka category roop. */
export function categoryMix(sales: Sale[], products: Product[]): DishMixRow[] {
  const catOf = new Map(products.map((p) => [p.id, p.category || 'Other']));
  const m = new Map<string, { qty: number; revenue: number }>();
  let total = 0;
  for (const s of sales) {
    if (s.status === 'void') continue;
    for (const l of s.lines) {
      const c = catOf.get(l.productId) ?? 'Other';
      const r = m.get(c) ?? { qty: 0, revenue: 0 };
      r.qty += l.qty; r.revenue += lineTotal(l); total += lineTotal(l);
      m.set(c, r);
    }
  }
  return [...m.entries()].map(([name, r]) => ({
    name, qty: r.qty, revenue: +r.revenue.toFixed(2),
    sharePct: total ? +((r.revenue / total) * 100).toFixed(1) : 0,
  })).sort((a, b) => b.revenue - a.revenue);
}
