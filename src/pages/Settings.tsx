import { useEffect, useRef, useState } from 'react';
import { LOGO_CHOICES, LOGO_ICONS } from '@/components/icons';
import { useSearchParams } from 'react-router-dom';
import {
  Image as ImageIcon, Trash2, Info, ShieldCheck, MessageSquare, Printer, Bell, Percent,
} from 'lucide-react';
import { Card, Field, Input, Select, Textarea, Toggle, Tabs, SectionTitle, Badge, ConfirmBtn } from '@/components/ui';
import { useSettings, useShop, THEME_ORDER, THEME_META, type ThemeId } from '@/store/settings';
import { beginThemeTransition } from '@/lib/themeAnim';
import { useT, tf } from '@/lib/i18n';
import { toast } from '@/store/ui';
import { cx, money } from '@/lib/format';
import { ShopTypeTab, JsonTab, BackupTab } from './settings/DataTabs';
import { useHardware, connectBtPrinter, connectSerialScale, disconnectSerialScale, btSupported } from '@/lib/hardware';
import { hashPin, APP_LOCK_SALT } from '@/lib/pin';
import PaymentsTab from './settings/PaymentsTab';
import TemplatesTab from './settings/TemplatesTab';
import IntegrationsTab from './settings/IntegrationsTab';

const TABS = [
  { id: 'shop', label: 'Shop Type' },
  { id: 'store', label: 'Store' },
  { id: 'billing', label: 'Billing & Tax' },
  { id: 'charges', label: 'Charges' },
  { id: 'payments', label: 'Payments & UPI' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'templates', label: 'Bill Templates' },
  { id: 'printing', label: 'Printing' },
  { id: 'pos', label: 'POS' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'loyalty', label: 'Loyalty' },
  { id: 'messaging', label: 'Messaging' },
  { id: 'security', label: 'Security' },
  { id: 'json', label: 'JSON Data' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'backup', label: 'Backup' },
  { id: 'about', label: 'About' },
];

export default function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tt = useT();
  const [tab, setTab] = useState(params.get('tab') ?? 'shop');
  useEffect(() => { setParams(tab === 'shop' ? {} : { tab }); }, [tab]);

  return (
    <div className="space-y-3">
      <Card pad={false} className="p-3"><Tabs active={tab} onChange={setTab} tabs={TABS.map((t) => ({ ...t, label: tt(t.label) }))} /></Card>

      {tab === 'shop' && <ShopTypeTab />}
      {tab === 'store' && <StoreTab />}
      {tab === 'billing' && <BillingTab />}
      {tab === 'charges' && <ChargesTab />}
      {tab === 'payments' && <PaymentsTab />}
      {tab === 'integrations' && <IntegrationsTab />}
      {tab === 'templates' && <TemplatesTab />}
      {tab === 'printing' && <PrintingTab />}
      {tab === 'pos' && <PosTab />}
      {tab === 'inventory' && <InventoryTab />}
      {tab === 'loyalty' && <LoyaltyTab />}
      {tab === 'messaging' && <MessagingTab />}
      {tab === 'security' && <SecurityTab />}
      {tab === 'json' && <JsonTab />}
      {tab === 'appearance' && <AppearanceTab />}
      {tab === 'backup' && <BackupTab />}
      {tab === 'about' && <AboutTab />}
    </div>
  );
}

/* ── STORE ─────────────────────────────────────────────── */
function StoreTab() {
  const s = useSettings();
  const tt = useT();
  const logoRef = useRef<HTMLInputElement>(null);
  const signRef = useRef<HTMLInputElement>(null);
  const readImg = (f: File, key: 'logoDataUrl' | 'signatureDataUrl') => {
    if (f.size > 400_000) return toast(tt('Please use an image under 400 KB'), 'err');
    const r = new FileReader();
    r.onload = () => { s.set({ [key]: String(r.result) } as any); toast(tt('Image saved')); };
    r.readAsDataURL(f);
  };
  return (
    <div className="space-y-3">
      <Card className="grid gap-3 sm:grid-cols-2">
        <Field label={tt('Shop name')} className="sm:col-span-2"><Input value={s.shopName} onChange={(e) => s.set({ shopName: e.target.value })} /></Field>
        <Field label={tt('Tagline')}><Input value={s.tagline} onChange={(e) => s.set({ tagline: e.target.value })} /></Field>
        <Field label={tt('Logo icon')}><div className="flex flex-wrap gap-1.5">{LOGO_CHOICES.map((k) => { const Ic = LOGO_ICONS[k]; const active = (s.logoEmoji || '') === `icon:${k}` || (!(s.logoEmoji || '').startsWith('icon:') && k === 'zap' && (!s.logoEmoji || s.logoEmoji === '')); return (<button type="button" key={k} onClick={() => s.set({ logoEmoji: `icon:${k}` })} className={`grid h-9 w-9 place-items-center rounded-xl border ${active ? 'border-brand bg-brand/15 text-brand' : 'border-line bg-surface2 text-ink2'}`} aria-label={k}><Ic size={17} /></button>); })}</div></Field>
        <Field label={tt('Phone')}><Input value={s.phone} onChange={(e) => s.set({ phone: e.target.value })} /></Field>
        <Field label={tt('Alternate phone')}><Input value={s.phone2} onChange={(e) => s.set({ phone2: e.target.value })} /></Field>
        <Field label={tt('Email')}><Input value={s.email} onChange={(e) => s.set({ email: e.target.value })} /></Field>
        <Field label={tt('Website')}><Input value={s.website} onChange={(e) => s.set({ website: e.target.value })} /></Field>
        <Field label={tt('Address')} className="sm:col-span-2"><Textarea value={s.address} onChange={(e) => s.set({ address: e.target.value })} /></Field>
      </Card>
      <Card className="grid gap-3 sm:grid-cols-2">
        <SectionTitle title={tt('Legal identifiers')} sub={tt('Printed on invoices where the template supports them')} />
        <div />
        <Field label={tt('GSTIN')}><Input value={s.gstin} onChange={(e) => s.set({ gstin: e.target.value })} /></Field>
        <Field label={tt('PAN')}><Input value={s.panNo} onChange={(e) => s.set({ panNo: e.target.value })} /></Field>
        <Field label={tt('FSSAI licence')}><Input value={s.fssai} onChange={(e) => s.set({ fssai: e.target.value })} /></Field>
        <Field label={tt('Drug licence (pharmacy)')}><Input value={s.drugLicense} onChange={(e) => s.set({ drugLicense: e.target.value })} /></Field>
        <Field label={tt('CIN (company registration)')} hint={tt('Pvt Ltd / LLP shops — printed by the Mithai / Halwai template')}><Input value={s.cinNo ?? ''} placeholder="U15490RJ2015PTC047123" onChange={(e) => s.set({ cinNo: e.target.value.toUpperCase() })} /></Field>
      </Card>
      <Card>
        <SectionTitle title={tt('Logo & signature')} sub={tt('Used by A4 templates. Keep files small (< 400 KB).')} />
        <div className="grid gap-3 sm:grid-cols-2">
          {([['logoDataUrl', 'Logo', logoRef], ['signatureDataUrl', 'Signature', signRef]] as const).map(([key, label, ref]) => (
            <div key={key} className="rounded-xl border border-line p-3">
              <p className="label">{tt(label)}</p>
              {s[key] ? <img src={s[key] as string} alt={label} className="mb-2 max-h-20 rounded bg-white p-1" />
                      : <div className="mb-2 grid h-20 place-items-center rounded bg-surface2 text-ink3"><ImageIcon size={20} /></div>}
              <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && readImg(e.target.files[0], key)} />
              <div className="flex gap-2">
                <button className="btn-soft flex-1 text-xs" onClick={() => ref.current?.click()}>{tt('Upload')}</button>
                <button className="btn-ghost text-xs" onClick={() => s.set({ [key]: '' } as any)}><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card className="grid gap-3 sm:grid-cols-3">
        <Field label={tt('Currency symbol')}><Input value={s.currency} onChange={(e) => s.set({ currency: e.target.value })} /></Field>
        <Field label={tt('Symbol position')}><Select value={s.currencyPosition} onChange={(e) => s.set({ currencyPosition: e.target.value as any })}><option value="before">{tt('Before — ₹100')}</option><option value="after">{tt('After — 100₹')}</option></Select></Field>
        <Field label={tt('Decimal places')}><Select value={s.decimals} onChange={(e) => s.set({ decimals: +e.target.value as any })}>{[0, 1, 2].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
        <Field label={tt('Date format')}><Select value={s.dateFormat} onChange={(e) => s.set({ dateFormat: e.target.value as any })}>{['dd/mm/yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd', 'dd MMM yyyy'].map((f) => <option key={f} value={f}>{f}</option>)}</Select></Field>
        <Field label={tt('Software language (App)')}><Select value={s.language} onChange={(e) => s.set({ language: e.target.value as any })}><option value="en">English</option><option value="hinglish">Hinglish</option><option value="hi">हिन्दी</option></Select></Field>
        <Field label={tt('Bill language (receipt / WhatsApp)')}><Select value={s.billLanguage} onChange={(e) => s.set({ billLanguage: e.target.value as any })}><option value="en">English</option><option value="hinglish">Hinglish</option><option value="hi">हिन्दी</option></Select></Field>
      </Card>
      <Card>
        <SectionTitle title={tt('Bill sections — separate language (optional)')} sub={tt('The Bill language above applies to everything. To give one part a different language, choose it here — e.g. labels in English, the thank-you note at the bottom in Hindi. The shop name/address prints exactly as written; it is not translated.')} />
        <div className="grid gap-3 sm:grid-cols-2">
          {([
            ['items', 'Top section + Item table (Item / Qty / Rate)'],
            ['totals', 'Totals section (Subtotal / GST / Total / Payment)'],
            ['khata', 'Khata / Balance lines'],
            ['footer', 'Bottom section (Thank-you / terms)'],
          ] as const).map(([key, label]) => (
            <Field key={key} label={tt(label)}>
              <Select
                value={s.billLangSections?.[key] ?? ''}
                onChange={(e) => {
                  const v = e.target.value;
                  const next = { ...(s.billLangSections ?? {}) };
                  if (v) next[key] = v as any; else delete next[key];
                  s.set({ billLangSections: next });
                }}
              >
                <option value="">{tt('Same as Bill language (default)')}</option>
                <option value="en">English</option>
                <option value="hinglish">Hinglish</option>
                <option value="hi">हिन्दी</option>
              </Select>
            </Field>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ── BILLING ───────────────────────────────────────────── */
function BillingTab() {
  const s = useSettings();
  const tt = useT();
  return (
    <div className="space-y-3">
      <Card className="space-y-3">
        <SectionTitle title={tt('Invoice numbering')} />
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label={tt('Prefix')}><Input value={s.invoicePrefix} onChange={(e) => s.set({ invoicePrefix: e.target.value })} /></Field>
          <Field label={tt('Next number')}><Input inputMode="numeric" value={s.invoiceNext} onChange={(e) => s.set({ invoiceNext: +e.target.value || 1 })} /></Field>
          <Field label={tt('Digits')}><Input inputMode="numeric" value={s.invoicePadding} onChange={(e) => s.set({ invoicePadding: +e.target.value || 5 })} /></Field>
          <Field label={tt('Suffix')}><Input value={s.invoiceSuffix} onChange={(e) => s.set({ invoiceSuffix: e.target.value })} /></Field>
        </div>
        <p className="text-xs text-ink3">{tt('Preview:')} <b className="text-brand">{s.invoicePrefix}{String(s.invoiceNext).padStart(s.invoicePadding, '0')}{s.invoiceSuffix}</b></p>
        <Toggle checked={s.resetInvoiceYearly} onChange={(v) => s.set({ resetInvoiceYearly: v })} label={tt('Reset numbering every financial year')} />
      </Card>
      <Card className="space-y-3">
        <SectionTitle title={tt('Tax')} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tt('Default GST %')}><Input inputMode="decimal" value={s.defaultGst} onChange={(e) => s.set({ defaultGst: +e.target.value || 0 })} /></Field>
          <Field label={tt('Cess %')}><Input inputMode="decimal" value={s.cessPct} onChange={(e) => s.set({ cessPct: +e.target.value || 0 })} /></Field>
          <Field label={tt('Rounding mode')}><Select value={s.roundMode} onChange={(e) => s.set({ roundMode: e.target.value as any })}><option value="nearest">{tt('Nearest rupee')}</option><option value="up">{tt('Always up')}</option><option value="down">{tt('Always down')}</option></Select></Field>
        </div>
        <Toggle checked={s.taxInclusive} onChange={(v) => s.set({ taxInclusive: v })} label={tt('Prices include GST')} hint={tt('Turn off to add tax on top')} />
        <Toggle checked={s.roundOff} onChange={(v) => s.set({ roundOff: v })} label={tt('Round off bill total')} />
        <Toggle checked={s.enableCess} onChange={(v) => s.set({ enableCess: v })} label={tt('Enable cess')} hint={tt('Additional levy on top of GST')} />
        <Toggle checked={s.showHsn} onChange={(v) => s.set({ showHsn: v })} label={tt('Show HSN/SAC on invoices')} />
        <Toggle checked={s.showSavings} onChange={(v) => s.set({ showSavings: v })} label={tt("Show 'you saved' line")} />
        <Toggle checked={s.showAmountInWords} onChange={(v) => s.set({ showAmountInWords: v })} label={tt('Print amount in words')} />
      </Card>
      <Card className="space-y-3">
        <SectionTitle title={tt('Receipt text')} />
        <Field label={tt('Footer note')}><Input value={s.footerNote} onChange={(e) => s.set({ footerNote: e.target.value })} /></Field>
        <Field label={tt('Terms & conditions')}><Textarea value={s.termsText} onChange={(e) => s.set({ termsText: e.target.value })} /></Field>
        <Field label={tt('Duplicate copy label')}><Input value={s.duplicateLabel} onChange={(e) => s.set({ duplicateLabel: e.target.value })} /></Field>
      </Card>
    </div>
  );
}

/* ── CHARGES ───────────────────────────────────────────── */
function ChargesTab() {
  const s = useSettings();
  const tt = useT();
  return (
    <Card className="space-y-3">
      <SectionTitle title={tt('Extra charges')} sub={tt('Defaults applied at billing — the cashier can still override per bill.')} right={<Percent size={16} className="text-ink3" />} />
      <Toggle checked={s.serviceChargeEnabled} onChange={(v) => s.set({ serviceChargeEnabled: v })} label={tt('Apply service charge automatically')} hint={tt('Common for dine-in restaurants')} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tt('Service charge %')}><Input inputMode="decimal" value={s.serviceChargePct} onChange={(e) => s.set({ serviceChargePct: +e.target.value || 0 })} /></Field>
        <Field label={tt('Packaging charge')} hint={tt('Added for takeaway / delivery')}><Input inputMode="decimal" value={s.packagingCharge} onChange={(e) => s.set({ packagingCharge: +e.target.value || 0 })} /></Field>
        <Field label={tt('Delivery charge')}><Input inputMode="decimal" value={s.deliveryCharge} onChange={(e) => s.set({ deliveryCharge: +e.target.value || 0 })} /></Field>
        <Field label={tt('Preview on a ₹1,000 bill')}>
          <div className="input flex items-center justify-between">
            <span className="text-ink3">{tt('Total with charges')}</span>
            <span className="font-mono font-bold text-brand">{money(1000 + (s.serviceChargeEnabled ? 10 * s.serviceChargePct : 0) + s.packagingCharge + s.deliveryCharge, s.currency)}</span>
          </div>
        </Field>
      </div>
      <Toggle checked={s.tipEnabled} onChange={(v) => s.set({ tipEnabled: v })} label={tt('Show tip field at payment')} />
      <Toggle checked={s.chargesTaxable} onChange={(v) => s.set({ chargesTaxable: v })} label={tt('Charges are taxable')} hint={tt('Apply GST on service/packaging charges')} />
    </Card>
  );
}

import PrinterTestBench from '@/components/hardware/PrinterTestBench';
import UpdateCard from '@/components/UpdateCard';

/* ── PRINTING ──────────────────────────────────────────── */
function PrintingTab() {
  const s = useSettings();
  const tt = useT();
  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <SectionTitle title={tt('Printer & paper')} sub={tt('Works with any thermal or laser printer your device can reach.')} right={<Printer size={16} className="text-ink3" />} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tt('Paper size')}><Select value={s.printPaper} onChange={(e) => s.set({ printPaper: e.target.value as any })}>{['58mm', '80mm', 'A4'].map((p) => <option key={p}>{p}</option>)}</Select></Field>
          <Field label={tt('Copies per bill')}><Select value={s.printCopies} onChange={(e) => s.set({ printCopies: +e.target.value })}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
          <Field label={tt('Margin (mm)')}><Input inputMode="decimal" value={s.printMargin} onChange={(e) => s.set({ printMargin: +e.target.value || 0 })} /></Field>
          <Field label={tt('Font scale')}><Input inputMode="decimal" value={s.printFontScale} onChange={(e) => s.set({ printFontScale: +e.target.value || 1 })} /></Field>
          <Field label={tt('Density')}><Select value={s.printDensity} onChange={(e) => s.set({ printDensity: e.target.value as any })}>{['compact', 'normal', 'airy'].map((d) => <option key={d}>{d}</option>)}</Select></Field>
        </div>
        <Toggle checked={s.autoPrint} onChange={(v) => s.set({ autoPrint: v })} label={tt('Auto-print receipt after payment')} />
        <Toggle checked={s.autoPrintKot} onChange={(v) => s.set({ autoPrintKot: v })} label={tt('Auto-print kitchen KOT')} hint={tt('Restaurants: fires when the order is saved')} />
        <Toggle checked={s.printLogo} onChange={(v) => s.set({ printLogo: v })} label={tt('Print logo on invoices')} />
        <Toggle checked={s.printBarcodeOnBill} onChange={(v) => s.set({ printBarcodeOnBill: v })} label={tt('Print invoice barcode')} hint={tt('Scan the bill to pull it up instantly')} />
        <Toggle checked={s.printQrOnBill} onChange={(v) => s.set({ printQrOnBill: v })} label={tt('Print UPI QR on bill')} />
        <Toggle checked={s.openDrawer} onChange={(v) => s.set({ openDrawer: v })} label={tt('Send cash-drawer kick signal')} hint={tt('Requires a drawer wired to the printer')} />
      </Card>

      <PrinterTestBench />

      <HardwareCard />
    </div>
  );
}

/** Phase G5 — Bluetooth printer + tarazu (Web Serial) hardware jodo. */
function HardwareCard() {
  const hw = useHardware();
  const tt = useT();
  const [msg, setMsg] = useState('');
  return (
    <Card className="space-y-3">
      <SectionTitle title={tt('Bluetooth Printer & Tarazu')} sub="Chrome (Android/desktop) me chalta hai — jodne ke baad receipt par Bluetooth Print aur POS me khud wazan aayega." />
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary min-h-[44px]" onClick={async () => { const r = await connectBtPrinter(); setMsg(r.message); toast(r.message, r.ok ? 'ok' : 'err'); }}>
          Bluetooth printer jodo
        </button>
        {hw.printerReady && <Badge tone="ok">Juda hai: {hw.printerName}</Badge>}
        <button className="btn-soft min-h-[44px]" onClick={async () => { const r = await connectSerialScale(() => {}); setMsg(r.message); toast(r.message, r.ok ? 'ok' : 'err'); }}>
          Tarazu (scale) jodo — USB/Serial
        </button>
        {hw.scaleReady && <Badge tone="ok">Tarazu juda hai{hw.scaleWeight != null ? ` · ${hw.scaleWeight} kg` : ''}</Badge>}
        {hw.scaleReady && <button className="btn-ghost min-h-[44px]" onClick={() => disconnectSerialScale()}>Scale band karo</button>}
      </div>
      {!btSupported() && <p className="text-xs text-warn">Is browser me Web Bluetooth nahi hai — Chrome me kholo. Safari/iPhone par ye nahi chalega (wahan aam print hi rahega).</p>}
      {msg && <p className="text-xs text-ink2">{msg}</p>}
    </Card>
  );
}

/* ── POS ───────────────────────────────────────────────── */
function PosTab() {
  const s = useSettings();
  const tt = useT();
  return (
    <Card className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={tt('Default layout')}><Select value={s.posLayout} onChange={(e) => s.set({ posLayout: e.target.value as any })}><option value="grid">{tt('Grid')}</option><option value="list">{tt('List')}</option></Select></Field>
        <Field label={tt('Grid columns (mobile)')}><Input inputMode="numeric" value={s.gridCols} onChange={(e) => s.set({ gridCols: Math.min(5, Math.max(2, +e.target.value || 3)) })} /></Field>
        <Field label={tt('Quick cash buttons')}><Input value={s.quickCash.join(', ')} onChange={(e) => s.set({ quickCash: e.target.value.split(',').map((x) => +x.trim()).filter(Boolean) })} /></Field>
      </div>
      <Toggle checked={s.showImages} onChange={(v) => s.set({ showImages: v })} label={tt('Show product icons')} />
      <Toggle checked={s.oneTapAdd} onChange={(v) => s.set({ oneTapAdd: v })} label={tt('One-tap add to cart')} hint={tt('Off = ask quantity first')} />
      <Toggle checked={s.autoFocusSearch} onChange={(v) => s.set({ autoFocusSearch: v })} label={tt('Auto-focus search on open')} />
      <Toggle checked={s.confirmClearCart} onChange={(v) => s.set({ confirmClearCart: v })} label={tt('Confirm before clearing the cart')} />
      <Toggle checked={s.keepCustomerAfterSale} onChange={(v) => s.set({ keepCustomerAfterSale: v })} label={tt('Keep customer attached after a sale')} />
      <Toggle checked={s.customerRequired} onChange={(v) => s.set({ customerRequired: v })} label={tt('Require a customer on every bill')} />
      <Toggle checked={s.soundEnabled} onChange={(v) => s.set({ soundEnabled: v })} label={tt('Sound feedback')} />
      <Toggle checked={s.hapticEnabled} onChange={(v) => s.set({ hapticEnabled: v })} label={tt('Haptic vibration (mobile)')} />
      <Toggle checked={s.scannerBeep} onChange={(v) => s.set({ scannerBeep: v })} label={tt('Beep on barcode scan')} />
      <div className="border-t border-line pt-3">
        <p className="label">{tt('Worker Service — stylist / mechanic / technician commission')}</p>
        <p className="mb-2 text-[11px] text-ink3">
          On hone par har service line par worker chunna hoga aur uska commission apne aap worker ledger me judega.
          Auto = service systems (Salon, Garage, Electronics, Bakery) me on, baaki me off.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tt('Worker Service module')}>
            <Select
              value={s.workerServiceEnabled === null ? 'auto' : s.workerServiceEnabled ? 'on' : 'off'}
              onChange={(e) => s.set({ workerServiceEnabled: e.target.value === 'auto' ? null : e.target.value === 'on' })}
            >
              <option value="auto">Auto (system ke hisaab se)</option>
              <option value="on">On — har system me</option>
              <option value="off">Off — kahin nahi</option>
            </Select>
          </Field>
        </div>
        <Toggle checked={s.workerProductCommission} onChange={(v) => s.set({ workerProductCommission: v })} label="Product lines par bhi commission" hint="Default off — commission sirf services par" />
        <Toggle checked={s.workerNameOnBill} onChange={(v) => s.set({ workerNameOnBill: v })} label="Bill par worker ka naam print karein" hint="“Haircut — by Rahul” style me" />
      </div>
      <div className="border-t border-line pt-3">
        <p className="label">Khata · Food cost · Channels · Service-due</p>
        <p className="mb-2 text-[11px] text-ink3">Per-trade guards — khata limit, dish food-cost, platform commission, garage service-due.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Food-cost threshold % (isse upar dish red)">
            <Input inputMode="decimal" value={s.foodCostThresholdPct} onChange={(e) => s.set({ foodCostThresholdPct: Math.min(90, Math.max(5, +e.target.value || 35)) })} />
          </Field>
          <Field label="Delivery commission % (est.)">
            <Input inputMode="decimal" value={s.deliveryCommissionPct} onChange={(e) => s.set({ deliveryCommissionPct: Math.min(60, Math.max(0, +e.target.value || 0)) })} />
          </Field>
          <Field label="Online channel commission %">
            <Input inputMode="decimal" value={s.onlineCommissionPct} onChange={(e) => s.set({ onlineCommissionPct: Math.min(60, Math.max(0, +e.target.value || 0)) })} />
          </Field>
          <Field label="Garage service-due (days)">
            <Input inputMode="numeric" value={s.serviceDueDays} onChange={(e) => s.set({ serviceDueDays: Math.max(7, +e.target.value || 90) })} />
          </Field>
        </div>
        <Toggle checked={s.creditLimitBlock} onChange={(v) => s.set({ creditLimitBlock: v })} label="Khata limit par bill rokein" hint="Off = sirf warning · On = limit se upar khata bill block" />
        <Toggle checked={s.requireRxForScheduleH} onChange={(v) => s.set({ requireRxForScheduleH: v })} label="Pharmacy: Schedule-H/H1 par Rx zaroori karein" hint="Freedom First — Off (default) = sirf badge/sujhav, bill hamesha banta hai · On = doctor + patient bina H/H1 bill nahi banega" />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Variance red-flag % (restaurant)" hint="Recipe ke hisaab se itni zyada khapat = laal nishan">
            <Input inputMode="decimal" value={s.varianceThresholdPct} onChange={(e) => s.set({ varianceThresholdPct: Math.min(90, Math.max(1, +e.target.value || 20)) })} />
          </Field>
          <Field label="Franchise royalty % (branch sales par)" hint="Royalty report ke liye — 0 = band">
            <Input inputMode="decimal" value={s.royaltyPct} onChange={(e) => s.set({ royaltyPct: Math.min(50, Math.max(0, +e.target.value || 0)) })} />
          </Field>
          <Field label={tt('Google review link')} hint="Review funnel WhatsApp ke liye">
            <Input value={s.googleReviewLink} onChange={(e) => s.set({ googleReviewLink: e.target.value })} placeholder="https://g.page/…" />
          </Field>
        </div>
        <Toggle checked={s.reviewAskEnabled} onChange={(v) => s.set({ reviewAskEnabled: v })} label="Bill ke baad review mangne ka sujhav dikhayein" hint="Off (default) = kabhi nahi · On = appointment/sale complete par WhatsApp review link bhejne ka button sujhata hai" />
        <Toggle checked={s.selfieAttendance} onChange={(v) => s.set({ selfieAttendance: v })} label="Selfie attendance" hint="Off (default) · On = punch in/out par camera selfie lagegi, photo attendance record ke saath rahegi" />
        <Toggle checked={s.geoFenceEnabled} onChange={(v) => s.set({ geoFenceEnabled: v })} label="Geo-fence note (attendance)" hint="Off (default) · On = punch par dukaan se doori note hogi; radius se bahar sirf flag/warning" />
        <Toggle checked={s.geoBlockOutside} onChange={(v) => s.set({ geoBlockOutside: v })} label="Bahar se punch BLOCK karein" hint="Freedom First — Off (default) · On = geo radius se bahar punch rukega (geo-fence bhi ON chahiye)" />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Dukaan latitude" hint="Maps se dukaan ki location">
            <Input inputMode="decimal" value={s.shopLat || ''} onChange={(e) => s.set({ shopLat: +e.target.value || 0 })} placeholder="28.6219" />
          </Field>
          <Field label="Dukaan longitude">
            <Input inputMode="decimal" value={s.shopLng || ''} onChange={(e) => s.set({ shopLng: +e.target.value || 0 })} placeholder="77.0550" />
          </Field>
          <Field label="Geo radius (meter)">
            <Input inputMode="numeric" value={s.geoRadiusM} onChange={(e) => s.set({ geoRadiusM: Math.max(20, +e.target.value || 200) })} />
          </Field>
        </div>
      </div>
    </Card>
  );
}

/* ── INVENTORY ─────────────────────────────────────────── */
function InventoryTab() {
  const s = useSettings();
  const tt = useT();
  return (
    <Card className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={tt('Expiry alert (days)')}><Input inputMode="numeric" value={s.expiryAlertDays} onChange={(e) => s.set({ expiryAlertDays: +e.target.value || 30 })} /></Field>
        <Field label={tt('Auto-reorder multiplier')} hint={tt('Suggested PO qty = low-stock × this')}><Input inputMode="decimal" value={s.reorderMultiplier} onChange={(e) => s.set({ reorderMultiplier: +e.target.value || 2 })} /></Field>
        <Field label={tt('Barcode prefix for generated codes')}><Input value={s.barcodePrefix} onChange={(e) => s.set({ barcodePrefix: e.target.value })} /></Field>
        <Field label={tt('Label columns per sheet')}><Input inputMode="numeric" value={s.labelColumns} onChange={(e) => s.set({ labelColumns: Math.min(6, Math.max(1, +e.target.value || 3)) })} /></Field>
      </div>
      <Toggle checked={s.lowStockAlert} onChange={(v) => s.set({ lowStockAlert: v })} label={tt('Low stock alerts')} />
      <Toggle checked={s.autoReorder} onChange={(v) => s.set({ autoReorder: v })} label={tt('Suggest purchase orders automatically')} />
      <Toggle checked={s.labelShowMrp} onChange={(v) => s.set({ labelShowMrp: v })} label={tt('Show MRP on price labels')} />
      <Toggle checked={s.labelShowName} onChange={(v) => s.set({ labelShowName: v })} label={tt('Show product name on labels')} />
    </Card>
  );
}

/* ── LOYALTY ───────────────────────────────────────────── */
function LoyaltyTab() {
  const s = useSettings();
  const tt = useT();
  return (
    <Card className="space-y-3">
      <Toggle checked={s.loyaltyEnabled} onChange={(v) => s.set({ loyaltyEnabled: v })} label={tt('Enable loyalty points')} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={tf('Points per {currency}100', { currency: s.currency })}><Input inputMode="decimal" value={s.pointsPer100} onChange={(e) => s.set({ pointsPer100: +e.target.value || 0 })} /></Field>
        <Field label={tt('Value of 1 point')}><Input inputMode="decimal" value={s.pointValue} onChange={(e) => s.set({ pointValue: +e.target.value || 0 })} /></Field>
        <Field label={tt('Minimum redemption')}><Input inputMode="numeric" value={s.minRedeem} onChange={(e) => s.set({ minRedeem: +e.target.value || 0 })} /></Field>
        <Field label={tt('Points expire after (days, 0 = never)')}><Input inputMode="numeric" value={s.pointsExpiryDays} onChange={(e) => s.set({ pointsExpiryDays: +e.target.value || 0 })} /></Field>
        <Field label={tt('Birthday bonus points')}><Input inputMode="numeric" value={s.birthdayBonus} onChange={(e) => s.set({ birthdayBonus: +e.target.value || 0 })} /></Field>
      </div>
    </Card>
  );
}

/* ── MESSAGING ─────────────────────────────────────────── */
function MessagingTab() {
  const s = useSettings();
  const tt = useT();
  return (
    <div className="space-y-3">
      <Card className="space-y-3">
        <SectionTitle title={tt('WhatsApp templates')} sub={tt('Placeholders: {customer} {shop} {invoice} {total} {due} {footer}')} right={<MessageSquare size={16} className="text-ink3" />} />
        <Field label={tt('Bill message')}><Textarea value={s.waBillTemplate} onChange={(e) => s.set({ waBillTemplate: e.target.value })} /></Field>
        <Field label={tt('Payment reminder')}><Textarea value={s.waDueTemplate} onChange={(e) => s.set({ waDueTemplate: e.target.value })} /></Field>
        <Field label={tt('Marketing blast')}><Textarea value={s.waMarketingTemplate} onChange={(e) => s.set({ waMarketingTemplate: e.target.value })} /></Field>
      </Card>
      <Card className="space-y-2">
        <SectionTitle title={tt('Alerts')} right={<Bell size={16} className="text-ink3" />} />
        <Toggle checked={s.notifyLowStock} onChange={(v) => s.set({ notifyLowStock: v })} label={tt('Low stock notifications')} />
        <Toggle checked={s.notifyExpiry} onChange={(v) => s.set({ notifyExpiry: v })} label={tt('Expiry notifications')} />
        <Toggle checked={s.notifyDues} onChange={(v) => s.set({ notifyDues: v })} label={tt('Credit due reminders')} />
        <Toggle checked={s.dailySummary} onChange={(v) => s.set({ dailySummary: v })} label={tt('Daily summary card on dashboard')} />
      </Card>
    </div>
  );
}

/* ── SECURITY ──────────────────────────────────────────── */
/** App-lock PIN ab hash me store hota hai — isliye field purana PIN
 * dikha hi nahi sakti. Naya PIN likh kar bahar click karte hi hash
 * bankar save hota hai; PIN hatana ho to alag button hai. */
function AppLockPinField() {
  const s = useSettings();
  const tt = useT();
  const [draft, setDraft] = useState('');
  const isSet = !!s.appLockPin;
  const commit = () => {
    const v = draft.replace(/\D/g, '');
    if (!v) { setDraft(''); return; }
    if (v.length < 4) { toast('PIN kam se kam 4 digit ka rakho', 'err'); setDraft(''); return; }
    s.set({ appLockPin: hashPin(v, APP_LOCK_SALT) });
    setDraft('');
    toast('App lock PIN set ho gaya (surakshit hash me save hai)');
  };
  return (
    <Field label={tt('App lock PIN')} hint={isSet ? 'PIN set hai — naya likhne se badal jayega' : tt('Blank = disabled')}>
      <div className="flex gap-2">
        <Input inputMode="numeric" maxLength={6} value={draft} placeholder={isSet ? '••••••' : '4–6 digit'}
          onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))} onBlur={commit} />
        {isSet && !draft && (
          <button type="button" className="btn-soft shrink-0 px-2 text-[11px]" onClick={() => { s.set({ appLockPin: '' }); toast('App lock PIN hata diya'); }}>Band karo</button>
        )}
      </div>
    </Field>
  );
}

function SecurityTab() {
  const s = useSettings();
  const tt = useT();
  return (
    <Card className="space-y-3">
      <SectionTitle title={tt('Access control')} right={<ShieldCheck size={16} className="text-ink3" />} />
      <div className="grid gap-3 sm:grid-cols-3">
        <AppLockPinField />
        <Field label={tt('Auto-lock after (minutes, 0 = never)')}><Input inputMode="numeric" value={s.autoLockMinutes} onChange={(e) => s.set({ autoLockMinutes: +e.target.value || 0 })} /></Field>
        <Field label={tt('Max discount a cashier can give (%)')}><Input inputMode="decimal" value={s.restrictDiscountPct} onChange={(e) => s.set({ restrictDiscountPct: +e.target.value || 0 })} /></Field>
      </div>
      <Toggle checked={s.requirePin} onChange={(v) => s.set({ requirePin: v })} label={tt('Require staff PIN for refunds & price overrides')} />
      <Toggle checked={s.restrictRefunds} onChange={(v) => s.set({ restrictRefunds: v })} label={tt('Only managers can refund')} />
      <Toggle checked={s.hideCostPrices} onChange={(v) => s.set({ hideCostPrices: v })} label={tt('Hide cost prices & margins from staff')} />
      <ConfirmBtn onConfirm={() => { s.set({ appLockPin: '', autoLockMinutes: 0, requirePin: false }); toast(tt('Security reset')); }}>{tt('Reset security settings')}</ConfirmBtn>
    </Card>
  );
}

/* ── APPEARANCE ────────────────────────────────────────── */

/** 4-theme picker — har card apni theme ka chhota asal preview dikhata
 * hai; chuni hui theme par ek highlight frame smooth slide karke
 * aata hai (transform/width/height transition, layout nahi hilta). */
function ThemePicker({ value, onPick }: { value: ThemeId; onPick: (t: ThemeId, e: React.MouseEvent) => void }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Partial<Record<ThemeId, HTMLButtonElement | null>>>({});
  const [hl, setHl] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const measure = () => {
    const wrap = wrapRef.current; const btn = btnRefs.current[value];
    if (!wrap || !btn) return;
    const wr = wrap.getBoundingClientRect(); const br = btn.getBoundingClientRect();
    setHl({ x: br.left - wr.left, y: br.top - wr.top, w: br.width, h: br.height });
  };
  useEffect(measure, [value]);
  useEffect(() => {
    measure();
    const onR = () => measure();
    window.addEventListener('resize', onR);
    const t = window.setTimeout(measure, 350);
    return () => { window.removeEventListener('resize', onR); window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={wrapRef} className="relative grid grid-cols-2 gap-2 xl:grid-cols-4">
      {hl && (
        <div aria-hidden className="pointer-events-none absolute left-0 top-0 z-10 rounded-2xl border-2 border-brand bg-brand/10 shadow-glow"
          style={{ transform: `translate(${hl.x}px, ${hl.y}px)`, width: hl.w, height: hl.h, transition: 'transform .35s cubic-bezier(0.22,1,0.36,1), width .35s cubic-bezier(0.22,1,0.36,1), height .35s cubic-bezier(0.22,1,0.36,1)' }} />
      )}
      {THEME_ORDER.map((t) => {
        const m = THEME_META[t];
        const active = value === t;
        return (
          <button key={t} ref={(el) => { btnRefs.current[t] = el; }} onClick={(e) => onPick(t, e)}
            className={cx('rounded-2xl border p-2.5 text-left transition active:scale-[.98]', active ? 'border-transparent' : 'border-line hover:border-brand/50')}
            aria-pressed={active}>
            <span className="block overflow-hidden rounded-lg border" style={{ background: m.bg, borderColor: 'rgba(128,128,128,0.35)' }}>
              <span className="m-1.5 block rounded-md px-2 py-1.5" style={{ background: m.surface }}>
                <span className="block h-1.5 w-3/4 rounded-full" style={{ background: m.ink, opacity: 0.9 }} />
                <span className="mt-1 block h-1.5 w-1/2 rounded-full" style={{ background: m.ink, opacity: 0.45 }} />
              </span>
            </span>
            <span className={cx('mt-2 block text-xs font-extrabold', active ? 'text-brand' : 'text-ink')}>{m.label}</span>
            <span className="block text-[10px] leading-tight text-ink3">{m.desc}</span>
          </button>
        );
      })}
    </div>
  );
}

function AppearanceTab() {
  const s = useSettings();
  const tt = useT();
  return (
    <Card className="space-y-4">
      <div>
        <p className="label">{tt('Theme — 4 themes')}</p>
        <ThemePicker value={s.theme} onPick={(t, e) => { beginThemeTransition({ x: e.clientX, y: e.clientY }, THEME_META[t].bg); s.set({ theme: t }); }} />
        <p className="mt-1.5 text-[11px] text-ink3">Theme badalte hi poori app naram roshni ke saath naye rangon me badal jati hai — choice yaad rehti hai. Print hone wali receipt hamesha safed kagaz par hi rehti hai.</p>
      </div>
      <div>
        <p className="label">{tt('Accent colour')}</p>
        <div className="flex flex-wrap gap-2">
          {(['cyan', 'mint', 'violet', 'amber', 'rose', 'lime', 'orange', 'purple'] as const).map((a) => (
            <button key={a} onClick={() => s.set({ accent: a })} className={cx('chip capitalize', s.accent === a && 'chip-on')}>{a}</button>
          ))}
        </div>
      </div>
      <div>
        <p className="label">{tt('Density')}</p>
        <div className="flex gap-2">
          {(['compact', 'normal', 'cozy'] as const).map((d) => (
            <button key={d} onClick={() => s.set({ density: d })} className={cx('chip capitalize', s.density === d && 'chip-on')}>{d}</button>
          ))}
        </div>
      </div>
      <div>
        <div className="flex items-center justify-between">
          <p className="label">{tt('Font size')}</p>
          <span className="font-mono text-xs font-bold text-brand">{Math.round((s.fontScale || 1) * 100)}%</span>
        </div>
        <input
          type="range"
          min="0.85"
          max="1.2"
          step="0.05"
          value={s.fontScale ?? 1}
          onChange={(e) => s.set({ fontScale: parseFloat(e.target.value) })}
          className="w-full accent-brand"
        />
      </div>
      <Toggle checked={s.animations} onChange={(v) => s.set({ animations: v })} label={tt('Interface animations')} />
    </Card>
  );
}

/* ── ABOUT ─────────────────────────────────────────────── */
function AboutTab() {
  const { profile } = useShop();
  const tt = useT();
  const s = useSettings();
  return (
    <div className="space-y-3">
    <UpdateCard />
    <Card className="space-y-3">
      <SectionTitle title="SwiftPOS Pro v15.0" sub={tt('Offline-first point of sale for any business')} right={<Info size={16} className="text-ink3" />} />
      <div className="grid gap-2 sm:grid-cols-3">
        {[['Shop profile', profile.label], ['Theme', s.theme], ['Templates', tt('21 built-in + custom')],
          ['Storage', 'IndexedDB (offline)'], ['Stack', 'React · TS · Vite · Dexie'], ['Licence', 'MIT']].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-line bg-surface2/50 px-3 py-2">
            <p className="text-[10px] uppercase tracking-wider text-ink3">{tt(k)}</p>
            <p className="truncate text-sm font-bold text-ink">{v}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-ink3">{tt('Every byte of your data stays on this device. Take regular backups from the Backup tab.')}</p>
    </Card>
    </div>
  );
}
