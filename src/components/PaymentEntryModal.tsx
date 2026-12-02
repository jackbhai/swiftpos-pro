import { useState } from 'react';
import { Modal, Field, Input, Select, Textarea } from '@/components/ui';
import { db, uid, logActivity } from '@/db/db';
import { money, cx } from '@/lib/format';
import { useSettings } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { toast } from '@/store/ui';

/**
 * Khata payment entry — Ledger page aur Customer Panel dono yahi
 * istemal karte hain. Entry ke saath party ka balance bhi wahi
 * ghata badhta hai (customer.credit / vendor.payable), aur
 * balanceAfter entry par likha jata hai.
 */
export default function PaymentEntryModal({ init, customers, vendors, onClose }:
  { init: { party: 'customer' | 'vendor'; id: string; name: string; balance: number }; customers: any[]; vendors: any[]; onClose: () => void }) {
  const s = useSettings();
  const tt = useT();
  const [party, setParty] = useState(init.party);
  const [id, setId] = useState(init.id);
  const [amount, setAmount] = useState(init.balance > 0 ? String(Math.abs(init.balance)) : '');
  const [mode, setMode] = useState('cash');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const options = party === 'customer' ? customers : vendors;
  const selected = options.find((o: any) => o.id === id);
  const balance = selected ? (party === 'customer' ? selected.credit : selected.payable) : 0;
  const direction: 'in' | 'out' = party === 'customer' ? 'in' : 'out';

  const save = async () => {
    // Double-tap guard: pehle do tez click par entry do baar judti thi
    // aur balance do baar kat jata tha (owner bug class).
    if (busy) return;
    const amt = +amount;
    if (!id) return toast(tt('Select a party'), 'err');
    if (!amt || amt <= 0) return toast(tt('Enter an amount'), 'err');
    setBusy(true);
    try {
      const after = +(balance - amt).toFixed(2);
      await db.ledger.add({
        id: uid('lg_'), ts: Date.now(), party, partyId: id, partyName: selected.name,
        direction, amount: amt, mode: mode as any, note, balanceAfter: after,
      });
      if (party === 'customer') await db.customers.update(id, { credit: after });
      else await db.vendors.update(id, { payable: after });
      await logActivity('ledger', `${direction === 'in' ? 'Received' : 'Paid'} ${money(amt, s.currency)} ${direction === 'in' ? 'from' : 'to'} ${selected.name}`);
      toast(`✓ ${direction === 'in' ? 'Received' : 'Paid'} ${money(amt, s.currency)} — entry jud gayi`);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={direction === 'in' ? tt('Receive payment') : tt('Pay vendor')}
      footer={<button className="btn-primary w-full" disabled={busy} onClick={save}>{busy ? tt('Saving…') : tt('Save entry')}</button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tt('Party type')}>
          <Select value={party} onChange={(e) => { setParty(e.target.value as any); setId(''); }}>
            <option value="customer">{tt('Customer (receive)')}</option>
            <option value="vendor">{tt('Vendor (pay)')}</option>
          </Select>
        </Field>
        <Field label={party === 'customer' ? tt('Customer') : tt('Vendor')}>
          <Select value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">{tt('Select…')}</option>
            {options.map((o: any) => <option key={o.id} value={o.id}>{o.name}{o.phone ? ' · ' + o.phone : ''}</option>)}
          </Select>
        </Field>
      </div>
      {selected && (
        <p className={cx('mt-3 rounded-xl border p-3 text-xs', balance > 0 ? 'border-bad/30 bg-bad/10 text-bad' : 'border-ok/30 bg-ok/10 text-ok')}>
          {tf('Current balance: {amount}', { amount: money(Math.abs(balance), s.currency) })} {balance > 0 ? (party === 'customer' ? tt('to collect') : tt('to pay')) : tt('advance')}
        </p>
      )}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={tt('Amount')}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label={tt('Mode')}>
          <Select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="cash">{tt('Cash')}</option><option value="upi">UPI</option><option value="card">{tt('Card')}</option><option value="wallet">{tt('Wallet')}</option>
          </Select>
        </Field>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {[balance, balance / 2, 500, 1000, 5000].filter((v) => v > 0).map((v, i) => (
          <button key={i} className="btn-soft px-2 py-1 text-xs" onClick={() => setAmount(String(Math.round(v)))}>{money(Math.round(v), s.currency)}</button>
        ))}
      </div>
      <Field label={tt('Note')} className="mt-3"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tt('Cheque no, remark…')} /></Field>
      {selected && +amount > 0 && (
        <p className="mt-3 text-[11px] text-ink3">{tf('Balance after this entry: {amount}', { amount: money(Math.abs(balance - +amount), s.currency) })}</p>
      )}
    </Modal>
  );
}
