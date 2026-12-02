import { useMemo, useState } from 'react';
import { Modal, Field, Input, Textarea } from '@/components/ui';
import { useCustomers } from '@/hooks/useData';
import { db, uid } from '@/db/db';
import { useShop } from '@/store/settings';
import { useT } from '@/lib/i18n';
import { toast } from '@/store/ui';
import { exactCustomerDupCount, dupNeedsConfirm } from '@/lib/duplicates';
import type { Customer } from '@/db/types';

/**
 * Customer jodna/badla — Customers page aur Customer Panel dono
 * yahi istemal karte hain. Save ka niyam (double-tap guard +
 * exact-duplicate par confirmation) yahin ek jagah hai.
 */
export default function CustomerEditor({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const tt = useT();
  const customers = useCustomers() || [];
  const { terms } = useShop();
  const [f, setF] = useState<Customer | null>(customer);
  const [busy, setBusy] = useState(false);
  useMemo(() => setF(customer), [customer]);
  if (!f) return null;
  const up = (k: keyof Customer, v: any) => setF({ ...f, [k]: v } as Customer);

  const save = async () => {
    if (busy) return;
    if (!f.name.trim()) return toast(tt('Name required'), 'err');
    if (!f.id) {
      const dups = exactCustomerDupCount(customers as Customer[], f.name, f.phone);
      if (dupNeedsConfirm(dups) && !window.confirm(
        `Bilkul isi naam${f.phone ? ' aur phone' : ''} ka ${terms.customer.toLowerCase()} pehle se ${dups} baar bana hua hai.\nPhir bhi ek aur banana hai?`,
      )) {
        toast('Naya record nahi bana — pehle wala hi istemal karein', 'info');
        return;
      }
    }
    setBusy(true);
    try {
      if (f.id) await db.customers.put(f); else await db.customers.add({ ...f, id: uid('c_'), createdAt: Date.now() });
      toast(`✓ ${terms.customer} saved — ${f.name}`);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!customer} onClose={onClose} title={f.id ? tt('Edit') : tt('New customer')}
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>{tt('Cancel')}</button><button className="btn-primary flex-1" disabled={busy} onClick={save}>{busy ? tt('Saving…') : tt('Save')}</button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tt('Name')}><Input value={f.name} onChange={(e) => up('name', e.target.value)} autoFocus /></Field>
        <Field label={tt('Phone')}><Input value={f.phone} onChange={(e) => up('phone', e.target.value)} inputMode="tel" /></Field>
        <Field label={tt('Email')}><Input value={f.email ?? ''} onChange={(e) => up('email', e.target.value)} /></Field>
        <Field label={tt('Birthday')}><Input type="date" value={f.birthday ?? ''} onChange={(e) => up('birthday', e.target.value)} /></Field>
        <Field label={tt('Anniversary')}><Input type="date" value={f.anniversary ?? ''} onChange={(e) => up('anniversary', e.target.value)} /></Field>
        <Field label="GSTIN"><Input value={f.gstin ?? ''} onChange={(e) => up('gstin', e.target.value)} /></Field>
        <Field label={tt('Credit limit')}><Input inputMode="decimal" value={f.creditLimit ?? 0} onChange={(e) => up('creditLimit', +e.target.value || 0)} /></Field>
        <Field label={tt('Points')}><Input inputMode="numeric" value={f.points} onChange={(e) => up('points', +e.target.value || 0)} /></Field>
        <Field label={tt('Outstanding credit')}><Input inputMode="decimal" value={f.credit} onChange={(e) => up('credit', +e.target.value || 0)} /></Field>
        <Field label={tt('Tags')}><Input value={(f.tags ?? []).join(', ')} onChange={(e) => up('tags', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} placeholder="VIP, regular, …" /></Field>
        <Field label={tt('Address')} className="sm:col-span-2"><Input value={f.address ?? ''} onChange={(e) => up('address', e.target.value)} /></Field>
        <Field label={tt('Notes')} className="sm:col-span-2"><Textarea value={f.notes ?? ''} onChange={(e) => up('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
