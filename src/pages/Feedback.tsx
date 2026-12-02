import { useMemo, useState } from 'react';
import { Star, Smile, Frown, MessageSquare, QrCode, Download, Plus, CheckCircle2, MessageCircle } from 'lucide-react';
import { useFeedback, useCustomers, useSales } from '@/hooks/useData';
import { db, uid, logActivity } from '@/db/db';
import { useSettings } from '@/store/settings';
import { money, num, pct, dt, cx } from '@/lib/format';
import { downloadCSV } from '@/lib/csv';
import { qrDataUrl } from '@/lib/upi';
import { waLink, printHTML } from '@/lib/receipt';
import { Card, Stat, Modal, Field, Input, Select, Textarea, Empty, Badge, Tabs, SectionTitle } from '@/components/ui';
import { toast, toastUndo } from '@/store/ui';
import type { Feedback as FB, Sale } from '@/db/types';
import { useT, tf } from '@/lib/i18n';
import { useCloud } from '@/store/cloud';
import { fetchQrFeedback, type QrFeedback } from '@/lib/qrorder';
import { liveGate } from '@/lib/live/engine';

const TAGS = ['Service', 'Price', 'Quality', 'Staff', 'Waiting time', 'Cleanliness', 'Stock availability', 'Delivery'];

/** Customer feedback & NPS — collect ratings, track complaints and push happy customers to review you. */
export default function FeedbackPage() {
  const tt = useT();
  const rows = (useFeedback() || []) as FB[];
  const customers = useCustomers() || [];
  const sales = (useSales() || []) as Sale[];
  const s = useSettings();
  const [tab, setTab] = useState<'all' | 'open' | 'qr'>('all');
  const [open, setOpen] = useState(false);
  /* Review link ka asal source Settings (googleReviewLink) hai. Owner ne
     set na kiya ho to link KHAALI rahega — koi nakli placeholder kabhi
     render nahi hoga, aur QR tab imaandaar "link jodo" halat dikhayega. */
  const savedLink = (s.googleReviewLink || '').includes('your-google-review-link') ? '' : (s.googleReviewLink || '');
  const [reviewUrl, setReviewUrl] = useState(savedLink);
  const [qr, setQr] = useState('');

  const promoters = rows.filter((r) => r.score >= 9).length;
  const passives = rows.filter((r) => r.score >= 7 && r.score < 9).length;
  const detractors = rows.filter((r) => r.score < 7).length;
  const nps = rows.length ? ((promoters - detractors) / rows.length) * 100 : 0;
  const avgStars = rows.length ? rows.reduce((t, r) => t + r.rating, 0) / rows.length : 0;
  const unresolved = rows.filter((r) => r.score < 7 && !r.resolved);

  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => (r.tags || []).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [rows]);

  const list = tab === 'open' ? unresolved : rows;

  const makeQr = async () => { try { setQr(await qrDataUrl(reviewUrl, 320)); } catch { toast(tt('QR banane me dikkat'), 'err'); } };

  /* Table QR se aaya guest feedback — shared DB se khinchta hai. */
  const cloud = useCloud();
  const [qrFb, setQrFb] = useState<QrFeedback[] | null>(null);
  const [qrFbBusy, setQrFbBusy] = useState(false);
  const loadQrFb = async () => {
    setQrFbBusy(true);
    const rows = await fetchQrFeedback(cloud.cfg).catch(() => []);
    setQrFb(rows);
    setQrFbBusy(false);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tt('NPS score')} value={nps.toFixed(0)} tone={nps >= 50 ? 'ok' : nps >= 0 ? 'warn' : 'bad'} icon={<Smile size={16} />} sub={tf('{n} responses', { n: num(rows.length) })} />
        <Stat label={tt('Average rating')} value={avgStars.toFixed(1) + ' ★'} tone={avgStars >= 4 ? 'ok' : 'warn'} icon={<Star size={16} />} />
        <Stat label={tt('Promoters')} value={pct(rows.length ? (promoters / rows.length) * 100 : 0)} tone="ok" />
        <Stat label={tt('Open complaints')} value={num(unresolved.length)} tone="bad" icon={<Frown size={16} />} />
      </div>

      <Card>
        <SectionTitle title={tt('Customer feedback & NPS')} sub={tt('Rating lijiye, complaint track kijiye, khush customers ko Google review par bhejiye')}
          right={<div className="flex gap-2">
            <button className="btn-soft" onClick={() => downloadCSV('feedback.csv', rows.map((r) => ({
              date: dt(r.ts), customer: r.customerName || '', phone: r.phone || '', nps: r.score, stars: r.rating,
              tags: (r.tags || []).join('|'), comment: r.comment || '', resolved: r.resolved ? 'yes' : 'no', source: r.source,
            })))}><Download size={15} /> CSV</button>
            <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={15} /> {tt('Add feedback')}</button>
          </div>} />
        <div className="mb-2 flex flex-wrap gap-2 text-[11px]">
          <Badge tone="ok">{tf('Promoters {n}', { n: promoters })}</Badge>
          <Badge tone="warn">{tf('Passives {n}', { n: passives })}</Badge>
          <Badge tone="bad">{tf('Detractors {n}', { n: detractors })}</Badge>
          {tagCounts.map(([t, c]) => <Badge key={t} tone="muted">{tt(t)} · {c}</Badge>)}
        </div>
        <Tabs active={tab} onChange={(t) => setTab(t as any)} tabs={[
          { id: 'all', label: tt('All feedback'), count: rows.length },
          { id: 'open', label: tt('Needs follow-up'), count: unresolved.length },
          { id: 'qr', label: tt('Review QR') },
        ]} />
      </Card>

      {tab === 'qr' ? (
        <Card>
          <SectionTitle title={tt('Google review QR')} sub={tt('Counter par rakhiye — 5-star customers seedha review page par jaenge')} />
          <Field label={tt('Your review link')} hint={tt('Google par apni dukaan ka review link — Settings → Shop me bhi yahi save hota hai')}>
            <Input value={reviewUrl} placeholder={tt('https://g.page/r/… (abhi set nahi hai)')} onChange={(e) => { setReviewUrl(e.target.value); s.set({ googleReviewLink: e.target.value }); setQr(''); }} />
          </Field>
          {!reviewUrl.trim() && (
            <p className="mt-2 rounded-xl border border-warn/30 bg-warn/10 p-3 text-[11px] text-warn">
              {tt('Abhi koi Google review link set nahi hai — isiliye QR nahi banega. Upar apna asal review link daliye (ya Settings → Shop me jodiye); link dalte hi QR ban jayega.')}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <button className="btn-primary" onClick={makeQr} disabled={!reviewUrl.trim()}><QrCode size={15} /> {tt('Generate QR')}</button>
            {qr && <>
              <div className="rounded-xl bg-white p-3 text-center"><img src={qr} className="h-48 w-48" alt={tt('Review QR')} /><p className="mt-1 text-[11px] font-bold text-black">{tt('Rate us ')}</p></div>
              <button className="btn-soft" onClick={() => printHTML(`<div style="text-align:center;font-family:system-ui;padding:40px">
                <h1 style="margin:0">${s.shopName}</h1><p style="color:#555">Aapka feedback humare liye keemti hai <br/>Scan kar ke rating dijiye</p>
                <img src="${qr}" style="width:300px;height:300px"/></div>`)}>{tt('Print counter card')}</button>
            </>}
          </div>
        </Card>
      ) : list.length === 0 ? (
        <Empty title={tt('Abhi koi feedback nahi')} sub={tt('Counter par QR lagaiye ya manually feedback add kijiye.')} icon={<MessageSquare size={22} />} />
      ) : (
        <Card pad={false}>
          {list.map((r) => (
            <div key={r.id} className="border-b border-line p-3 last:border-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={r.score >= 9 ? 'ok' : r.score >= 7 ? 'warn' : 'bad'}>NPS {r.score}</Badge>
                <span className="text-xs text-warn">{'★'.repeat(r.rating)}<span className="text-ink3">{'★'.repeat(5 - r.rating)}</span></span>
                <span className="min-w-0 flex-1 truncate text-xs text-ink">{r.customerName || tt('Walk-in')} <span className="text-ink3">· {dt(r.ts)} · {tt(r.source)}</span></span>
                {r.resolved && <Badge tone="ok"><CheckCircle2 size={10} /> {tt('resolved')}</Badge>}
              </div>
              {r.comment && <p className="mt-1 text-xs text-ink2">{r.comment}</p>}
              {(r.tags || []).length > 0 && <div className="mt-1 flex flex-wrap gap-1">{(r.tags || []).map((t) => <Badge key={t} tone="muted">{t}</Badge>)}</div>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {r.phone && <button className="btn-soft px-2 py-1 text-[11px]" onClick={() => window.open(waLink(r.phone!, `Namaste ${r.customerName || ''} \n\nAapke feedback ke liye dhanyavaad. ${r.score < 7 ? 'Humein afsos hai ki experience achha nahi raha — hum isse theek kar rahe hain.' : 'Aapka support hamari taakat hai!'}\n\n— ${s.shopName}`), '_blank')}><MessageCircle size={12} /> {tt('Reply on WhatsApp')}</button>}
                {!r.resolved && r.score < 7 && <button className="btn-soft px-2 py-1 text-[11px]" onClick={async () => { await db.feedback.update(r.id, { resolved: true }); toast(tt('Marked resolved')); }}>{tt('Mark resolved')}</button>}
                <button className="btn-ghost px-2 py-1 text-[11px]" onClick={async () => { await db.feedback.delete(r.id); toastUndo(tt('Feedback deleted'), async () => { await db.feedback.put(r); toast(tt('Restored')); }); }}>{tt('Delete')}</button>
              </div>
            </div>
          ))}
        </Card>
      )}

      <Card>
        <SectionTitle title={tt('Table QR guest feedback')} sub={tt('QR menu se order karne wale guests ki rating — bill ke baad wahi page par aati hai')}
          right={<button className="btn-soft" disabled={qrFbBusy || !liveGate()} onClick={loadQrFb}>{qrFbBusy ? tt('Load ho raha…') : tt('Guest feedback dekho')}</button>} />
        {!liveGate() ? (
          <p className="text-xs text-ink3">{tt('Database jude hone par hi guest feedback yahan aayega (Cloud page se jodein).')}</p>
        ) : qrFb === null ? (
          <p className="text-xs text-ink3">{tt('Button dabakar taaza guest feedback khinchein.')}</p>
        ) : qrFb.length === 0 ? (
          <p className="text-xs text-ink3">{tt('Abhi koi guest feedback nahi aaya.')}</p>
        ) : (
          <div className="space-y-2">
            <p className="text-xs font-bold text-ink2">{tf('Average {avg} ★ · {n} guests', { avg: (qrFb.reduce((t, r) => t + r.rating, 0) / qrFb.length).toFixed(1), n: qrFb.length })}</p>
            {qrFb.slice(0, 30).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
                <span className="text-warn">{'★'.repeat(r.rating)}<span className="text-ink3">{'★'.repeat(5 - r.rating)}</span></span>
                <span className="font-bold text-ink">{r.name || tt('Guest')}</span>
                <span className="text-ink3">{r.tableLabel ? tf('Table {t}', { t: r.tableLabel }) : ''} {r.orderNo ? `· ${r.orderNo}` : ''} · {dt(r.ts)}</span>
                {r.comment && <span className="w-full text-ink2">{r.comment}</span>}
              </div>
            ))}
          </div>
        )}
      </Card>

      {open && <FeedbackModal customers={customers} sales={sales} onClose={() => setOpen(false)} />}
    </div>
  );
}

function FeedbackModal({ customers, sales, onClose }: { customers: any[]; sales: Sale[]; onClose: () => void }) {
  const tt = useT();
  const s = useSettings();
  const [f, setF] = useState<FB>({ id: '', ts: Date.now(), score: 9, rating: 5, source: 'counter', tags: [] });
  const toggleTag = (t: string) => setF((x) => ({ ...x, tags: (x.tags || []).includes(t) ? x.tags!.filter((y) => y !== t) : [...(x.tags || []), t] }));
  const save = async () => {
    const rec = { ...f, id: uid('fb_') };
    await db.feedback.add(rec);
    await logActivity('feedback', `NPS ${rec.score}/10 from ${rec.customerName || 'walk-in'}`);
    toast(tt('Feedback saved')); onClose();
  };
  const recent = sales.slice(0, 10);
  return (
    <Modal open onClose={onClose} title={tt('Add customer feedback')} footer={<button className="btn-primary w-full" onClick={save}>{tt('Save feedback')}</button>}>
      <Field label={tt('Customer (optional)')}>
        <Select value={f.customerId || ''} onChange={(e) => { const c = customers.find((x: any) => x.id === e.target.value); setF({ ...f, customerId: c?.id, customerName: c?.name, phone: c?.phone }); }}>
          <option value="">{tt('Walk-in')}</option>{customers.slice(0, 500).map((c: any) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}
        </Select>
      </Field>
      <Field label={tf('Would they recommend you? ({score}/10)', { score: f.score })} className="mt-3">
        <div className="flex flex-wrap gap-1">
          {Array.from({ length: 11 }, (_, i) => (
            <button key={i} onClick={() => setF({ ...f, score: i })}
              className={cx('h-8 w-8 rounded-lg border text-xs font-bold', f.score === i ? (i >= 9 ? 'border-ok bg-ok/20 text-ok' : i >= 7 ? 'border-warn bg-warn/20 text-warn' : 'border-bad bg-bad/20 text-bad') : 'border-line text-ink3')}>{i}</button>
          ))}
        </div>
      </Field>
      <Field label={tt('Star rating')} className="mt-3">
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => setF({ ...f, rating: n })} className={cx('text-2xl', n <= f.rating ? 'text-warn' : 'text-ink3')}>★</button>
          ))}
        </div>
      </Field>
      <Field label={tt('What was it about?')} className="mt-3">
        <div className="flex flex-wrap gap-1.5">
          {TAGS.map((t) => <button key={t} className={cx('btn-soft px-2 py-1 text-[11px]', (f.tags || []).includes(t) && 'ring-1 ring-brand')} onClick={() => toggleTag(t)}>{tt(t)}</button>)}
        </div>
      </Field>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={tt('Source')}>
          <Select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as any })}>
            <option value="counter">{tt('At counter')}</option><option value="whatsapp">WhatsApp</option><option value="qr">{tt('QR / online')}</option><option value="phone">{tt('Phone call')}</option>
          </Select>
        </Field>
        <Field label={tt('Link to bill (optional)')}>
          <Select value={f.saleId || ''} onChange={(e) => { const sale = recent.find((x) => x.id === e.target.value); setF({ ...f, saleId: sale?.id, billNo: sale?.invoiceNo }); }}>
            <option value="">{tt('None')}</option>{recent.map((x) => <option key={x.id} value={x.id}>{x.invoiceNo} · {money(x.total, s.currency)}</option>)}
          </Select>
        </Field>
      </div>
      <Field label={tt('Comment')} className="mt-3"><Textarea rows={3} value={f.comment || ''} onChange={(e) => setF({ ...f, comment: e.target.value })} placeholder={tt('Customer ne kya kaha…')} /></Field>
    </Modal>
  );
}
