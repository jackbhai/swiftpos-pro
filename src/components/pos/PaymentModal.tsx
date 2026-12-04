import { useEffect, useMemo, useState } from 'react';
import { Banknote, Smartphone, CreditCard, Wallet, HandCoins, Split, CheckCircle2, PiggyBank, UserPlus } from 'lucide-react';
import { Modal, Field, Input } from '@/components/ui';
import UpiPay from './UpiPay';
import { money, cx } from '@/lib/format';
import { selectPayMode, isPayModeActive } from '@/lib/payModes';
import { useSettings } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import type { PayMode, SplitPart, GiftCard } from '@/db/types';
import { db, uid } from '@/db/db';
import { advanceOf } from '@/lib/khata';
import { usedBalanceAmount, amountDue, effectiveTendered } from '@/lib/payDue';
import { toast } from '@/store/ui';
import { clickSound, buzz } from '@/lib/sound';

export interface BalanceOpts { depositChange?: boolean; useBalance?: number }
export interface GiftCardOpts { id: string; amount: number }

const MODES: { id: PayMode; label: string; icon: any }[] = [
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'upi', label: 'UPI / QR', icon: Smartphone },
  { id: 'card', label: 'Card / POS', icon: CreditCard },
  { id: 'wallet', label: 'Gift / Wallet', icon: Wallet },
  { id: 'credit', label: 'Credit (Udhaar)', icon: HandCoins },
  { id: 'split', label: 'Split Pay', icon: Split },
];

export default function PaymentModal({
  open,
  onClose,
  total,
  onConfirm,
  hasCustomer,
  customerCredit,
  customerName,
  onCustomerSet,
}: {
  open: boolean;
  onClose: () => void;
  total: number;
  hasCustomer: boolean;
  /** Chune hue graahak ka credit (credit<0 = jama/advance hai). */
  customerCredit?: number | null;
  customerName?: string;
  /** Quick-add / phone se mile graahak ko bill se jodne ke liye. */
  onCustomerSet?: (id: string, name: string) => void;
  onConfirm: (mode: PayMode, tendered?: number, splits?: SplitPart[], balance?: BalanceOpts, giftCard?: GiftCardOpts) => void;
}) {
  const tt = useT();
  const s = useSettings();
  const [mode, setMode] = useState<PayMode>('cash');
  const [tendered, setTendered] = useState('');
  const [splits, setSplits] = useState<SplitPart[]>([
    { mode: 'cash', amount: 0 },
    { mode: 'upi', amount: 0 },
  ]);

  const [cardCode, setCardCode] = useState('');
  const [card, setCard] = useState<GiftCard | null>(null);

  // Customer Balance (Hissa-1) ki haalat
  const [depositChange, setDepositChange] = useState(false);
  const [useBal, setUseBal] = useState(false);
  const [useBalAmt, setUseBalAmt] = useState('');
  const [received, setReceived] = useState(''); // UPI/Card par kitna mila (khaali = pura)
  const [localCust, setLocalCust] = useState<{ id: string; name: string; credit: number } | null>(null);
  const [qaName, setQaName] = useState('');
  const [qaPhone, setQaPhone] = useState('');

  useEffect(() => {
    if (open) {
      setMode('cash');
      setTendered('');
      setCardCode('');
      setCard(null);
      setDepositChange(false);
      setUseBal(false);
      setUseBalAmt('');
      setReceived('');
      setLocalCust(null);
      setQaName('');
      setQaPhone('');
      setSplits([
        { mode: 'cash', amount: Math.floor(total / 2) },
        { mode: 'upi', amount: +(total - Math.floor(total / 2)).toFixed(2) },
      ]);
    }
  }, [open, total]);

  const custCredit: number | null = localCust ? localCust.credit : (customerCredit ?? null);
  const hasCust = hasCustomer || !!localCust;
  const custName = localCust?.name ?? customerName;
  const advance = custCredit != null ? advanceOf(custCredit) : 0;
  const balAllowed = mode !== 'credit' && mode !== 'wallet';
  // "Abhi dena kitna hai" ka hisaab ek hi helper se (lib/payDue) —
  // headline, tendered default aur UPI QR teeno wahi istemal karte hain.
  const usedAmt = usedBalanceAmount({
    enabled: useBal && balAllowed,
    amount: parseFloat(useBalAmt || '0') || 0,
    advance,
    total,
  });
  const payable = amountDue(total, usedAmt);

  /** Walk-in par khata wala kaam ho to yahin naam+phone jod do —
   * pehle se maujood number mile to wahi graahak attach hoga. */
  const quickAdd = async () => {
    const name = qaName.trim();
    const phone = qaPhone.replace(/\D/g, '');
    if (!name) return toast(tt('Enter the customer name'), 'err');
    if (phone.length < 10) return toast(tt('Enter a valid phone number (10 digits)'), 'err');
    const existing = (await db.customers.toArray()).find((c) => c.phone.replace(/\D/g, '') === phone);
    if (existing) {
      setLocalCust({ id: existing.id, name: existing.name, credit: existing.credit });
      onCustomerSet?.(existing.id, existing.name);
      return toast(tf('{name} already exists — attached the same customer', { name: existing.name }));
    }
    const c = {
      id: uid('c_'), name, phone, points: 0, credit: 0, totalSpend: 0, visits: 0, createdAt: Date.now(),
    };
    await db.customers.add(c as any);
    setLocalCust({ id: c.id, name, credit: 0 });
    onCustomerSet?.(c.id, name);
    toast(tf('✓ {name} added — khata created', { name }));
  };

  const lookupCard = async () => {
    const code = cardCode.trim().toUpperCase();
    if (!code) return;
    clickSound();
    const found = await db.giftCards.where('code').equals(code).first();
    if (!found) {
      setCard(null);
      return toast(tt('Gift card not found'), 'err');
    }
    if (!found.active) {
      setCard(null);
      return toast(tt('This card is inactive'), 'err');
    }
    if (found.expiry && new Date(found.expiry).getTime() < Date.now()) {
      setCard(null);
      return toast(tt('Card has expired'), 'err');
    }
    setCard(found);
    toast(tf('Available balance: {amount}', { amount: money(found.balance, s.currency) }));
  };

  /* Gift card katauti YAHAN NAHI hoti (review sudhaar): pehle
   * katauti is modal me sale banne se pehle ho jati thi — bill
   * fail ho to paisa kata reh jata tha, aur kam balance par bhi
   * bill 'poora paid' ban jata tha. Ab modal sirf rakam tay karke
   * onConfirm ke saath bhejta hai; asal katauti finalizeSale ke
   * transaction ke andar sale ke saath hoti hai. Kam balance par
   * baaki rakam khata (split) me jati hai — dusre modes jaisa hi. */
  const cardUse = card ? Math.min(card.balance, payable) : 0;
  const cardShort = +(payable - cardUse).toFixed(2);

  const tenderNum = parseFloat(tendered || '0');
  const cashDue = effectiveTendered(tendered, payable); // khaali = bacha-hua due pura diya mana jayega
  const change = +(cashDue - payable).toFixed(2);
  const shortfall = +(payable - cashDue).toFixed(2); // cash par kam pada → khata
  const recvNum = received ? parseFloat(received || '0') : payable;
  const shortfall2 = +(payable - recvNum).toFixed(2); // UPI/Card par kam pada → khata
  const splitSum = splits.reduce((t, x) => t + (+x.amount || 0), 0);

  const quick = useMemo(() => {
    const base = [
      payable,
      Math.ceil(payable / 10) * 10,
      Math.ceil(payable / 50) * 50,
      Math.ceil(payable / 100) * 100,
      Math.ceil(payable / 500) * 500,
    ];
    return [...new Set([...base, ...s.quickCash].filter((v) => v >= payable))]
      .sort((a, b) => a - b)
      .slice(0, 6);
  }, [payable, s.quickCash]);

  const ready =
    mode === 'split'
      ? Math.abs(splitSum + usedAmt - total) < 0.5
      : mode === 'cash'
      ? payable === 0 || !tendered || tenderNum >= payable || hasCust
      : mode === 'upi' || mode === 'card'
      ? !received || recvNum >= payable || hasCust
      : mode === 'wallet'
      ? !!card && (cardShort <= 0 || hasCust)
      : true;

  /** Kam paise mile aur graahak nahi hai — khata ke liye yahin jodna hoga. */
  const quickAddBox = (
    <div className="rounded-2xl border border-warn/40 bg-warn/10 p-3 space-y-2">
      <p className="flex items-center gap-1.5 text-xs font-bold text-warn"><UserPlus size={14} /> {tt('A customer is needed for khata — add here (the flow will not stop)')}</p>
      <div className="flex gap-2">
        <Input value={qaName} onChange={(e) => setQaName(e.target.value)} placeholder={tt('Customer name')} />
        <Input value={qaPhone} onChange={(e) => setQaPhone(e.target.value)} placeholder={tt('Phone (10 digit)')} inputMode="numeric" />
      </div>
      <button className="btn-primary w-full py-2 text-xs" onClick={quickAdd}>{tt('Add customer and continue')}</button>
    </div>
  );

  const khataShortfallPanel = (amt: number) => (
    <div className="rounded-2xl border border-warn/40 bg-warn/10 p-3 text-center text-sm font-bold text-warn">
      {custName ? tf('Remaining {amount} will go to {name}’s khata', { amount: money(amt, s.currency), name: custName }) : tf('Remaining {amount} will go to khata', { amount: money(amt, s.currency) })}
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tt('Complete Payment & Settle')}
      footer={
        <button
          disabled={!ready}
          className="btn-primary w-full py-3.5 text-base flex items-center justify-center gap-2 shadow-glow active:scale-[0.98]"
          onClick={async () => {
            if (mode === 'wallet' && card) {
              // Katauti finalizeSale ke transaction me hogi — yahan
              // sirf rakam + card ki pehchan bhejni hai. Kam balance
              // par baaki khata (split) — bill jhootha 'poora paid'
              // kabhi nahi banta.
              if (cardShort > 0) {
                return onConfirm('split', undefined, [
                  ...(cardUse > 0 ? [{ mode: 'wallet' as const, amount: cardUse }] : []),
                  { mode: 'credit' as const, amount: cardShort },
                ], usedAmt > 0 ? { useBalance: usedAmt } : undefined, { id: card.id, amount: cardUse });
              }
              return onConfirm('wallet', undefined, undefined,
                usedAmt > 0 ? { useBalance: usedAmt } : undefined, { id: card.id, amount: cardUse });
            }
            // Cash par kam paise mile → mila hua cash + baaki khata (split ban jata hai)
            if (mode === 'cash' && tendered && shortfall > 0) {
              return onConfirm('split', undefined, [
                ...(cashDue > 0 ? [{ mode: 'cash' as const, amount: cashDue }] : []),
                { mode: 'credit' as const, amount: shortfall },
              ], usedAmt > 0 ? { useBalance: usedAmt } : undefined);
            }
            // UPI/Card par kam mila → mila hua + baaki khata
            if ((mode === 'upi' || mode === 'card') && received && shortfall2 > 0) {
              return onConfirm('split', undefined, [
                ...(recvNum > 0 ? [{ mode, amount: recvNum }] : []),
                { mode: 'credit' as const, amount: shortfall2 },
              ], usedAmt > 0 ? { useBalance: usedAmt } : undefined);
            }
            if (mode === 'cash') {
              return onConfirm('cash',
                tendered ? tenderNum : usedAmt > 0 ? payable : undefined,
                undefined,
                { useBalance: usedAmt || undefined, depositChange: depositChange && change > 0 ? true : undefined });
            }
            onConfirm(
              mode,
              undefined,
              mode === 'split' ? splits.filter((x) => +x.amount > 0) : undefined,
              usedAmt > 0 ? { useBalance: usedAmt } : undefined,
            );
          }}
        >
          <CheckCircle2 size={18} />
          <span>{tf('Confirm Payment ({amount})', { amount: money(total, s.currency) })}</span>
        </button>
      }
    >
      {/* Total Display */}
      <div className="rounded-2xl border border-brand/40 bg-gradient-to-b from-brand/15 to-surface2/80 p-4 text-center shadow-sm">
        <p className="text-[11px] uppercase tracking-widest text-ink3 font-extrabold">{tt('Amount Due')}</p>
        <p className="font-mono text-4xl font-extrabold text-brand tracking-tight mt-0.5">
          {money(payable, s.currency)}
        </p>
        {usedAmt > 0 && (
          <p className="mt-1 text-xs font-bold text-ok">
            {tf('After adjusting khata balance {used}, you only pay {payable}', { used: money(usedAmt, s.currency), payable: money(payable, s.currency) })}
          </p>
        )}
      </div>

      {/* Payment Modes */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        {MODES.filter((m) => s.enabledPayModes.includes(m.id)).map((m) => {
          const Icon = m.icon;
          const disabled = m.id === 'credit' && !hasCust;
          const active = isPayModeActive(mode, m.id);
          return (
            <button
              key={m.id}
              disabled={disabled}
              aria-pressed={active}
              onClick={() => {
                clickSound();
                buzz('light');
                // Single-value selection: choosing Split Pay always
                // deselects Cash (and vice versa) — exactly one active mode.
                setMode((cur) => selectPayMode(cur, m.id));
              }}
              className={cx(
                'flex flex-col items-center justify-center gap-1.5 rounded-2xl border py-3 text-xs font-bold transition-all active:scale-95 disabled:opacity-30',
                active
                  ? 'border-brand bg-brand/15 text-brand shadow-glow ring-1 ring-brand/40'
                  : 'border-line bg-surface2/60 text-ink2 hover:border-brand/40 hover:bg-surface2',
              )}
            >
              <Icon size={20} className={active ? 'drop-shadow-[0_0_6px_rgba(var(--brand),0.6)]' : ''} />
              <span>{tt(m.label)}</span>
            </button>
          );
        })}
      </div>

      {/* Customer Balance — purani jama adjust (Hissa-1c) */}
      {advance > 0 && (
        <div className="mt-4 space-y-2 rounded-2xl border border-ok/40 bg-ok/10 p-3">
          <p className="flex items-center gap-1.5 text-xs font-bold text-ok">
            <PiggyBank size={15} /> {custName ? tf('{amount} is deposited in this customer’s khata — {name}', { amount: money(advance, s.currency), name: custName }) : tf('{amount} is deposited in this customer’s khata', { amount: money(advance, s.currency) })}
          </p>
          {balAllowed ? (
            <>
              <button
                className={cx('chip w-full justify-center py-2 text-xs font-extrabold', useBal && 'chip-on')}
                onClick={() => {
                  clickSound();
                  if (!useBal) setUseBalAmt(String(Math.min(advance, total)));
                  setUseBal(!useBal);
                }}
              >
                {useBal ? tt('✓ Will be adjusted from balance') : tt('Adjust from balance')}
              </button>
              {useBal && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-ink2">{tt('How much to adjust?')}</span>
                  <Input inputMode="decimal" value={useBalAmt} onChange={(e) => setUseBalAmt(e.target.value)} />
                  <span className="whitespace-nowrap text-[11px] text-ink3">{tf('max {amount}', { amount: money(Math.min(advance, total), s.currency) })}</span>
                </div>
              )}
            </>
          ) : (
            <p className="text-[11px] text-ink2">{tt('Balance cannot be adjusted in this payment mode — choose Cash / UPI / Card / Split.')}</p>
          )}
        </div>
      )}

      {/* Mode: Cash */}
      {mode === 'cash' && (
        <div className="mt-4 space-y-3">
          <Field label={tt('Cash Tendered / Received')}>
            <Input
              inputMode="decimal"
              value={tendered}
              onChange={(e) => setTendered(e.target.value)}
              placeholder={String(payable)}
              autoFocus
            />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {quick.map((q) => (
              <button
                key={q}
                className={cx('chip font-mono', tendered === String(q) && 'chip-on')}
                onClick={() => {
                  clickSound();
                  setTendered(String(q));
                }}
              >
                {money(q, s.currency)}
              </button>
            ))}
          </div>
          {tendered && change >= 0 && (
            <div className="rounded-2xl border border-ok/40 bg-ok/10 p-3 text-center font-mono text-lg font-bold text-ok transition">
              {tf('Change: {amount}', { amount: money(change, s.currency) })}
            </div>
          )}
          {/* Change nahi hai? Khate me jama karo (Hissa-1a) */}
          {tendered && change > 0 && (
            hasCust ? (
              <button
                className={cx('chip w-full justify-center py-2 text-xs font-extrabold', depositChange && 'chip-on')}
                onClick={() => { clickSound(); setDepositChange(!depositChange); }}
              >
                <PiggyBank size={13} className="mr-1" />
                {depositChange
                  ? (custName ? tf('✓ {amount} will be deposited to {name}’s khata', { amount: money(change, s.currency), name: custName }) : tf('✓ {amount} will be deposited to khata', { amount: money(change, s.currency) }))
                  : tf('Deposit change to khata ({amount})', { amount: money(change, s.currency) })}
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-center text-[11px] font-bold text-ink2">{tf('Deposit change of {amount} to khata? Add a customer first:', { amount: money(change, s.currency) })}</p>
                {quickAddBox}
              </div>
            )
          )}
          {/* Paise kam pade? Baaki khate me (Hissa-1b) */}
          {tendered && shortfall > 0 && (hasCust ? khataShortfallPanel(shortfall) : quickAddBox)}
        </div>
      )}

      {/* Mode: Split */}
      {mode === 'split' && (
        <div className="mt-4 space-y-2.5">
          <p className="label">{tt('Split Payment Breakdown')}</p>
          {splits.map((sp, i) => (
            <div key={i} className="flex gap-2">
              <select
                className="input w-36 font-bold"
                value={sp.mode}
                onChange={(e) =>
                  setSplits(
                    splits.map((x, j) => (j === i ? { ...x, mode: e.target.value as any } : x)),
                  )
                }
              >
                {['cash', 'upi', 'card', 'wallet', 'credit'].map((m) => (
                  <option key={m} value={m}>
                    {tt(m.toUpperCase())}
                  </option>
                ))}
              </select>
              <Input
                inputMode="decimal"
                value={sp.amount || ''}
                placeholder="0"
                onChange={(e) =>
                  setSplits(
                    splits.map((x, j) => (j === i ? { ...x, amount: +e.target.value || 0 } : x)),
                  )
                }
              />
            </div>
          ))}
          <div className="flex items-center justify-between text-xs pt-1">
            <button
              className="text-brand font-bold hover:underline"
              onClick={() => setSplits([...splits, { mode: 'cash', amount: 0 }])}
            >
              + {tt('Add Another Split Part')}
            </button>
            <span
              className={cx(
                'font-mono font-bold',
                Math.abs(splitSum + usedAmt - total) < 0.5 ? 'text-ok' : 'text-warn',
              )}
            >
              {tf('Split: {sum} / {total}', { sum: money(splitSum + usedAmt, s.currency), total: money(total, s.currency) })}
              {usedAmt > 0 && <span className="block text-[10px] font-semibold text-ok">{tf('includes {amount} khata balance', { amount: money(usedAmt, s.currency) })}</span>}
            </span>
          </div>
        </div>
      )}

      {/* Mode: UPI */}
      {(mode === 'upi' || (mode === 'split' && splits.some((x) => x.mode === 'upi'))) &&
        s.showUpiQrOnPayment && (
          <div className="mt-4">
            <UpiPay
              amount={
                mode === 'upi'
                  ? payable
                  : splits.filter((x) => x.mode === 'upi').reduce((t, x) => t + (+x.amount || 0), 0)
              }
              note="Bill payment"
            />
          </div>
        )}

      {/* UPI/Card par kitna mila — kam mile to baaki khate me (Hissa-1b) */}
      {(mode === 'upi' || mode === 'card') && (
        <div className="mt-4 space-y-2">
          <Field label={tf('How much received? (leave blank = full {amount} received)', { amount: money(payable, s.currency) })}>
            <Input
              inputMode="decimal"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              placeholder={String(payable)}
            />
          </Field>
          {received && shortfall2 > 0 && (hasCust ? khataShortfallPanel(shortfall2) : quickAddBox)}
        </div>
      )}

      {/* Mode: Wallet / Gift Card */}
      {mode === 'wallet' && (
        <div className="mt-4 space-y-2.5">
          <Field label={tt('Gift Card / Customer Wallet Code')}>
            <div className="flex gap-2">
              <Input
                value={cardCode}
                onChange={(e) => setCardCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && lookupCard()}
                placeholder="e.g. GC-8K2M-4QT9"
              />
              <button className="btn-soft" onClick={lookupCard}>
                {tt('Lookup')}
              </button>
            </div>
          </Field>
          {card && (
            <div
              className={cx(
                'rounded-2xl border p-3 text-xs leading-relaxed',
                card.balance >= payable
                  ? 'border-ok/40 bg-ok/10 text-ok'
                  : 'border-warn/40 bg-warn/10 text-warn',
              )}
            >
              <b>{tf('{kind} Card', { kind: card.kind.toUpperCase() })}</b> · {tt('Available Balance')}:{' '}
              <b>{money(card.balance, s.currency)}</b>
              <br />
              {card.balance >= payable
                ? tf('Full bill covered by card. Remaining balance will be {amount}.', { amount: money(card.balance - cardUse, s.currency) })
                : tf('Card balance will cover {amount}. Remaining {remaining} will go to khata.', { amount: money(cardUse, s.currency), remaining: money(cardShort, s.currency) })}
            </div>
          )}
          {card && cardShort > 0 && !hasCust && quickAddBox}
        </div>
      )}

      {/* Mode: Credit */}
      {mode === 'credit' && (
        <div className="mt-4 rounded-2xl border border-warn/40 bg-warn/10 p-3 text-xs text-warn leading-relaxed">
          {tt('This amount will be booked directly to the customer’s ledger khata. Ensure customer name and phone number are selected.')}
        </div>
      )}
    </Modal>
  );
}
