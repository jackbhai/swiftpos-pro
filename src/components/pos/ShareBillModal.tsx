import { useEffect, useState } from 'react';
import { WhatsAppGlyph } from '@/components/icons';
import { MessageCircle, Image as ImageIcon, Download, Type, Loader2, Copy, Share2 } from 'lucide-react';
import { Modal, Field, Select, Input } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { toast } from '@/store/ui';
import { allTemplates, saleText } from '@/lib/receipt';
import { useUnlocked } from '@/lib/integrations';
import { copyText, copyWithToast } from '@/lib/clipboard';

import { razorpayCreateLink, stripeCreateLink, cashfreeCreateLink, paypalCreateLink, customPayCreateLink, bridgeCreateLink, waSendText, emailSend } from '@/lib/integrationsActions';
import { db } from '@/db/db';
import { Link2, Mail, Send } from 'lucide-react';
import type { TemplateDef } from '@/lib/templates';
import type { Sale } from '@/db/types';
import { useT, tf } from '@/lib/i18n';

/**
 * One share sheet for a bill:
 * • WhatsApp → as text
 * • WhatsApp → as image (Web Share on mobile, auto-download + chat on desktop)
 * • Download the bill as a PNG image
 */
export default function ShareBillModal({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const tt = useT();
  const s = useSettings();
  const [templates, setTemplates] = useState<TemplateDef[]>([]);
  const [tpl, setTpl] = useState(s.defaultTemplate);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<'' | 'img' | 'dl' | 'prev'>('');
  const [preview, setPreview] = useState('');

  useEffect(() => { allTemplates().then(setTemplates); }, []);
  useEffect(() => {
    if (!sale) return;
    setTpl(s.defaultTemplate);
    setPhone(sale.customerPhone || '');
    setPreview('');
    // Purani sales par phone ka snapshot nahi hai — customer record
    // se nikaal lo, taaki WhatsApp seedha usi graahak par khule.
    if (!sale.customerPhone && sale.customerId) {
      let alive = true;
      db.customers.get(sale.customerId)
        .then((c) => { if (alive && c?.phone) setPhone((p) => p || c.phone); })
        .catch(() => {});
      return () => { alive = false; };
    }
  }, [sale?.id]);

  if (!sale) return null;

  const makePreview = async () => {
    setBusy('prev');
    try { const { saleImageDataUrl } = await import('@/lib/billImage'); setPreview(await saleImageDataUrl(sale, s as any, tpl)); }
    catch { toast(tt('Could not make the preview'), 'err'); }
    setBusy('');
  };

  const sendImage = async () => {
    setBusy('img');
    try {
      const { shareSaleImage } = await import('@/lib/billImage');
      const r = await shareSaleImage(sale, s as any, tpl, phone);
      if (r === 'shared') toast(tt('WhatsApp share sheet opened'));
      else if (r === 'downloaded') toast(tt('Image downloaded — attach it in WhatsApp'), 'info');
      else toast(tt('Image could not be made'), 'err');
    } catch { toast(tt('Image could not be made'), 'err'); }
    setBusy('');
  };

  const saveImage = async () => {
    setBusy('dl');
    try { const { downloadSaleImage } = await import('@/lib/billImage'); await downloadSaleImage(sale, s as any, tpl); toast(tt('Bill image saved (PNG)')); }
    catch { toast(tt('Image could not be saved'), 'err'); }
    setBusy('');
  };

  return (
    <Modal open={!!sale} onClose={onClose} title={tf('Share bill · {no}', { no: sale.invoiceNo })}
      footer={<button className="btn-soft w-full" onClick={onClose}>{tt('Close')}</button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tt('Bill template')} hint={tt('The image will be made from this template')}>
          <Select value={tpl} onChange={(e) => { setTpl(e.target.value); setPreview(''); }}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.paper}</option>)}
          </Select>
        </Field>
        <Field label={tt('WhatsApp number')} hint={tt('Leave blank to open the chat picker')}>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="9876543210" />
        </Field>
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink3"><WhatsAppGlyph size={14} /> {tt('Send on WhatsApp')}</p>
      <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
        <button className="btn-primary py-3" onClick={async () => { const { shareSaleText } = await import('@/lib/billImage'); shareSaleText(sale, s as any, phone); toast(tt('WhatsApp is opening')); }}>
          <Type size={16} /> {tt('As text')}
        </button>
        <button className="btn-primary py-3" disabled={busy === 'img'} onClick={sendImage}>
          {busy === 'img' ? <Loader2 size={16} className="animate-spin" /> : <ImageIcon size={16} />} {tt('As image')}
        </button>
      </div>

      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-ink3">{tt('More options')}</p>
      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <button className="btn-soft" disabled={busy === 'dl'} onClick={saveImage}>
          {busy === 'dl' ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} {tt('Save image')}
        </button>
        <button className="btn-soft" disabled={busy === 'prev'} onClick={makePreview}>
          {busy === 'prev' ? <Loader2 size={15} className="animate-spin" /> : <ImageIcon size={15} />} {tt('Preview')}
        </button>
        <button className="btn-soft" onClick={() => { void copyWithToast(saleText(sale, s as any), tt('Bill text copied')); }}>
          <Copy size={15} /> {tt('Copy text')}
        </button>
        <button className="btn-soft" onClick={async () => {
          try {
            if (navigator.share) await navigator.share({ title: sale.invoiceNo, text: saleText(sale, s as any) });
            else { await copyWithToast(saleText(sale, s as any), tt('Copied')); }
          } catch { /* cancelled */ }
        }}><Share2 size={15} /> {tt('Any app')}</button>
        <button className="btn-soft" onClick={() => { window.open(`sms:${phone}?body=${encodeURIComponent(saleText(sale, s as any))}`, '_blank'); }}>
          <MessageCircle size={15} /> {tt('SMS')}
        </button>
      </div>

      {preview && (
        <div className="mt-3 max-h-[420px] overflow-auto rounded-xl border border-line bg-white p-2">
          <img src={preview} alt={tt('Bill preview')} className="mx-auto block w-full max-w-[420px]" />
        </div>
      )}

      <OnlineBillActions sale={sale} phone={phone} />

      <p className="mt-3 rounded-xl border border-line bg-surface2/40 p-2.5 text-[11px] leading-relaxed text-ink3">
        {tt('On mobile, tapping "As image" opens the WhatsApp share sheet and the photo goes straight into the chat. On a laptop the image downloads and the WhatsApp chat opens — just drag it in to send.')}
      </p>
    </Modal>
  );
}

/**
 * Phase G — jo gateways/messaging jude hain, unke action yahin dikhte
 * hain. Ek bhi na juda ho to ye hissa bilkul render nahi hota (gating).
 */
function OnlineBillActions({ sale, phone }: { sale: Sale; phone: string }) {
  const tt = useT();
  const s = useSettings();
  const wa = useUnlocked('whatsapp');
  const em = useUnlocked('email');
  const rzp = useUnlocked('razorpay');
  const str = useUnlocked('stripe');
  const cf = useUnlocked('cashfree');
  const pp = useUnlocked('paypal');
  const cp = useUnlocked('custompay');
  const payu = useUnlocked('payu');
  const phonepe = useUnlocked('phonepe');
  const paytm = useUnlocked('paytm');
  const [busy, setBusy] = useState('');
  if (!wa && !em && !rzp && !str && !cf && !pp && !cp && !payu && !phonepe && !paytm) return null;

  const desc = `${s.shopName} — Bill ${sale.invoiceNo}`;
  const opts = { description: desc, referenceId: sale.invoiceNo, customerName: sale.customerName, customerPhone: phone || undefined };
  const makeLink = async (provider: string, fn: () => Promise<{ ok: boolean; message: string; url?: string; id?: string }>) => {
    setBusy(provider);
    const r = await fn();
    setBusy('');
    if (r.ok && r.url) {
      await db.sales.update(sale.id, { payLink: { provider, id: r.id || '', url: r.url, status: 'created', ts: Date.now() } });
      const copied = await copyText(r.url);
      toast(copied ? `Payment link ban gaya aur copy ho gaya — ${r.url}` : `Payment link ban gaya (copy nahi ho paya) — ${r.url}`, 'ok');
    } else toast(r.message, 'err');
  };
  const linkBtn = (provider: string, label: string, fn: () => Promise<any>) => (
    <button key={provider} className="btn-soft" disabled={!!busy} onClick={() => makeLink(provider, fn)}>
      {busy === provider ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />} {label}
    </button>
  );

  return (
    <div className="mt-4 rounded-xl border border-brand/30 bg-brand/5 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-brand">{tt('Online — connected features')}</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {wa && <button className="btn-soft" disabled={!!busy} onClick={async () => { setBusy('wa'); const r = await waSendText(phone, saleText(sale, s as any), [sale.customerName || 'Customer', sale.invoiceNo, `₹${Math.round(sale.total)}`]); toast(r.message, r.ok ? 'ok' : 'err'); setBusy(''); }}>{busy === 'wa' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} {tt('WhatsApp Auto')}</button>}
        {em && <button className="btn-soft" disabled={!!busy} onClick={async () => { setBusy('em'); const cust = sale.customerId ? await db.customers.get(sale.customerId) : null; const to = (cust as any)?.email; if (!to) { toast(tt('Customer has no email'), 'warn'); setBusy(''); return; } const r = await emailSend(to, `${s.shopName} — Bill ${sale.invoiceNo}`, saleText(sale, s as any)); toast(r.message, r.ok ? 'ok' : 'err'); setBusy(''); }}>{busy === 'em' ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />} {tt('Email bill')}</button>}
        {rzp && linkBtn('razorpay', 'Razorpay Link', () => razorpayCreateLink(sale.total, opts))}
        {cf && linkBtn('cashfree', 'Cashfree Link', () => cashfreeCreateLink(sale.total, opts))}
        {str && linkBtn('stripe', 'Stripe Link', () => stripeCreateLink(sale.total, desc))}
        {pp && linkBtn('paypal', 'PayPal Link', () => paypalCreateLink(sale.total, desc, sale.invoiceNo))}
        {cp && linkBtn('custompay', 'Payment Link', () => customPayCreateLink(sale.total, opts))}
        {payu && linkBtn('payu', 'PayU Link', () => bridgeCreateLink('payu', sale.total, opts))}
        {phonepe && linkBtn('phonepe', 'PhonePe Link', () => bridgeCreateLink('phonepe', sale.total, opts))}
        {paytm && linkBtn('paytm', 'Paytm Link', () => bridgeCreateLink('paytm', sale.total, opts))}
      </div>
      {sale.payLink && <p className="mt-2 text-[11px] text-ink2">{tf('A link was created for this bill ({provider}) — open the bill in Sales and tap "Check payment" to see its status.', { provider: sale.payLink.provider })}</p>}
    </div>
  );
}
