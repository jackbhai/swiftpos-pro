import { useEffect, useState } from 'react';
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
import { downloadSaleImage, shareSaleImage, shareSaleText, saleImageDataUrl } from '@/lib/billImage';
import type { Sale } from '@/db/types';

/**
 * One share sheet for a bill:
 *   • WhatsApp → as text
 *   • WhatsApp → as image (Web Share on mobile, auto-download + chat on desktop)
 *   • Download the bill as a PNG image
 */
export default function ShareBillModal({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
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
    setPhone((sale as any).customerPhone || '');
    setPreview('');
  }, [sale?.id]);

  if (!sale) return null;

  const makePreview = async () => {
    setBusy('prev');
    try { setPreview(await saleImageDataUrl(sale, s as any, tpl)); }
    catch { toast('Preview banane me dikkat aayi', 'err'); }
    setBusy('');
  };

  const sendImage = async () => {
    setBusy('img');
    try {
      const r = await shareSaleImage(sale, s as any, tpl, phone);
      if (r === 'shared') toast('WhatsApp share sheet khul gaya');
      else if (r === 'downloaded') toast('Image download ho gayi — WhatsApp me attach kar dijiye', 'info');
      else toast('Image nahi ban paayi', 'err');
    } catch { toast('Image nahi ban paayi', 'err'); }
    setBusy('');
  };

  const saveImage = async () => {
    setBusy('dl');
    try { await downloadSaleImage(sale, s as any, tpl); toast('Bill image saved (PNG)'); }
    catch { toast('Image save nahi hui', 'err'); }
    setBusy('');
  };

  return (
    <Modal open={!!sale} onClose={onClose} title={`Share bill · ${sale.invoiceNo}`}
      footer={<button className="btn-soft w-full" onClick={onClose}>Close</button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Bill template" hint="Image isi template ka banega">
          <Select value={tpl} onChange={(e) => { setTpl(e.target.value); setPreview(''); }}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.paper}</option>)}
          </Select>
        </Field>
        <Field label="WhatsApp number" hint="Khaali chhodenge to chat picker khulega">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="9876543210" />
        </Field>
      </div>

      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-ink3">WhatsApp par bhejein</p>
      <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
        <button className="btn-primary py-3" onClick={() => { shareSaleText(sale, s as any, phone); toast('WhatsApp khul raha hai'); }}>
          <Type size={16} /> Text ke roop me
        </button>
        <button className="btn-primary py-3" disabled={busy === 'img'} onClick={sendImage}>
          {busy === 'img' ? <Loader2 size={16} className="animate-spin" /> : <ImageIcon size={16} />} Image ke roop me
        </button>
      </div>

      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-ink3">Aur options</p>
      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <button className="btn-soft" disabled={busy === 'dl'} onClick={saveImage}>
          {busy === 'dl' ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Save image
        </button>
        <button className="btn-soft" disabled={busy === 'prev'} onClick={makePreview}>
          {busy === 'prev' ? <Loader2 size={15} className="animate-spin" /> : <ImageIcon size={15} />} Preview
        </button>
        <button className="btn-soft" onClick={() => { void copyWithToast(saleText(sale, s as any), 'Bill text copied'); }}>
          <Copy size={15} /> Copy text
        </button>
        <button className="btn-soft" onClick={async () => {
          try {
            if (navigator.share) await navigator.share({ title: sale.invoiceNo, text: saleText(sale, s as any) });
            else { await copyWithToast(saleText(sale, s as any), 'Copied'); }
          } catch { /* cancelled */ }
        }}><Share2 size={15} /> Any app</button>
        <button className="btn-soft" onClick={() => { window.open(`sms:${phone}?body=${encodeURIComponent(saleText(sale, s as any))}`, '_blank'); }}>
          <MessageCircle size={15} /> SMS
        </button>
      </div>

      {preview && (
        <div className="mt-3 max-h-[420px] overflow-auto rounded-xl border border-line bg-white p-2">
          <img src={preview} alt="bill preview" className="mx-auto block w-full max-w-[420px]" />
        </div>
      )}

      <OnlineBillActions sale={sale} phone={phone} />

      <p className="mt-3 rounded-xl border border-line bg-surface2/40 p-2.5 text-[11px] leading-relaxed text-ink3">
        Mobile par "Image ke roop me" dabate hi WhatsApp share sheet khulti hai aur photo seedha chat me chali jaati hai.
        Laptop par image download ho jaati hai aur WhatsApp chat khul jaata hai — bas drag karke bhej dijiye.
      </p>
    </Modal>
  );
}

/**
 * Phase G — jo gateways/messaging jude hain, unke action yahin dikhte
 * hain. Ek bhi na juda ho to ye hissa bilkul render nahi hota (gating).
 */
function OnlineBillActions({ sale, phone }: { sale: Sale; phone: string }) {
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
      <p className="text-[11px] font-semibold uppercase tracking-wide text-brand">Online — jude hue features</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {wa && <button className="btn-soft" disabled={!!busy} onClick={async () => { setBusy('wa'); const r = await waSendText(phone, saleText(sale, s as any), [sale.customerName || 'Customer', sale.invoiceNo, `₹${Math.round(sale.total)}`]); toast(r.message, r.ok ? 'ok' : 'err'); setBusy(''); }}>{busy === 'wa' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} WhatsApp Auto</button>}
        {em && <button className="btn-soft" disabled={!!busy} onClick={async () => { setBusy('em'); const cust = sale.customerId ? await db.customers.get(sale.customerId) : null; const to = (cust as any)?.email; if (!to) { toast('Customer ki email nahi hai', 'warn'); setBusy(''); return; } const r = await emailSend(to, `${s.shopName} — Bill ${sale.invoiceNo}`, saleText(sale, s as any)); toast(r.message, r.ok ? 'ok' : 'err'); setBusy(''); }}>{busy === 'em' ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />} Email bill</button>}
        {rzp && linkBtn('razorpay', 'Razorpay Link', () => razorpayCreateLink(sale.total, opts))}
        {cf && linkBtn('cashfree', 'Cashfree Link', () => cashfreeCreateLink(sale.total, opts))}
        {str && linkBtn('stripe', 'Stripe Link', () => stripeCreateLink(sale.total, desc))}
        {pp && linkBtn('paypal', 'PayPal Link', () => paypalCreateLink(sale.total, desc, sale.invoiceNo))}
        {cp && linkBtn('custompay', 'Payment Link', () => customPayCreateLink(sale.total, opts))}
        {payu && linkBtn('payu', 'PayU Link', () => bridgeCreateLink('payu', sale.total, opts))}
        {phonepe && linkBtn('phonepe', 'PhonePe Link', () => bridgeCreateLink('phonepe', sale.total, opts))}
        {paytm && linkBtn('paytm', 'Paytm Link', () => bridgeCreateLink('paytm', sale.total, opts))}
      </div>
      {sale.payLink && <p className="mt-2 text-[11px] text-ink2">Is bill ka link bana tha ({sale.payLink.provider}) — status Sales me bill kholkar "Payment check karo" se dekho.</p>}
    </div>
  );
}
