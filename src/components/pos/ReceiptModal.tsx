import { useEffect, useState } from 'react';
import { WhatsAppGlyph } from '@/components/icons';
import { Printer, Share2, Download, MessageCircle, Copy, FileText, ChefHat, Eye, Image as ImageIcon, Loader2, Bluetooth, CloudUpload, Star, ChevronDown } from 'lucide-react';
import { waLink } from '@/lib/receipt';
import { reviewMessage } from '@/lib/salon';
import { useHardware, btPrintText } from '@/lib/hardware';
import { useUnlocked } from '@/lib/integrations';
import { printNodePrint } from '@/lib/integrationsActions';
import { Modal, Select, Field } from '@/components/ui';
import type { Sale } from '@/db/types';
import { useSettings, useShop } from '@/store/settings';
import { renderReceipt, printHTML, saleText, allTemplates } from '@/lib/receipt';
import type { TemplateDef } from '@/lib/templates';
import { download } from '@/lib/csv';
import { useT, tf } from '@/lib/i18n';
import { copyText, copyWithToast } from '@/lib/clipboard';

import { money } from '@/lib/format';
import { toast } from '@/store/ui';
import UpiPay from './UpiPay';
import ShareBillModal from './ShareBillModal';

export default function ReceiptModal({ sale, onClose, initialTemplate, autoPreview = false, doneLabel = 'Done · New sale' }: {
  sale: Sale | null; onClose: () => void;
  /** Open with a specific template selected (e.g. A4 from the Sales invoice view). */
  initialTemplate?: string;
  /** Open the in-app receipt preview immediately instead of printing directly. */
  autoPreview?: boolean;
  doneLabel?: string;
}) {
  const tt = useT();
  const s = useSettings();
  const { modules } = useShop();
  const hw = useHardware();
  const pnOn = useUnlocked('printnode');
  const [templates, setTemplates] = useState<TemplateDef[]>([]);
  const [tplId, setTplId] = useState(s.defaultTemplate);
  const [preview, setPreview] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [imgBusy, setImgBusy] = useState<'' | 'wa' | 'dl'>('');
  const [shareOpen, setShareOpen] = useState(false);
  // L7 — kam-istemal wale actions "View more" ke peeche (default band,
  // har bill par band se shuru); upar sirf Print + WhatsApp (owner ki shart).
  const [more, setMore] = useState(false);

  useEffect(() => { allTemplates().then(setTemplates); }, [sale]);
  useEffect(() => {
    setTplId(initialTemplate ?? s.defaultTemplate);
    setShowPreview(autoPreview);
    setMore(false);
  }, [sale?.id]);
  useEffect(() => {
    if (!sale || !showPreview) return;
    renderReceipt(sale, s, tplId).then(setPreview);
  }, [sale?.id, tplId, showPreview]);

  if (!sale) return null;
  const text = saleText(sale, s);
  const doPrint = async (id: string, copyLabel?: string) => printHTML(await renderReceipt(sale, s, id, { copyLabel }), s.printCopies);

  return (
    <Modal open={!!sale} onClose={onClose} title={tf('Invoice {no}', { no: sale.invoiceNo })} wide
      footer={<button className="btn-primary w-full py-3" onClick={onClose}>{tt(doneLabel)}</button>}>
      <div className="rounded-2xl border border-ok/30 bg-ok/5 p-4 text-center">
        <p className="text-[11px] uppercase tracking-widest text-ink3">{tf('Paid · {mode}', { mode: sale.payMode.toUpperCase() })}</p>
        <p className="font-mono text-3xl font-extrabold text-ok">{money(sale.total, s.currency)}</p>
        {!!sale.change && <p className="text-xs text-ink2">{tf('Change returned {amount}', { amount: money(sale.change, s.currency) })}</p>}
        {!!sale.pointsEarned && <p className="text-xs text-brand">{tf('+{points} loyalty points', { points: sale.pointsEarned })}</p>}
      </div>

      {sale.payMode === 'upi' && s.showUpiQrOnPayment && s.upiAccounts.some((u) => u.active) && (
        <div className="mt-3"><UpiPay amount={sale.total} note={sale.invoiceNo} compact /></div>
      )}

      {/* L7 — roz ke kaam upar: sirf Print + WhatsApp. Baaki sab View more me. */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button className="btn-primary" onClick={() => doPrint(tplId)}><Printer size={15} /> {tt('Print')}</button>
        <button className="btn-primary" onClick={() => setShareOpen(true)}><WhatsAppGlyph size={16} /> {tt('WhatsApp')}</button>
      </div>

      <button className="btn-ghost mt-2 w-full py-1.5 text-xs" onClick={() => setMore((v) => !v)} aria-expanded={more}>
        {more ? tt('View less') : tt('View more')} <ChevronDown size={13} className={more ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </button>

      {more && (
        <>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <Field label={tt('Print template')}>
              <Select value={tplId} onChange={(e) => setTplId(e.target.value)}>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.paper}</option>)}
              </Select>
            </Field>
            <Field label={tt('Copies')}>
              <Select value={s.printCopies} onChange={(e) => s.set({ printCopies: +e.target.value })}>
                {[1, 2, 3].map((n) => <option key={n} value={n}>{n > 1 ? tf('{count} copies', { count: n }) : tf('{count} copy', { count: n })}</option>)}
              </Select>
            </Field>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <button className="btn-soft" onClick={() => doPrint(s.a4Template)}><FileText size={15} /> {tt('A4 invoice')}</button>
            {modules.tables && <button className="btn-soft" onClick={() => doPrint(s.kotTemplate)}><ChefHat size={15} /> {tt('Kitchen KOT')}</button>}
            <button className="btn-soft" onClick={() => doPrint(tplId, s.duplicateLabel)}><Copy size={15} /> {tt('Duplicate')}</button>
            <button className="btn-soft" onClick={() => setShowPreview((v) => !v)}><Eye size={15} /> {showPreview ? tt('Hide') : tt('Preview')}</button>
            <button className="btn-soft" onClick={async () => download(`${sale.invoiceNo}.html`, await renderReceipt(sale, s, tplId), 'text/html')}><Download size={15} /> {tt('Save HTML')}</button>
            {s.reviewAskEnabled && s.googleReviewLink && sale.customerPhone && (
              <button className="btn-soft" onClick={() => window.open(waLink(sale.customerPhone!, reviewMessage(sale.customerName || 'Customer', s.shopName, s.googleReviewLink)), '_blank')}><Star size={15} /> {tt('Ask for review')}</button>
            )}
            {hw.printerReady && <button className="btn-soft" onClick={async () => { const r = await btPrintText(text); toast(r.message, r.ok ? 'ok' : 'err'); }}><Bluetooth size={15} /> {tf('Bluetooth Print ({name})', { name: hw.printerName })}</button>}
            {pnOn && <button className="btn-soft" onClick={async () => { const r = await printNodePrint(`Bill ${sale.invoiceNo}`, text); toast(r.message, r.ok ? 'ok' : 'err'); }}><CloudUpload size={15} /> {tt('Cloud Print')}</button>}
            <button className="btn-soft" disabled={imgBusy === 'dl'} onClick={async () => {
              setImgBusy('dl');
              try { const { downloadSaleImage } = await import('@/lib/billImage'); await downloadSaleImage(sale, s as any, tplId); toast(tt('Bill image saved (PNG)')); }
              catch { toast(tt('Image could not be saved'), 'err'); }
              setImgBusy('');
            }}>{imgBusy === 'dl' ? <Loader2 size={15} className="animate-spin" /> : <ImageIcon size={15} />} {tt('Download image')}</button>
            <button className="btn-soft" onClick={async () => {
              try { if (navigator.share) await navigator.share({ title: sale.invoiceNo, text }); else await copyWithToast(text, tt('Receipt copied')); } catch { /* share cancelled */ }
            }}><Share2 size={15} /> {tt('Share')}</button>
            <button className="btn-soft" onClick={() => { void copyWithToast(text, tt('Copied')); }}><Copy size={15} /> {tt('Copy text')}</button>
          </div>
        </>
      )}

      {shareOpen && <ShareBillModal sale={sale} onClose={() => setShareOpen(false)} />}

      {showPreview && (
        <div className="mt-3 overflow-hidden rounded-xl border border-line bg-white">
          <iframe title={tt('Receipt preview')} srcDoc={preview} className="h-[420px] w-full" />
        </div>
      )}
    </Modal>
  );
}
