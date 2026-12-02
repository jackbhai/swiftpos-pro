import { useState } from 'react';
import { UserPlus, Search, Eye } from 'lucide-react';
import { Modal, Input, Field, Empty } from '@/components/ui';
import { useCustomers } from '@/hooks/useData';
import CustomerPanel from '@/components/CustomerPanel';
import type { Customer } from '@/db/types';
import { db, uid, logActivity } from '@/db/db';
import { useCart } from '@/store/cart';
import { money, initials } from '@/lib/format';
import { toast } from '@/store/ui';
import { exactCustomerDupCount, dupNeedsConfirm } from '@/lib/duplicates';
import { useT, tf } from '@/lib/i18n';

export default function CustomerPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const tt = useT();
  const customers = useCustomers() || [];
  const cart = useCart();
  const [q, setQ] = useState('');
  const [panelCustomer, setPanelCustomer] = useState<Customer | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '' });

  const list = customers.filter((c: any) =>
    !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q)).slice(0, 40);

  const create = async () => {
    if (busy) return; // double-tap = duplicate customer (owner bug)
    if (!form.name.trim() || form.phone.replace(/\D/g, '').length < 6) return toast(tt('Name & valid phone required'), 'err');
    // Exact-duplicate niyam: naam + phone same wale 2 se zyada par confirmation.
    const dups = exactCustomerDupCount(customers as any[], form.name, form.phone);
    if (dupNeedsConfirm(dups) && !window.confirm(
      `Bilkul isi naam aur phone ka customer pehle se ${dups} baar bana hua hai.\nPhir bhi ek aur banana hai?`,
    )) return toast('Naya customer nahi bana — pehle wala hi chunein', 'info');
    setBusy(true);
    try {
      const c = { id: uid('c_'), name: form.name.trim(), phone: form.phone.trim(), points: 0, credit: 0, totalSpend: 0, visits: 0, createdAt: Date.now() };
      await db.customers.add(c as any);
      await logActivity('customer', `Added ${c.name}`);
      cart.setCustomer(c.id, c.name); toast(tt('✓ Customer added and attached to bill')); onClose(); setCreating(false); setForm({ name: '', phone: '' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={tt('Attach customer')}>
      {creating ? (
        <div className="space-y-3">
          <Field label={tt('Name')}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
          <Field label={tt('Phone')}><Input inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <div className="flex gap-2"><button className="btn-ghost flex-1" onClick={() => setCreating(false)}>{tt('Back')}</button><button className="btn-primary flex-1" disabled={busy} onClick={create}>{busy ? tt('Saving…') : tt('Save')}</button></div>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3" />
              <Input autoFocus className="pl-9" placeholder={tt('Name or phone…')} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <button className="btn-primary" onClick={() => setCreating(true)}><UserPlus size={16} /></button>
          </div>
          {cart.customerId && (
            <button className="mt-2 w-full rounded-xl border border-bad/40 bg-bad/10 py-2 text-xs font-bold text-bad" onClick={() => { cart.setCustomer(undefined, undefined); onClose(); }}>
              {tf('Remove {name} from bill', { name: cart.customerName })}
            </button>
          )}
          <div className="mt-3 max-h-[46vh] space-y-1.5 overflow-y-auto">
            {list.length === 0 && <Empty title={tt('No customers found')} sub={tt('Create one with the + button')} />}
            {list.map((c: any) => (
              <div key={c.id} className="flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2 transition hover:border-brand/50">
                <button onClick={() => { cart.setCustomer(c.id, c.name); toast(tf('{name} attached', { name: c.name })); onClose(); }}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand/15 text-xs font-bold text-brand">{initials(c.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{c.name}</span>
                    <span className="block text-[11px] text-ink3">{tf('{phone} · {points} pts', { phone: c.phone, points: c.points })}{c.credit > 0 ? tf(' · due {amount}', { amount: money(c.credit) }) : ''}</span>
                  </span>
                </button>
                <button className="shrink-0 rounded-lg p-1.5 text-ink3 hover:text-brand" title={tt('Full customer panel')}
                  onClick={() => setPanelCustomer(c)}>
                  <Eye size={15} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      <CustomerPanel customer={panelCustomer} onClose={() => setPanelCustomer(null)} />
    </Modal>
  );
}
