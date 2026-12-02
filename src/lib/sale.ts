import { db, uid, addStockLog, logActivity } from '@/db/db';
import type { CartLine, LedgerEntry, Order, PayMode, Product, Sale, SplitPart } from '@/db/types';
import { computeTotals } from './calc';
import { isServiceItem } from './itemKind';
import { buildCommissionEntries, workerServiceOn, type CommissionCtx } from './workers';
import { accountsForSale, redemptionsForSale, consumablesForLine } from './packages';
import { recipeMovesForLines } from './rms';
import type { PackageAccount } from '@/db/types';

/** A sale line moves stock only for stock-tracked PRODUCTS. Services
 * (haircut, repair, labour) never decrement — even if a service row was
 * created with trackStock accidentally on. */
export function lineMovesStock(p: Pick<Product, 'kind' | 'unit' | 'trackStock'> & { type?: string }): boolean {
  return !!p && p.trackStock !== false && !isServiceItem(p);
}
import { useCart } from '@/store/cart';
import { useBillMeta } from '@/store/billMeta';
import { useSettings } from '@/store/settings';
import { useSession } from '@/store/session';

/** creditPortionOf ab lib/khata.ts me hai (khata ka ek hi ghar);
 * yahan se re-export taaki purane imports na tootein. */
export { creditPortionOf } from './khata';
import { creditPortionOf, advanceOf } from './khata';

/** Khata entry for credit given at checkout — keeps Ledger "All entries"
 * reconciled with the customer's outstanding due. */
export function ledgerEntryForCredit(sale: Sale, creditAmount: number, balanceAfter: number): LedgerEntry {
  return {
    id: uid('lg_'), ts: sale.ts, party: 'customer', partyId: sale.customerId!, partyName: sale.customerName ?? 'Customer',
    direction: 'out', amount: creditAmount, mode: 'credit', ref: sale.invoiceNo,
    note: 'Udhaar diya — credit sale', balanceAfter,
  };
}

/** Order-board record for a settled sale. Counter sales without a table
 * are not orders; every other channel (and dine-in) lands on /#/orders. */
export function orderForSale(sale: Sale): Order | null {
  const ch = sale.channel ?? 'counter';
  // Bakery / sweets custom orders are placed at the counter for a future
  // pickup date (capture field `orderFor`) — they belong on the board.
  const customPickup = ch === 'counter' && !!sale.meta?.orderFor;
  if (ch === 'counter' && !sale.meta?.tableNo && !sale.meta?.tableId && !customPickup) return null;
  const channel: Order['channel'] = customPickup ? 'pickup' : ch === 'counter' ? 'dine-in' : ch;
  const status: Order['status'] = customPickup ? 'new'
    : channel === 'delivery' || channel === 'online' ? 'new'
    : channel === 'takeaway' ? 'ready' : 'delivered';
  return {
    id: uid('o_'), orderNo: 'ORD-' + sale.invoiceNo.replace(/\D/g, '').slice(-6), ts: sale.ts,
    channel, status, lines: sale.lines, total: sale.total,
    customerId: sale.customerId, customerName: sale.customerName,
    tableId: sale.meta?.tableId, saleId: sale.id, note: sale.note,
    meta: sale.meta,
    deliveredAt: status === 'delivered' ? sale.ts : undefined,
  };
}

export async function finalizeSale(opts: {
  payMode: PayMode; tendered?: number; splits?: SplitPart[];
  /** Customer Balance (Hissa-1): depositChange = cash change wapas
   * dene ke bajaye graahak ke khate me jama karo; useBalance = graahak
   * ki purani jama (advance) is bill me itni adjust karo. Dono ka
   * hisaab customer.credit se hi chalta hai — alag balance NAHI. */
  balance?: { depositChange?: boolean; useBalance?: number };
}): Promise<Sale> {
  const cart = useCart.getState();
  const s = useSettings.getState();
  const session = useSession.getState();
  const lines: CartLine[] = cart.lines;
  if (!lines.length) throw new Error('Cart is empty');

  const t = computeTotals(lines, {
    billDiscount: cart.billDiscount, billDiscountType: cart.billDiscountType,
    coupon: cart.coupon, taxInclusive: s.taxInclusive, roundOff: s.roundOff, roundMode: s.roundMode,
    pointsRedeemed: cart.pointsRedeemed, pointValue: s.pointValue,
    serviceChargePct: cart.serviceChargePct, deliveryCharge: cart.deliveryCharge,
    packagingCharge: cart.packagingCharge, tip: cart.tip,
    exchangeValue: cart.exchange?.value ?? 0,
  });

  const invoiceNo = s.invoicePrefix + String(s.invoiceNext).padStart(s.invoicePadding ?? 5, '0') + (s.invoiceSuffix ?? '');
  const pointsEarned = s.loyaltyEnabled && cart.customerId ? Math.floor((t.total / 100) * s.pointsPer100) : 0;

  const sale: Sale = {
    id: uid('sa_'), invoiceNo, ts: Date.now(), lines: JSON.parse(JSON.stringify(lines)),
    subTotal: t.subTotal, itemDiscount: t.itemDiscount, billDiscount: t.billDiscount,
    couponCode: cart.coupon?.code, couponValue: t.couponValue, taxable: t.taxable,
    gstAmount: t.gstAmount, roundOff: t.roundOff, total: t.total, profit: t.profit,
    serviceCharge: t.serviceCharge, deliveryCharge: t.deliveryCharge, packagingCharge: t.packagingCharge, tip: t.tip,
    payMode: opts.payMode, splits: opts.splits, tendered: opts.tendered,
    change: opts.tendered ? +(opts.tendered - t.total).toFixed(2) : undefined,
    customerId: cart.customerId, customerName: cart.customerName,
    staffId: session.staff?.id, staffName: session.staff?.name,
    note: cart.note || undefined, status: 'completed',
    pointsEarned, pointsRedeemed: cart.pointsRedeemed || 0,
    exchange: cart.exchange && cart.exchange.value > 0
      ? { description: cart.exchange.description, value: t.exchange } : undefined,
    shiftId: session.shiftId, channel: cart.channel,
    branchId: s.currentBranchId || undefined,
    meta: (() => {
      const m = {
        ...useBillMeta.getState().values,
        ...(cart.tableId ? { tableId: cart.tableId } : {}),
        ...(cart.tableName ? { tableName: cart.tableName } : {}),
        ...(cart.waiterName ? { waiterName: cart.waiterName } : {}),
      };
      return Object.keys(m).length ? m : undefined;
    })(),
  };

  const creditPortion = creditPortionOf(opts.payMode, t.total, opts.splits);
  const order = orderForSale(sale);

  // OWNER RULE — stock ek physical limit hai: stock-tracked item
  // available stock se zyada bill hi nahi banega. Cart add/setQty
  // pehle hi rokte hain; ye held / persisted / dobara-load hue cart
  // ke liye aakhri jaanch hai. Services aur untracked items par
  // ye jaanch lagu nahi hoti (lineMovesStock hi faisla karta hai).
  {
    const prodRows = await db.products.bulkGet([...new Set(lines.map((l) => l.productId))]);
    const byId = new Map(prodRows.filter(Boolean).map((p) => [p!.id, p!]));
    const want = new Map<string, number>();
    for (const l of lines) {
      const p = byId.get(l.productId);
      if (!p || !lineMovesStock(p)) continue;
      want.set(p.id, +((want.get(p.id) ?? 0) + l.qty).toFixed(3));
    }
    for (const [pid, qty] of want) {
      const p = byId.get(pid)!;
      if (qty > p.stock) {
        throw new Error(`${p.name} — Out of Stock (available: ${p.stock}, bill me: ${qty})`);
      }
    }
  }

  // Worker-service commission: resolve worker / rule / per-service override
  // data up front (config-sized reads), entries are written with the sale.
  let commissionEntries: ReturnType<typeof buildCommissionEntries> = [];
  if (workerServiceOn(s, s.systemId) && lines.some((l) => l.workerId)) {
    const [staffRows, ruleRows, prodRows] = await Promise.all([
      db.staff.toArray(), db.payroll.toArray(),
      db.products.bulkGet(lines.map((l) => l.productId)),
    ]);
    const ctx: CommissionCtx = {
      staffById: new Map(staffRows.map((w) => [w.id, w])),
      rulePctByStaff: new Map(ruleRows.filter((r) => r.commissionPct != null).map((r) => [r.staffId, r.commissionPct as number])),
      productById: new Map(prodRows.filter(Boolean).map((p) => [p!.id, p!])),
      productCommission: !!s.workerProductCommission,
    };
    commissionEntries = buildCommissionEntries(sale, ctx);
  }

  // Phase E — service packages + consumables. Resolve everything up
  // front: package accounts this sale creates, package accounts it draws
  // down (redemption lines), and the stock each service line consumes.
  let pkgCreates: PackageAccount[] = [];
  const pkgRedeems = redemptionsForSale(sale);
  const consumableMoves: { productId: string; qty: number }[] = [];
  // RMS — recipe lagi dish biki to uski samagri ka stock khud ghatega.
  let recipeMoves: { productId: string; qty: number }[] = [];
  {
    const recs = await db.recipes.toArray().catch(() => []);
    if (recs.length) recipeMoves = recipeMovesForLines(lines, recs);
  }
  if (cart.customerId || lines.some((l) => isServiceItem(l))) {
    const prodRows = await db.products.bulkGet(lines.map((l) => l.productId));
    const prodById = new Map(prodRows.filter(Boolean).map((p) => [p!.id, p!]));
    pkgCreates = accountsForSale(sale, prodById as Map<string, Product>);
    for (const l of lines) {
      for (const mv of consumablesForLine(prodById.get(l.productId), l.qty)) {
        const prev = consumableMoves.find((m) => m.productId === mv.productId);
        if (prev) prev.qty = +(prev.qty + mv.qty).toFixed(3); else consumableMoves.push({ ...mv });
      }
    }
  }

  await db.transaction('rw', [db.sales, db.products, db.customers, db.stockLogs, db.activity, db.coupons, db.ledger, db.orders, db.workerLedger, db.packageAccounts], async () => {
    // Customer Balance (Hissa-1) ka plan — customer.credit hi ekmatra
    // balance hai (credit>0 = baki, credit<0 = jama). Order: pehle
    // purani jama adjust (used), phir is bill ka udhaar (creditPortion),
    // aakhir me change ki jama (deposit). Har kadam ki apni ledger
    // entry, balanceAfter chalte hisaab ke saath.
    let khataPlan: { newCredit: number; entries: LedgerEntry[] } | null = null;
    if (cart.customerId) {
      const c0 = await db.customers.get(cart.customerId);
      if (c0) {
        const adv = advanceOf(c0.credit);
        const used = Math.max(0, Math.min(+(opts.balance?.useBalance ?? 0).toFixed(2), adv, t.total));
        const payable = +(t.total - used).toFixed(2);
        const rawChange = opts.tendered != null ? +(opts.tendered - payable).toFixed(2) : undefined;
        const deposit = opts.balance?.depositChange && rawChange !== undefined && rawChange > 0 ? rawChange : 0;
        if (used > 0) sale.balanceUsed = used;
        if (deposit > 0) sale.balanceDeposit = deposit;
        if (rawChange !== undefined && (used > 0 || deposit > 0)) sale.change = +(rawChange - deposit).toFixed(2);
        let running = c0.credit;
        const entries: LedgerEntry[] = [];
        if (used > 0) {
          running = +(running + used).toFixed(2);
          entries.push({
            id: uid('lg_'), ts: sale.ts, party: 'customer', partyId: c0.id, partyName: sale.customerName ?? c0.name,
            direction: 'out', amount: used, mode: 'wallet', ref: sale.invoiceNo,
            note: 'Khata balance se bill adjust', balanceAfter: running,
          });
        }
        if (creditPortion > 0) {
          running = +(running + creditPortion).toFixed(2);
          entries.push(ledgerEntryForCredit(sale, creditPortion, running));
        }
        if (deposit > 0) {
          running = +(running - deposit).toFixed(2);
          entries.push({
            id: uid('lg_'), ts: sale.ts, party: 'customer', partyId: c0.id, partyName: sale.customerName ?? c0.name,
            direction: 'in', amount: deposit, mode: opts.payMode === 'split' ? 'cash' : opts.payMode, ref: sale.invoiceNo,
            note: 'Change khate me jama — agle bill me adjust hoga', balanceAfter: running,
          });
        }
        if (entries.length) sale.khataAfter = running;
        khataPlan = { newCredit: running, entries };
      }
    }

    // Graahak ka phone sale par snapshot — WhatsApp share seedha
    // usi ke number par khulega (baad me number badal bhi jaye to
    // is bill ka share purane sahi number par hi jayega).
    if (cart.customerId && !sale.customerPhone) {
      const custForPhone = await db.customers.get(cart.customerId).catch(() => undefined);
      if (custForPhone?.phone) sale.customerPhone = custForPhone.phone;
    }

    await db.sales.add(sale);
    if (order) await db.orders.add(order);
    if (commissionEntries.length) {
      await db.workerLedger.bulkAdd(commissionEntries.map((e) => ({ ...e, id: uid('wl_') })));
    }
    if (pkgCreates.length) await db.packageAccounts.bulkAdd(pkgCreates);
    for (const r of pkgRedeems) {
      const acc = await db.packageAccounts.get(r.accountId);
      if (acc) await db.packageAccounts.update(acc.id, { usedVisits: Math.min(acc.totalVisits, acc.usedVisits + r.visits) });
    }
    for (const l of lines) {
      const p = await db.products.get(l.productId);
      if (!p || !lineMovesStock(p)) continue;
      const after = +(p.stock - l.qty).toFixed(3);
      await db.products.update(p.id, { stock: after, updatedAt: Date.now() });
      await addStockLog(p.id, p.name, 'sale', -l.qty, p.stock, after, invoiceNo);
    }
    // Service consumables (facial → serum, hair spa → oil…): the service
    // itself moves no stock, but what it uses up does.
    for (const mv of consumableMoves) {
      const p = await db.products.get(mv.productId);
      if (!p || !p.trackStock) continue;
      const after = +(p.stock - mv.qty).toFixed(3);
      await db.products.update(p.id, { stock: after, updatedAt: Date.now() });
      await addStockLog(p.id, p.name, 'adjust', -mv.qty, p.stock, after, invoiceNo);
    }
    // RMS — recipe ki samagri: dish trackStock ho ya na ho, uski
    // samagri asal stock hai — bikri par utni hi ghat ti hai.
    for (const mv of recipeMoves) {
      const p = await db.products.get(mv.productId);
      if (!p || !p.trackStock) continue;
      const after = +(p.stock - mv.qty).toFixed(3);
      await db.products.update(p.id, { stock: after, updatedAt: Date.now() });
      await addStockLog(p.id, p.name, 'adjust', -mv.qty, p.stock, after, invoiceNo);
    }
    if (cart.customerId) {
      const c = await db.customers.get(cart.customerId);
      if (c) {
        // Khata: khataPlan (tx ki shuruaat me bana) hi final hisaab hai —
        // usi me creditPortion bhi shamil hai. Plan na ho (customer beech
        // me hata ho) to purana seedha rasta.
        const newCredit = khataPlan ? khataPlan.newCredit : +(c.credit + creditPortion).toFixed(2);
        await db.customers.update(c.id, {
          totalSpend: +(c.totalSpend + t.total).toFixed(2),
          visits: c.visits + 1, lastVisit: Date.now(),
          points: Math.max(0, c.points + pointsEarned - (cart.pointsRedeemed || 0)),
          credit: newCredit,
        });
        // Khata sync: har khata-asar ki ledger entry (udhaar / jama /
        // balance-adjust) — Ledger "All entries" hamesha milegi.
        if (khataPlan) {
          for (const e of khataPlan.entries) await db.ledger.add(e);
        } else if (creditPortion > 0) {
          await db.ledger.add(ledgerEntryForCredit(sale, creditPortion, newCredit));
        }
      }
    }
    if (cart.coupon) {
      const cp = await db.coupons.get(cart.coupon.id);
      if (cp) await db.coupons.update(cp.id, { used: cp.used + 1 });
    }
  });

  await logActivity('sale', `${invoiceNo} · ₹${t.total} via ${opts.payMode}`, session.staff?.name);
  // Phase F — database juda ho to order live screens (kitchen/TV/counter)
  // par bhi jayega. Dynamic import: local-only mode me zero cost, aur
  // live layer ki koi galti billing ko kabhi nahi rok sakti.
  if (order) {
    import('@/lib/live/engine')
      .then((m) => m.publishOrderForSale(order))
      .catch(() => { /* ignore */ });
  }
  // Phase G — integrations ke auto kaam (sab gated + fire-and-forget:
  // badi sale ka owner alert, webhook sale event, toggle on ho to bill
  // ka auto-WhatsApp). Koi bhi galti billing ko nahi rok sakti.
  (async () => {
    try {
      const [{ unlockedNow, toggleOn }, acts, settings] = await Promise.all([
        import('@/lib/integrations'), import('@/lib/integrationsActions'), import('@/store/settings'),
      ]);
      const st = settings.useSettings.getState();
      if (sale.total >= (st.bigSaleAlertRs || 5000)) {
        const { sendOwnerAlert } = await import('@/lib/integrationsActions');
        await sendOwnerAlert('bigSale', ` Badi sale! ${sale.invoiceNo} — ₹${Math.round(sale.total).toLocaleString('en-IN')} (${sale.customerName || 'Walk-in'})`);
      }
      if (toggleOn('webhook', 'evSale')) await acts.webhookSend('sale', { invoiceNo: sale.invoiceNo, total: sale.total, payMode: sale.payMode, customer: sale.customerName || '' });
      if (unlockedNow('whatsapp') && toggleOn('whatsapp', 'autoBill') && sale.customerId) {
        const cust = await db.customers.get(sale.customerId);
        if (cust?.phone) {
          const { saleText } = await import('@/lib/receipt');
          await acts.waSendText(cust.phone, saleText(sale, st as any), [cust.name, sale.invoiceNo, `₹${Math.round(sale.total)}`]);
        }
      }
    } catch { /* integrations kabhi billing nahi rokti */ }
  })();
  s.set({ invoiceNext: s.invoiceNext + 1 });
  const keepCust = s.keepCustomerAfterSale ? { id: cart.customerId, name: cart.customerName } : null;
  cart.clear();
  useBillMeta.getState().clear();
  if (keepCust?.id) cart.setCustomer(keepCust.id, keepCust.name);
  return sale;
}

export async function refundSale(saleId: string, amount?: number, restock = true) {
  const sale = await db.sales.get(saleId);
  if (!sale) throw new Error('Sale not found');
  const amt = amount ?? sale.total;
  // RMS — recipe wapas-ginati transaction se pehle (recipes tx me nahi).
  const recipeBack = recipeMovesForLines(sale.lines, await db.recipes.toArray().catch(() => []));
  await db.transaction('rw', [db.sales, db.products, db.customers, db.stockLogs, db.activity], async () => {
    await db.sales.update(saleId, {
      status: amt >= sale.total ? 'refunded' : 'partial-refund',
      refundedAmount: +( (sale.refundedAmount || 0) + amt ).toFixed(2),
    });
    if (restock && amt >= sale.total) {
      for (const l of sale.lines) {
        const p = await db.products.get(l.productId);
        if (!p || !lineMovesStock(p)) continue;
        const after = +(p.stock + l.qty).toFixed(3);
        await db.products.update(p.id, { stock: after });
        await addStockLog(p.id, p.name, 'return', l.qty, p.stock, after, sale.invoiceNo);
      }
      // RMS — recipe ki samagri bhi wapas (bill bana hi nahi tha).
      for (const mv of recipeBack) {
        const p = await db.products.get(mv.productId);
        if (!p || !p.trackStock) continue;
        const after = +(p.stock + mv.qty).toFixed(3);
        await db.products.update(p.id, { stock: after, updatedAt: Date.now() });
        await addStockLog(p.id, p.name, 'adjust', mv.qty, p.stock, after, sale.invoiceNo);
      }
    }
    if (sale.customerId) {
      const c = await db.customers.get(sale.customerId);
      if (c) await db.customers.update(c.id, { totalSpend: Math.max(0, +(c.totalSpend - amt).toFixed(2)) });
    }
  });
  await logActivity('refund', `Refund ${sale.invoiceNo} · ₹${amt}`);
}

/**
 * Sale VOID (delete) — record mita nahi, `status: 'void'` mark hota hai
 * aur finalizeSale ka har hisaab ulta ho jata hai:
 * 1. Tracked items ka stock wapas (+ service consumables bhi wapas).
 * 2. Khata: credit portion ka ulta asar — customer.credit ghata aur
 * ek reversal ledger entry (direction 'in', ref = invoiceNo).
 * 3. Customer ke totalSpend / visits / loyalty points ulta
 * (earned points wapas kate, redeemed points wapas mile).
 * 4. Worker commission entries (is sale ki) hat jati hain, package
 * accounts (is sale se bane) hat-te hain, package redemption ke
 * usedVisits wapas ghate hain, coupon ka used count −1.
 * Reports / Dashboard / GST pehle se hi `status === 'void'` ko gin-te
 * nahi hain (analytics.ts, Dashboard, gst.ts…) — void sale wahan se
 * khud gayab ho jati hai.
 *
 * Sirf 'completed' sale void ho sakti hai: pehle se void par dobara
 * void nahi, aur refunded / partial-refund sale void nahi hogi
 * (us par refund ka hisaab pehle hi ulta ho chuka hai — dobara ulta
 * karna galat ginati dega).
 */
export async function voidSale(saleId: string, reason?: string): Promise<Sale> {
  const sale = await db.sales.get(saleId);
  if (!sale) throw new Error('Sale not found');
  if (sale.status === 'void') throw new Error('Ye sale pehle se void hai');
  if (sale.status !== 'completed') throw new Error('Refunded sale void nahi ho sakti — uska hisaab refund se pehle hi ulta ho chuka hai');

  const creditPortion = creditPortionOf(sale.payMode, sale.total, sale.splits);
  const pkgRedeems = redemptionsForSale(sale);
  // RMS — recipe wapas-ginati transaction se pehle (recipes tx me nahi).
  const recipeBack = recipeMovesForLines(sale.lines, await db.recipes.toArray().catch(() => []));

  await db.transaction('rw', [db.sales, db.products, db.customers, db.stockLogs, db.ledger, db.workerLedger, db.packageAccounts, db.coupons], async () => {
    await db.sales.update(saleId, {
      status: 'void', voidedAt: Date.now(),
      voidReason: reason?.trim() ? reason.trim() : undefined,
    });

    // 1) Stock wapas — sold lines (refundSale wala hi pattern).
    for (const l of sale.lines) {
      const p = await db.products.get(l.productId);
      if (!p) continue;
      if (lineMovesStock(p)) {
        const after = +(p.stock + l.qty).toFixed(3);
        await db.products.update(p.id, { stock: after, updatedAt: Date.now() });
        await addStockLog(p.id, p.name, 'return', l.qty, p.stock, after, sale.invoiceNo);
      }
      // Service ne jo consumables kharch kiye the, wo bhi wapas —
      // void ka matlab bill bana hi nahi tha.
      for (const mv of consumablesForLine(p, l.qty)) {
        const cp = await db.products.get(mv.productId);
        if (!cp || !cp.trackStock) continue;
        const after = +(cp.stock + mv.qty).toFixed(3);
        await db.products.update(cp.id, { stock: after, updatedAt: Date.now() });
        await addStockLog(cp.id, cp.name, 'adjust', mv.qty, cp.stock, after, sale.invoiceNo);
      }
    }
    // RMS — recipe ki samagri bhi wapas.
    for (const mv of recipeBack) {
      const p = await db.products.get(mv.productId);
      if (!p || !p.trackStock) continue;
      const after = +(p.stock + mv.qty).toFixed(3);
      await db.products.update(p.id, { stock: after, updatedAt: Date.now() });
      await addStockLog(p.id, p.name, 'adjust', mv.qty, p.stock, after, sale.invoiceNo);
    }

    // 2) Worker commission — is sale ki entries hi hatengi.
    await db.workerLedger.where('saleId').equals(saleId).delete();

    // 3) Packages — is sale se bane accounts delete; redemption ulta.
    const created = await db.packageAccounts.filter((a) => a.saleId === saleId).toArray();
    for (const acc of created) await db.packageAccounts.delete(acc.id);
    for (const r of pkgRedeems) {
      const acc = await db.packageAccounts.get(r.accountId);
      if (acc) await db.packageAccounts.update(acc.id, { usedVisits: Math.max(0, acc.usedVisits - r.visits) });
    }

    // 4) Coupon ka used count wapas.
    if (sale.couponCode) {
      const cp = await db.coupons.where('code').equals(sale.couponCode).first().catch(() => undefined);
      if (cp) await db.coupons.update(cp.id, { used: Math.max(0, cp.used - 1) });
    }

    // 5) Customer — khata + spend + visits + points, sab ulta.
    // Khata ke teeno asar ulte hote hain: udhaar (creditPortion) ghata,
    // change ki jama (balanceDeposit) wapas judti, purani jama ka
    // adjust (balanceUsed) wapas ghata. Jama (negative credit) ab ek
    // asal haalat hai, isliye credit par Math.max(0) clamp NAHI hai —
    // warna kisi ki jama bina wajah gayab ho jayegi.
    if (sale.customerId) {
      const c = await db.customers.get(sale.customerId);
      if (c) {
        const deposit = sale.balanceDeposit || 0;
        const usedBal = sale.balanceUsed || 0;
        let running = c.credit;
        const reversals: LedgerEntry[] = [];
        if (creditPortion > 0) {
          running = +(running - creditPortion).toFixed(2);
          reversals.push({
            id: uid('lg_'), ts: Date.now(), party: 'customer', partyId: c.id, partyName: sale.customerName ?? c.name,
            direction: 'in', amount: creditPortion, mode: 'credit', ref: sale.invoiceNo,
            note: 'Sale void — udhaar ka ulta asar', balanceAfter: running,
          });
        }
        if (deposit > 0) {
          running = +(running + deposit).toFixed(2);
          reversals.push({
            id: uid('lg_'), ts: Date.now(), party: 'customer', partyId: c.id, partyName: sale.customerName ?? c.name,
            direction: 'out', amount: deposit, mode: 'cash', ref: sale.invoiceNo,
            note: 'Sale void — khate me jama ka ulta asar', balanceAfter: running,
          });
        }
        if (usedBal > 0) {
          running = +(running - usedBal).toFixed(2);
          reversals.push({
            id: uid('lg_'), ts: Date.now(), party: 'customer', partyId: c.id, partyName: sale.customerName ?? c.name,
            direction: 'in', amount: usedBal, mode: 'wallet', ref: sale.invoiceNo,
            note: 'Sale void — balance adjust ka ulta asar', balanceAfter: running,
          });
        }
        await db.customers.update(c.id, {
          totalSpend: Math.max(0, +(c.totalSpend - sale.total).toFixed(2)),
          visits: Math.max(0, c.visits - 1),
          credit: running,
          points: Math.max(0, c.points - (sale.pointsEarned || 0) + (sale.pointsRedeemed || 0)),
        });
        for (const e of reversals) await db.ledger.add(e);
      }
    }
  });

  await logActivity('void', `Sale ${sale.invoiceNo} void ki gayi · ₹${sale.total}${reason?.trim() ? ' · ' + reason.trim() : ''}`);
  return { ...sale, status: 'void' as const, voidedAt: Date.now(), voidReason: reason?.trim() || undefined };
}
