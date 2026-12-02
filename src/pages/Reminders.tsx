import { useMemo, useState } from 'react';
import { WhatsAppGlyph } from '@/components/icons';
import { MessageCircle, Send, Copy, Users, IndianRupee, Cake, Clock, Package } from 'lucide-react';
import { useCustomers, useSales } from '@/hooks/useData';
import { useCatalog } from '@/hooks/useCatalog';
import { money, num, dOnly, ago, cx } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { copyText } from '@/lib/clipboard';
import { Card, Stat, Field, Input, Select, Textarea, SectionTitle, Empty, Badge, Tabs } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { toast } from '@/store/ui';
import { waLink } from '@/lib/receipt';
import { useUnlocked } from '@/lib/integrations';
import { waSendText, smsSend } from '@/lib/integrationsActions';
import { refillReminders, refillMessage } from '@/lib/pharmacy';
import { serviceDueList, serviceDueMessage } from '@/lib/jobs';
import { useServiceJobs } from '@/hooks/useData';
import { useShop } from '@/store/settings';
import type { Customer, Sale } from '@/db/types';
import { useT, tf } from '@/lib/i18n';

type Seg = 'dues' | 'lapsed' | 'birthday' | 'top' | 'all';

const PRESETS: Record<Seg, string> = {
  dues: 'Namaste {name}, aapka {shop} par {due} ka balance pending hai. Kripya jaldi settle kar dijiye. Dhanyavaad!',
  lapsed: 'Hi {name}, we miss you at {shop}! It has been {last} since your last visit. Special discount waiting for you ',
  birthday: 'Happy Birthday {name}! {shop} wishes you a great year — show this message for a special birthday discount.',
  top: 'Hi {name}, thank you for being one of our best customers at {shop}. New stock has arrived — visit us soon!',
  all: 'Hello {name}, greetings from {shop}. {custom}',
};

/** Bulk WhatsApp reminders — dues collection, win-back, birthdays, restock alerts. */
export default function Reminders() {
  const tt = useT();
  const customers = useCustomers() || [];
  const sales = useSales() || [];
  const { products } = useCatalog();
  const jobs = useServiceJobs() || [];
  const s = useSettings();
  const { system } = useShop();

  // Phase E — auto-derived reminder streams (no separate store: they are
  // computed from sales / delivered jobs, so they can never go stale).
  const refills = useMemo(() => refillReminders(sales as any, products as any)
    .map((r) => ({ ...r, phone: customers.find((c: any) => c.id === r.customerId)?.phone ?? '' })), [sales, products, customers]);
  const serviceDues = useMemo(() => (system.id === 'garage' ? serviceDueList(jobs as any, s.serviceDueDays) : []), [jobs, system.id, s.serviceDueDays]);

  const [seg, setSeg] = useState<Seg>('dues');
  const [minDue, setMinDue] = useState('1');
  const [lapsedDays, setLapsedDays] = useState('30');
  const [msg, setMsg] = useState(PRESETS.dues);
  const [custom, setCustom] = useState('');
  const [sent, setSent] = useState<Set<string>>(new Set());

  const lastVisitOf = useMemo(() => {
    const m = new Map<string, number>();
    sales.forEach((x: Sale) => { if (x.customerId) m.set(x.customerId, Math.max(m.get(x.customerId) || 0, x.ts)); });
    return m;
  }, [sales]);

  const list = useMemo(() => {
    const now = Date.now();
    let arr: Customer[] = customers.filter((c: Customer) => !c.blocked && c.phone);
    if (seg === 'dues') arr = arr.filter((c) => c.credit >= (+minDue || 1)).sort((a, b) => b.credit - a.credit);
    if (seg === 'lapsed') arr = arr.filter((c) => {
      const lv = lastVisitOf.get(c.id) || c.lastVisit || 0;
      return lv > 0 && now - lv > (+lapsedDays || 30) * 864e5;
    }).sort((a, b) => b.totalSpend - a.totalSpend);
    if (seg === 'birthday') arr = arr.filter((c) => {
      if (!c.birthday) return false;
      const b = new Date(c.birthday); const t = new Date();
      const diff = (new Date(t.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / 864e5;
      return diff >= 0 && diff <= 7;
    });
    if (seg === 'top') arr = [...arr].sort((a, b) => b.totalSpend - a.totalSpend).slice(0, 50);
    return arr;
  }, [customers, seg, minDue, lapsedDays, lastVisitOf]);

  const totalDue = customers.reduce((t: number, c: Customer) => t + Math.max(0, c.credit), 0);
  const lowStock = products.filter((p: any) => p.trackStock && p.stock <= p.lowStock).length;

  const build = (c: Customer) => {
    const lv = lastVisitOf.get(c.id) || c.lastVisit || 0;
    return msg
      .replace(/{name}/g, c.name)
      .replace(/{shop}/g, s.shopName || 'our shop')
      .replace(/{due}/g, money(Math.max(0, c.credit), s.currency))
      .replace(/{points}/g, String(c.points || 0))
      .replace(/{spend}/g, money(c.totalSpend, s.currency))
      .replace(/{last}/g, lv ? ago(lv) : 'a while')
      .replace(/{phone}/g, s.phone || '')
      .replace(/{custom}/g, custom);
  };

  const sendOne = (c: Customer) => {
    window.open(waLink(c.phone, build(c)), '_blank');
    setSent((p) => new Set(p).add(c.id));
  };

  const sendAll = () => {
    if (!list.length) return toast(tt('No customers in this segment'), 'err');
    list.slice(0, 10).forEach((c, i) => setTimeout(() => sendOne(c), i * 700));
    toast(tf('Opening WhatsApp for first {n} customers', { n: Math.min(10, list.length) }));
  };

  // Phase G — WhatsApp Cloud / SMS jude hon to bina chat khole khud bhejo.
  const waAuto = useUnlocked('whatsapp');
  const smsAuto = useUnlocked('sms');
  const [autoBusy, setAutoBusy] = useState('');
  const sendAuto = async (kind: 'wa' | 'sms') => {
    if (!list.length) return toast(tt('No customers in this segment'), 'err');
    setAutoBusy(kind);
    let ok = 0, fail = 0;
    for (const c of list.slice(0, 25)) {
      if (!c.phone) { fail++; continue; }
      const r = kind === 'wa' ? await waSendText(c.phone, build(c)) : await smsSend(c.phone, build(c));
      if (r.ok) { ok++; setSent((p) => new Set(p).add(c.id)); } else fail++;
    }
    setAutoBusy('');
    toast(tf('Auto bhej diya: {ok} safal{suffix}', { ok, suffix: fail ? tf(', {n} fail', { n: fail }) : '' }), ok ? 'ok' : 'err');
  };

  const copyAll = async () => {
    const text = list.map((c) => `${c.phone}: ${build(c)}`).join('\n\n');
    const ok = await copyText(text);
    toast(ok ? tf('{n} messages copied', { n: list.length }) : tt('Copy nahi ho paya — clipboard band hai'), ok ? 'ok' : 'err');
  };

  const exportList = () => downloadCSV(`reminders-${seg}-${Date.now()}.csv`, list.map((c) => ({
    name: c.name, phone: c.phone, due: c.credit, points: c.points, total_spend: c.totalSpend,
    last_visit: (lastVisitOf.get(c.id) || c.lastVisit) ? dOnly(lastVisitOf.get(c.id) || c.lastVisit!) : '',
    message: build(c),
  })));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('Outstanding dues')} value={money(totalDue, s.currency)} tone="bad" icon={<IndianRupee size={16} />} />
        <Stat label={tt('Customers')} value={num(customers.length)} tone="brand" icon={<Users size={16} />} />
        <Stat label={tt('In this segment')} value={num(list.length)} tone="warn" icon={<MessageCircle size={16} />} />
        <Stat label={tt('Low stock alerts')} value={num(lowStock)} tone="warn" icon={<Package size={16} />} />
      </div>

      <Card>
        <SectionTitle title={tt('Bulk reminders')} sub={tt('Segment your customers and fire off WhatsApp messages in seconds')}
          right={<div className="flex gap-2">
            <button className="btn-soft" onClick={copyAll}><Copy size={15} /> {tt('Copy all')}</button>
            <button className="btn-soft" onClick={exportList}>{tt('Export')}</button>
            {waAuto && <button className="btn-soft" disabled={!!autoBusy} onClick={() => sendAuto('wa')}><Send size={15} /> {autoBusy === 'wa' ? tt('Bhej raha…') : tt('WhatsApp Auto (sab ko)')}</button>}
            {smsAuto && <button className="btn-soft" disabled={!!autoBusy} onClick={() => sendAuto('sms')}><Send size={15} /> {autoBusy === 'sms' ? tt('Bhej raha…') : tt('SMS Auto (sab ko)')}</button>}
            <button className="btn-primary" onClick={sendAll}><Send size={15} /> {tt('Send batch')}</button>
          </div>} />
        <Tabs active={seg} onChange={(id) => { setSeg(id as Seg); setMsg(PRESETS[id as Seg]); }}
          tabs={[
            { id: 'dues', label: tt('Dues') }, { id: 'lapsed', label: tt('Win-back') },
            { id: 'birthday', label: tt('Birthdays') }, { id: 'top', label: tt('VIPs') }, { id: 'all', label: tt('Everyone') },
          ]} />
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {seg === 'dues' && <Field label={tt('Minimum due amount')}><Input inputMode="decimal" value={minDue} onChange={(e) => setMinDue(e.target.value)} /></Field>}
          {seg === 'lapsed' && <Field label={tt('Not seen for (days)')}><Input inputMode="numeric" value={lapsedDays} onChange={(e) => setLapsedDays(e.target.value)} /></Field>}
          <Field label={tt('Template')}>
            <Select value={seg} onChange={(e) => setMsg(PRESETS[e.target.value as Seg])}>
              <option value="dues">{tt('Payment reminder')}</option>
              <option value="lapsed">{tt('Win-back offer')}</option>
              <option value="birthday">{tt('Birthday wish')}</option>
              <option value="top">{tt('VIP new stock')}</option>
              <option value="all">{tt('Custom broadcast')}</option>
            </Select>
          </Field>
        </div>
        <Field label={tt('Message')} className="mt-3" hint={tt('Tokens: {name} {shop} {due} {points} {spend} {last} {phone} {custom}')}>
          <Textarea rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} />
        </Field>
        {msg.includes('{custom}') && (
          <Field label={tt('Custom text')} className="mt-3"><Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={tt('Your offer / announcement')} /></Field>
        )}
        {list[0] && <p className="mt-3 rounded-xl border border-line bg-surface2/40 p-3 text-[11px] text-ink2">{tt('Preview →')} {build(list[0])}</p>}
      </Card>

      {list.length === 0 ? <Empty title={tt('No customers in this segment')} sub={tt('Try a different filter or add customer phone numbers.')} icon={<MessageCircle size={22} />} /> : (
        <Card pad={false}>
          {list.slice(0, 300).map((c) => {
            const lv = lastVisitOf.get(c.id) || c.lastVisit || 0;
            return (
              <div key={c.id} className={cx('flex items-center gap-2 border-b border-line px-3 py-2.5 last:border-0', sent.has(c.id) && 'bg-ok/5')}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{c.name}</p>
                  <p className="truncate text-[11px] text-ink3">{c.phone}{lv ? tf(' · last {ago}', { ago: ago(lv) }) : ''}{c.birthday ? ' · ' + c.birthday.slice(5) : ''}</p>
                </div>
                {c.credit > 0 && <Badge tone="bad">{money(c.credit, s.currency)}</Badge>}
                {c.points > 0 && <Badge tone="ok">{tf('{n} pts', { n: c.points })}</Badge>}
                {sent.has(c.id) && <Badge tone="ok">{tt('sent')}</Badge>}
                <button className="btn-soft px-2 py-1 text-xs" onClick={() => sendOne(c)}><WhatsAppGlyph size={14} /> WhatsApp</button>
              </div>
            );
          })}
          {list.length > 300 && <p className="p-3 text-center text-[11px] text-ink3">{tf('Showing first 300 of {n} — export CSV for the full list.', { n: num(list.length) })}</p>}
        </Card>
      )}

      {refills.length > 0 && (
        <Card>
          <SectionTitle title={tt('Medicine refill due')} sub={tt('Aakhiri sale + days-supply se auto — dawai khatm hone se pehle yaad dilaiye')} />
          <div className="divide-y divide-line">
            {refills.slice(0, 50).map((r) => (
              <div key={r.customerId + r.productId} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{r.customerName} · {r.productName}</p>
                  <p className="truncate text-[11px] text-ink3">
                    {tf('Last {a} · {days} din ki supply · due {b}', { a: dOnly(r.lastSaleTs), days: r.daysSupply, b: dOnly(r.dueTs) })}
                    {r.overdueDays > 0 && <span className="font-bold text-bad">{tf(' · {n} din overdue', { n: r.overdueDays })}</span>}
                  </p>
                </div>
                {r.phone
                  ? <button className="btn-soft px-2 py-1 text-xs" onClick={() => window.open(waLink(r.phone, refillMessage(r, s.shopName)), '_blank')}><WhatsAppGlyph size={14} /> WhatsApp</button>
                  : <Badge tone="muted">{tt('no phone')}</Badge>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {serviceDues.length > 0 && (
        <Card>
          <SectionTitle title={tt('Service due (garage)')} sub={tt('Delivered jobs ki agli service due — customer ko bulaiye')} />
          <div className="divide-y divide-line">
            {serviceDues.slice(0, 50).map((d) => (
              <div key={d.job.id} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{d.job.customerName} · {d.job.item}</p>
                  <p className="truncate text-[11px] text-ink3">
                    {tf('{no} · delivered {a} · due {b}', { no: d.job.jobNo, a: d.job.deliveredAt ? dOnly(d.job.deliveredAt) : '', b: dOnly(d.dueTs) })}
                    {d.overdueDays > 0 && <span className="font-bold text-bad">{tf(' · {n} din overdue', { n: d.overdueDays })}</span>}
                  </p>
                </div>
                {d.job.phone
                  ? <button className="btn-soft px-2 py-1 text-xs" onClick={() => window.open(waLink(d.job.phone!, serviceDueMessage(d, s.shopName)), '_blank')}><WhatsAppGlyph size={14} /> WhatsApp</button>
                  : <Badge tone="muted">{tt('no phone')}</Badge>}
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <SectionTitle title={tt('Tips')} />
        <ul className="space-y-1 text-[11px] text-ink3">
          <li className="flex gap-2"><Clock size={13} className="mt-0.5 shrink-0 text-brand" /> {tt('WhatsApp opens 10 chats at a time so your browser doesn\'t block popups — repeat "Send batch" for the rest.')}</li>
          <li className="flex gap-2"><Cake size={13} className="mt-0.5 shrink-0 text-brand" /> {tt('Birthdays segment looks 7 days ahead so you can wish people early.')}</li>
          <li className="flex gap-2"><IndianRupee size={13} className="mt-0.5 shrink-0 text-brand" /> {tt('Dues are pulled live from the customer ledger — settle a bill and the customer drops off this list.')}</li>
        </ul>
      </Card>
    </div>
  );
}
