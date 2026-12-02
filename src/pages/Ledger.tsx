import { useState } from 'react';
import { BookUser, Plus, Download, Printer, MessageCircle, ArrowDownLeft, ArrowUpRight, Wallet, Trash2 } from 'lucide-react';
import { useCustomers, useVendors, useLedger } from '@/hooks/useData';
import { db, uid, logActivity } from '@/db/db';
import { money, num, dt, dOnly, cx } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { Card, Stat, Modal, Field, Input, Select, Textarea, Empty, SearchBar, Badge, Tabs, SectionTitle } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { toast, toastUndo } from '@/store/ui';
import { ledgerDeleteReversal, ledgerRestoreReversal } from '@/lib/ledger';
import { printHTML, waLink } from '@/lib/receipt';
import type { LedgerEntry } from '@/db/types';

/** Khata / ledger — customer dues, vendor payables, and every payment in or out. */
export default function Ledger() {
  const customers = useCustomers() || [];
  const vendors = useVendors() || [];
  const entries = useLedger() || [];
  const s = useSettings();
  const tt = useT();

  const [tab, setTab] = useState<'customer' | 'vendor' | 'entries'>('customer');
  const [q, setQ] = useState('');
  const [pay, setPay] = useState<{ party: 'customer' | 'vendor'; id: string; name: string; balance: number } | null>(null);
  const [statement, setStatement] = useState<{ party: 'customer' | 'vendor'; id: string; name: string } | null>(null);

  const receivable = customers.reduce((t: number, c: any) => t + Math.max(0, c.credit), 0);
  const advance = customers.reduce((t: number, c: any) => t + Math.max(0, -c.credit), 0);
  const payable = vendors.reduce((t: number, v: any) => t + Math.max(0, v.payable), 0);
  const collectedToday = entries.filter((e: LedgerEntry) => e.direction === 'in' && new Date(e.ts).toDateString() === new Date().toDateString())
    .reduce((t: number, e: LedgerEntry) => t + e.amount, 0);

  const term = q.trim().toLowerCase();
  const custRows = customers.filter((c: any) => c.credit !== 0).filter((c: any) => !term || c.name.toLowerCase().includes(term) || (c.phone || '').includes(term))
    .sort((a: any, b: any) => b.credit - a.credit);
  const vendRows = vendors.filter((v: any) => v.payable !== 0).filter((v: any) => !term || v.name.toLowerCase().includes(term))
    .sort((a: any, b: any) => b.payable - a.payable);

  const remind = (c: any) => {
    const text = `Namaste ${c.name}, ${s.shopName} par aapka balance ${money(c.credit, s.currency)} pending hai. Kripya settle kar dijiye. Dhanyavaad!`;
    window.open(waLink(c.phone || '', text), '_blank');
  };

  // Khata entry delete — pehle ye raasta tha hi nahi (owner bug:
  // "kuch delete nahi ho raha"). Delete par party ka balance ulta
  // asar se wapas badhta hai; Undo par entry + katauti dono restore.
  const applyBalance = async (rev: ReturnType<typeof ledgerDeleteReversal>, partyId: string) => {
    if (rev.table === 'customers') await db.customers.update(partyId, { credit: rev.next });
    else await db.vendors.update(partyId, { payable: rev.next });
  };
  const deleteEntry = async (e: LedgerEntry) => {
    if (!window.confirm(`${e.partyName} ki ${money(e.amount, s.currency)} wali khata entry delete karein? Balance bhi wapas purana ho jayega.`)) return;
    const partyRow: any = e.party === 'customer'
      ? await db.customers.get(e.partyId)
      : await db.vendors.get(e.partyId);
    const cur = partyRow ? (e.party === 'customer' ? partyRow.credit : partyRow.payable) ?? 0 : 0;
    await db.ledger.delete(e.id);
    if (partyRow) await applyBalance(ledgerDeleteReversal(e, cur), e.partyId);
    await logActivity('ledger', `Deleted entry ${money(e.amount, s.currency)} · ${e.partyName}`);
    toastUndo(`Khata entry deleted — ${e.partyName} ${money(e.amount, s.currency)}`, async () => {
      await db.ledger.put(e);
      const row: any = e.party === 'customer'
        ? await db.customers.get(e.partyId)
        : await db.vendors.get(e.partyId);
      if (row) {
        const c2 = (e.party === 'customer' ? row.credit : row.payable) ?? 0;
        await applyBalance(ledgerRestoreReversal(e, c2), e.partyId);
      }
      toast('Entry wapas aa gayi');
    });
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Receivable (udhaar)')} value={money(receivable, s.currency)} tone="bad" icon={<ArrowDownLeft size={16} />} sub={tf('{count} customers', { count: custRows.filter((c: any) => c.credit > 0).length })} />
        <Stat label={tt('Payable to vendors')} value={money(payable, s.currency)} tone="warn" icon={<ArrowUpRight size={16} />} />
        <Stat label={tt('Customer advances')} value={money(advance, s.currency)} tone="ok" />
        <Stat label={tt('Collected today')} value={money(collectedToday, s.currency)} tone="brand" icon={<Wallet size={16} />} />
      </div>

      <Card>
        <SectionTitle title="Khata / ledger" sub="Har udhaar, har payment — ek jagah, printable statement ke saath"
          right={<button className="btn-primary" onClick={() => setPay({ party: 'customer', id: '', name: '', balance: 0 })}><Plus size={15} /> {tt('Record payment')}</button>} />
        <Tabs active={tab} onChange={(t) => setTab(t as any)} tabs={[
          { id: 'customer', label: tt('Customer dues'), count: custRows.length },
          { id: 'vendor', label: tt('Vendor payables'), count: vendRows.length },
          { id: 'entries', label: tt('All entries'), count: entries.length },
        ]} />
        <div className="mt-2"><SearchBar value={q} onChange={setQ} placeholder={tt('Name or phone…')} /></div>
      </Card>

      {tab === 'customer' && (custRows.length === 0 ? <Empty title={tt('No outstanding balances')} sub="Sab hisaab clear hai 🎉" icon={<BookUser size={22} />} /> : (
        <Card pad={false}>
          {custRows.map((c: any) => (
            <div key={c.id} className="flex items-center gap-2 border-b border-line px-3 py-2.5 last:border-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{c.name}</p>
                <p className="truncate text-[11px] text-ink3">{c.phone}{c.lastVisit ? ' · ' + tf('last visit {date}', { date: dOnly(c.lastVisit) }) : ''}{c.creditLimit ? ' · ' + tf('limit {amount}', { amount: money(c.creditLimit, s.currency) }) : ''}</p>
                {!!c.creditLimit && (
                  <div className="mt-1.5 h-1.5 w-44 max-w-full overflow-hidden rounded-full bg-surface2">
                    <div className={cx('h-full rounded-full', c.credit > c.creditLimit ? 'bg-bad' : c.credit / c.creditLimit > 0.75 ? 'bg-warn' : 'bg-ok')}
                      style={{ width: `${Math.min(100, Math.max(0, (c.credit / c.creditLimit) * 100))}%` }} />
                  </div>
                )}
              </div>
              {c.creditLimit && c.credit > c.creditLimit && <Badge tone="bad">{tt('over limit')}</Badge>}
              <span className={cx('font-mono text-sm font-bold', c.credit > 0 ? 'text-bad' : 'text-ok')}>{money(Math.abs(c.credit), s.currency)}</span>
              <button className="rounded-lg p-1.5 text-ink3 hover:text-ok" title={tt('WhatsApp reminder')} onClick={() => remind(c)}><MessageCircle size={15} /></button>
              <button className="rounded-lg p-1.5 text-ink3 hover:text-brand" title={tt('Statement')} onClick={() => setStatement({ party: 'customer', id: c.id, name: c.name })}><Printer size={15} /></button>
              <button className="btn-soft px-2 py-1 text-xs" onClick={() => setPay({ party: 'customer', id: c.id, name: c.name, balance: c.credit })}>{tt('Receive')}</button>
            </div>
          ))}
        </Card>
      ))}

      {tab === 'vendor' && (vendRows.length === 0 ? <Empty title={tt('No vendor payables')} icon={<BookUser size={22} />} /> : (
        <Card pad={false}>
          {vendRows.map((v: any) => (
            <div key={v.id} className="flex items-center gap-2 border-b border-line px-3 py-2.5 last:border-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{v.name}</p>
                <p className="truncate text-[11px] text-ink3">{v.phone || '—'}{v.gstin ? ' · ' + v.gstin : ''}</p>
              </div>
              <span className="font-mono text-sm font-bold text-warn">{money(v.payable, s.currency)}</span>
              <button className="rounded-lg p-1.5 text-ink3 hover:text-brand" onClick={() => setStatement({ party: 'vendor', id: v.id, name: v.name })}><Printer size={15} /></button>
              <button className="btn-soft px-2 py-1 text-xs" onClick={() => setPay({ party: 'vendor', id: v.id, name: v.name, balance: v.payable })}>{tt('Pay')}</button>
            </div>
          ))}
        </Card>
      ))}

      {tab === 'entries' && (entries.length === 0 ? <Empty title={tt('No ledger entries yet')} sub={tt('Record a payment to start the khata.')} /> : (
        <Card pad={false}>
          <div className="flex items-center justify-between p-3">
            <SectionTitle title={tt('Payment history')} sub={tf('{count} entries', { count: num(entries.length) })} />
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => downloadCSV('ledger.csv', entries.map((e: LedgerEntry) => ({
              date: dt(e.ts), party: e.partyName, type: e.party, direction: e.direction, amount: e.amount, mode: e.mode, ref: e.ref || '', note: e.note || '',
            })))}><Download size={13} /> CSV</button>
          </div>
          {entries.map((e: LedgerEntry) => (
            <div key={e.id} className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs last:border-0">
              <span className={cx('rounded-lg p-1.5', e.direction === 'in' ? 'bg-ok/10 text-ok' : 'bg-bad/10 text-bad')}>
                {e.direction === 'in' ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-ink">{e.partyName}</p>
                <p className="truncate text-[10px] text-ink3">{dt(e.ts)} · {e.mode}{e.note ? ' · ' + e.note : ''}</p>
              </div>
              <span className={cx('font-mono font-bold', e.direction === 'in' ? 'text-ok' : 'text-bad')}>
                {e.direction === 'in' ? '+' : '−'}{money(e.amount, s.currency)}
              </span>
              <button className="shrink-0 rounded-lg p-1.5 text-ink3 hover:text-bad" title="Entry delete karein"
                onClick={() => deleteEntry(e)}><Trash2 size={14} /></button>
            </div>
          ))}
        </Card>
      ))}

      {pay && <PaymentEntry init={pay} customers={customers} vendors={vendors} onClose={() => setPay(null)} />}
      {statement && <StatementModal party={statement} entries={entries} onClose={() => setStatement(null)} />}
    </div>
  );
}

function PaymentEntry({ init, customers, vendors, onClose }:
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

function StatementModal({ party, entries, onClose }: { party: { party: 'customer' | 'vendor'; id: string; name: string }; entries: LedgerEntry[]; onClose: () => void }) {
  const s = useSettings();
  const tt = useT();
  const rows = entries.filter((e) => e.partyId === party.id).sort((a, b) => a.ts - b.ts);
  const html = `<html><head><meta charset="utf-8"><title>Statement ${party.name}</title><style>
    body{font-family:system-ui,Arial;padding:22px;color:#111}table{width:100%;border-collapse:collapse;font-size:12px;margin-top:12px}
    td,th{border:1px solid #ddd;padding:6px}.r{text-align:right}.muted{color:#666;font-size:11px}
    </style></head><body>
    <h2 style="margin:0">${s.shopName || 'Shop'} — Account statement</h2>
    <p class=muted>${party.name} · generated ${dt(Date.now())}</p>
    <table><thead><tr><th>Date</th><th>Particulars</th><th class=r>In</th><th class=r>Out</th><th class=r>Balance</th></tr></thead><tbody>
    ${rows.map((e) => `<tr><td>${dt(e.ts)}</td><td>${e.mode}${e.note ? ' · ' + e.note : ''}</td><td class=r>${e.direction === 'in' ? e.amount.toFixed(2) : ''}</td><td class=r>${e.direction === 'out' ? e.amount.toFixed(2) : ''}</td><td class=r>${(e.balanceAfter ?? 0).toFixed(2)}</td></tr>`).join('')}
    </tbody></table>
    <p class=muted>E&OE. This statement is generated from ${s.shopName || 'shop'} records.</p></body></html>`;

  return (
    <Modal open onClose={onClose} wide title={tf('Statement · {name}', { name: party.name })}
      footer={<button className="btn-primary w-full" onClick={() => printHTML(html)}><Printer size={15} /> {tt('Print statement')}</button>}>
      {rows.length === 0 ? <Empty title={tt('No entries for this party yet')} /> : (
        <div className="max-h-96 overflow-auto">
          {rows.map((e) => (
            <div key={e.id} className="flex items-center gap-2 border-b border-line py-2 text-xs last:border-0">
              <span className="w-32 shrink-0 text-ink3">{dt(e.ts)}</span>
              <span className="min-w-0 flex-1 truncate text-ink2">{e.mode}{e.note ? ' · ' + e.note : ''}</span>
              <span className={cx('font-mono', e.direction === 'in' ? 'text-ok' : 'text-bad')}>{e.direction === 'in' ? '+' : '−'}{money(e.amount, s.currency)}</span>
              <span className="w-24 text-right font-mono text-ink">{money(e.balanceAfter ?? 0, s.currency)}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
