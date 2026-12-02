import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookUser, Plus, Download, Printer, MessageCircle, ArrowDownLeft, ArrowUpRight, Wallet, Trash2, MapPin } from 'lucide-react';
import { useCustomers, useVendors, useLedger } from '@/hooks/useData';
import { db, uid, logActivity } from '@/db/db';
import { money, num, dt, dOnly, cx } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { Card, Stat, Modal, Field, Input, Select, Textarea, Empty, SearchBar, Badge, Tabs, SectionTitle } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { toast, toastUndo } from '@/store/ui';
import { ledgerDeleteReversal, ledgerRestoreReversal } from '@/lib/ledger';
import { recoverySheet, NO_AREA } from '@/lib/distributor';
import { printHTML, waLink } from '@/lib/receipt';
import PaymentEntryModal from '@/components/PaymentEntryModal';
import CustomerPanel from '@/components/CustomerPanel';
import type { Customer, LedgerEntry } from '@/db/types';

/** Khata / ledger — customer dues, vendor payables, and every payment in or out. */
export default function Ledger() {
  const customers = useCustomers() || [];
  const vendors = useVendors() || [];
  const entries = useLedger() || [];
  const s = useSettings();
  const tt = useT();

  const [tab, setTab] = useState<'customer' | 'vendor' | 'entries' | 'recovery'>('customer');
  const [q, setQ] = useState('');
  const [pay, setPay] = useState<{ party: 'customer' | 'vendor'; id: string; name: string; balance: number } | null>(null);
  const [statement, setStatement] = useState<{ party: 'customer' | 'vendor'; id: string; name: string } | null>(null);
  const [panelCustomer, setPanelCustomer] = useState<Customer | null>(null);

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

  // L5 — Recovery Sheet: wahi khata ankde, area ke hisaab se sajaye
  // hue (lib/distributor). Search term yahan bhi lagu hai.
  const sheet = recoverySheet(customers.filter((c: any) => !term || c.name.toLowerCase().includes(term) || (c.phone || '').includes(term)) as any);
  const printRecovery = () => {
    const body = sheet.areas.map((a) => `
      <tr><td colspan="3" style="background:#f3f4f6;font-weight:700">${a.area === NO_AREA ? 'No area' : a.area} — ${money(a.total, s.currency)}</td></tr>
      ${a.rows.map((r) => `<tr><td>${r.customer.name}</td><td>${r.customer.phone || ''}</td><td class="r">${r.due.toFixed(2)}</td></tr>`).join('')}`).join('');
    printHTML(`<html><head><meta charset="utf-8"><title>Recovery sheet</title><style>
      body{font-family:system-ui,Arial;padding:22px;color:#111}table{width:100%;border-collapse:collapse;font-size:12px;margin-top:12px}
      td,th{border:1px solid #ddd;padding:6px}.r{text-align:right}.muted{color:#666;font-size:11px}</style></head><body>
      <h2 style="margin:0">${s.shopName || 'Shop'} — Recovery sheet</h2>
      <p class="muted">${dt(Date.now())} · ${sheet.count} customers · Total due ${money(sheet.totalDue, s.currency)}</p>
      <table><thead><tr><th>Customer</th><th>Phone</th><th class="r">Due</th></tr></thead><tbody>${body}</tbody></table>
      </body></html>`);
  };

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
    if (!window.confirm(tf('Delete the {amount} khata entry of {name}? The balance will also go back to what it was.', { amount: money(e.amount, s.currency), name: e.partyName }))) return;
    const partyRow: any = e.party === 'customer'
      ? await db.customers.get(e.partyId)
      : await db.vendors.get(e.partyId);
    const cur = partyRow ? (e.party === 'customer' ? partyRow.credit : partyRow.payable) ?? 0 : 0;
    await db.ledger.delete(e.id);
    if (partyRow) await applyBalance(ledgerDeleteReversal(e, cur), e.partyId);
    await logActivity('ledger', `Deleted entry ${money(e.amount, s.currency)} · ${e.partyName}`);
    toastUndo(tf('Khata entry deleted — {name} {amount}', { name: e.partyName, amount: money(e.amount, s.currency) }), async () => {
      await db.ledger.put(e);
      const row: any = e.party === 'customer'
        ? await db.customers.get(e.partyId)
        : await db.vendors.get(e.partyId);
      if (row) {
        const c2 = (e.party === 'customer' ? row.credit : row.payable) ?? 0;
        await applyBalance(ledgerRestoreReversal(e, c2), e.partyId);
      }
      toast(tt('Entry restored'));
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
        <SectionTitle title={tt('Khata / ledger')} sub={tt('Every due, every payment — in one place, with a printable statement')}
          right={<button className="btn-primary" onClick={() => setPay({ party: 'customer', id: '', name: '', balance: 0 })}><Plus size={15} /> {tt('Record payment')}</button>} />
        <Tabs active={tab} onChange={(t) => setTab(t as any)} tabs={[
          { id: 'customer', label: tt('Customer dues'), count: custRows.length },
          { id: 'vendor', label: tt('Vendor payables'), count: vendRows.length },
          { id: 'entries', label: tt('All entries'), count: entries.length },
          { id: 'recovery', label: tt('Recovery Sheet'), count: sheet.count },
        ]} />
        <div className="mt-2"><SearchBar value={q} onChange={setQ} placeholder={tt('Name or phone…')} /></div>
      </Card>

      {tab === 'customer' && (custRows.length === 0 ? <Empty title={tt('No outstanding balances')} sub={tt('All accounts are clear')} icon={<BookUser size={22} />} /> : (
        <Card pad={false}>
          {custRows.map((c: any) => (
            <div key={c.id} className="flex items-center gap-2 border-b border-line px-3 py-2.5 last:border-0">
              <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setPanelCustomer(c)} title={tt('Full customer panel')}>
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
              <button className="shrink-0 rounded-lg p-1.5 text-ink3 hover:text-bad" title={tt('Delete entry')}
                onClick={() => deleteEntry(e)}><Trash2 size={14} /></button>
            </div>
          ))}
        </Card>
      ))}

      {tab === 'recovery' && (sheet.count === 0 ? <Empty title={tt('No outstanding balances')} sub={tt('All accounts are clear')} icon={<BookUser size={22} />} /> : (
        <div className="space-y-3">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">{tf('Total recovery {amount}', { amount: money(sheet.totalDue, s.currency) })}</p>
                <p className="text-[11px] text-ink3">{tf('{count} customers', { count: sheet.count })} · {tt('Grouped by area — from tags or address')}</p>
              </div>
              <button className="btn-soft" onClick={printRecovery}><Printer size={14} /> {tt('Print recovery sheet')}</button>
            </div>
            <p className="mt-2 text-[11px] text-ink3">
              {tt('Want to book the order first? Book it in Quotes — it becomes a bill in one tap later.')}{' '}
              <Link className="font-semibold text-brand" to="/quotes">{tt('Quotes')}</Link>
            </p>
          </Card>
          {sheet.areas.map((a) => (
            <Card key={a.area} pad={false}>
              <div className="flex items-center gap-2 border-b border-line bg-surface2/40 px-3 py-2">
                <MapPin size={14} className="shrink-0 text-brand" />
                <p className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{a.area === NO_AREA ? tt('No area') : a.area}</p>
                <span className="shrink-0 text-[11px] text-ink3">{tf('{count} customers', { count: a.rows.length })}</span>
                <span className="shrink-0 font-mono text-sm font-bold text-bad">{money(a.total, s.currency)}</span>
              </div>
              {a.rows.map((r) => (
                <div key={r.customer.id} className="flex items-center gap-2 border-b border-line px-3 py-2.5 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{r.customer.name}</p>
                    <p className="truncate text-[11px] text-ink3">{r.customer.phone || '—'}</p>
                  </div>
                  <span className="font-mono text-sm font-bold text-bad">{money(r.due, s.currency)}</span>
                  <button className="rounded-lg p-1.5 text-ink3 hover:text-ok" title={tt('WhatsApp reminder')} onClick={() => remind(r.customer)}><MessageCircle size={15} /></button>
                  <button className="btn-soft px-2 py-1 text-xs" onClick={() => setPay({ party: 'customer', id: r.customer.id, name: r.customer.name, balance: r.customer.credit })}>{tt('Receive')}</button>
                </div>
              ))}
            </Card>
          ))}
        </div>
      ))}

      {pay && <PaymentEntryModal init={pay} customers={customers} vendors={vendors} onClose={() => setPay(null)} />}
      {statement && <StatementModal party={statement} entries={entries} onClose={() => setStatement(null)} />}
      <CustomerPanel customer={panelCustomer} onClose={() => setPanelCustomer(null)} />
    </div>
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
