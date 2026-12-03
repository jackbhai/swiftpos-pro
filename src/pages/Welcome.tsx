import { useState } from 'react';

import { TradeIcon } from '@/components/icons';
import { useNavigate } from 'react-router-dom';
import {
  Rocket, Store, Boxes, Database, Wallet, ShieldCheck, Check, ArrowRight, ArrowLeft, Sparkles, Upload,
  ChevronDown, ChevronUp,
} from 'lucide-react';
import { systemsForPicker } from '@/lib/systems';
import { useSettings } from '@/store/settings';
import { importText, defaultImportOptions } from '@/lib/importer';
import { hashPin, APP_LOCK_SALT } from '@/lib/pin';
import { Card, Input, Field, Badge, Select, Toggle, Spinner } from '@/components/ui';
import { toast } from '@/store/ui';
import { cx } from '@/lib/format';
import { useT, tf } from '@/lib/i18n';

const STEPS = ['Shop', 'System', 'Extras'] as const;

/** First-run setup wizard — 3 steps from install to first bill.
 * L1 (onboarding ki gati): pehle 5 steps the, jinme 3 (Data / Payments /
 * Security) pure optional the — har dukaan-daar ko un sab se guzarna
 * padta tha. Ab sirf 2 zaroori steps (Shop naam + System) + 1 combined
 * optional "Extras" step. Naam ke alawa step-1 ke baaki fields bhi
 * "More details" ke peeche collapsed hain — pehla bill aur paas. */
export default function Welcome() {
  const tt = useT();
  const s = useSettings();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState('');

  const [shop, setShop] = useState({ shopName: s.shopName === 'SwiftPOS Store' ? '' : s.shopName, phone: s.phone, address: s.address, gstin: s.gstin === '07AAACS1234A1Z5' ? '' : s.gstin, currency: s.currency });
  const [systemId, setSystemId] = useState(s.systemId);
  const [upi, setUpi] = useState({ vpa: '', payeeName: '' });
  const [invoicePrefix, setInvoicePrefix] = useState(s.invoicePrefix);
  const [pin, setPin] = useState('');
  const [lock, setLock] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const importFile = async (f: File) => {
    setBusy('file');
    try {
      const res = await importText(await f.text(), { ...defaultImportOptions(), mode: 'merge' } as any);
      toast(res.message || tf('{n} rows imported', { n: res.inserted }));
    } catch (e: any) { toast(e?.message || tt('Import failed'), 'err'); }
    setBusy('');
  };

  const finish = async () => {
    s.set({
      shopName: shop.shopName || 'My Shop', phone: shop.phone, address: shop.address,
      gstin: shop.gstin, currency: shop.currency, invoicePrefix,
      requirePin: lock && pin.length >= 4, appLockPin: lock ? hashPin(pin, APP_LOCK_SALT) : '',
      onboarded: true, onboardedAt: Date.now(),
    } as any);
    if (upi.vpa) s.addUpi({ label: 'Primary UPI', vpa: upi.vpa, payeeName: upi.payeeName || shop.shopName, active: true, isDefault: true } as any);
    /* Owner ka pakka niyam: starting me KOI seed/demo option nahi — har
       dukaan bilkul 0 se shuru hoti hai. Testing ka data sirf Settings se
       aata hai (100 main items ya poora demo store), yahan se kabhi nahi. */
    toast(tt('Setup complete — happy billing! '));
    nav('/pos');
  };

  const next = () => setStep((x) => Math.min(STEPS.length - 1, x + 1));
  const back = () => setStep((x) => Math.max(0, x - 1));

  return (
    <div className="mx-auto max-w-3xl space-y-3 p-1">
      <Card>
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand/15 text-brand"><Rocket size={20} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold text-ink">{tt('Welcome to SwiftPOS Pro')}</p>
            <p className="text-[11px] text-ink3">{tt('3 quick steps — your shop ready for billing in 2 minutes')}</p>
          </div>
          <Badge tone="brand">{tf('Step {a}/{b}', { a: step + 1, b: STEPS.length })}</Badge>
        </div>
        <div className="mt-3 flex gap-1">
          {STEPS.map((label, i) => (
            <div key={label} className="flex-1">
              <div className={cx('h-1.5 rounded-full', i <= step ? 'bg-brand' : 'bg-surface2')} />
              <p className={cx('mt-1 text-[10px]', i === step ? 'text-brand' : 'text-ink3')}>{tt(label)}</p>
            </div>
          ))}
        </div>
      </Card>

      {step === 0 && (
        <Card>
          <StepHead icon={<Store size={16} />} title={tt('Dukaan ki jaankari')} sub={tt('Ye bill par chhapega')} />
          <Field label={tt('Shop name *')}><Input value={shop.shopName} onChange={(e) => setShop({ ...shop, shopName: e.target.value })} placeholder="Sharma General Store" autoFocus /></Field>
          <button type="button" className="mt-3 flex items-center gap-1.5 text-xs font-bold text-brand" onClick={() => setShowDetails((v) => !v)} aria-expanded={showDetails}>
            {showDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {showDetails ? tt('Hide details') : tt('More details (optional)')}
          </button>
          {showDetails && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label={tt('Phone')}><Input value={shop.phone} onChange={(e) => setShop({ ...shop, phone: e.target.value })} placeholder="+91 98xxx xxxxx" /></Field>
              <Field label={tt('Address')}><Input value={shop.address} onChange={(e) => setShop({ ...shop, address: e.target.value })} /></Field>
              <Field label={tt('GSTIN (optional)')}><Input value={shop.gstin} onChange={(e) => setShop({ ...shop, gstin: e.target.value.toUpperCase() })} /></Field>
              <Field label={tt('Currency')}>
                <Select value={shop.currency} onChange={(e) => setShop({ ...shop, currency: e.target.value })}>
                  <option value="₹">₹ {tt('Indian Rupee')}</option><option value="$">$ {tt('Dollar')}</option><option value="€">€ {tt('Euro')}</option><option value="£">£ {tt('Pound')}</option><option value="৳">৳ {tt('Taka')}</option><option value="Rs">Rs</option>
                </Select>
              </Field>
              <Field label={tt('Invoice prefix')}><Input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} /></Field>
            </div>
          )}
        </Card>
      )}

      {step === 1 && (
        <Card>
          <StepHead icon={<Boxes size={16} />} title={tt('Business system chuniye')} sub={tt('Sweets / Mithai Bakery se alag hai — list ke upar dekhiye')} />
          <div className="grid gap-2 sm:grid-cols-2">
            {systemsForPicker().map((sys) => (
              <button key={sys.id} onClick={() => setSystemId(sys.id)}
                className={cx('rounded-2xl border p-3 text-left transition', systemId === sys.id ? 'border-brand bg-brand/10' : 'border-line hover:border-brand/40')}>
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate text-sm font-bold text-ink"><span className="inline-flex items-center gap-1.5"><TradeIcon id={sys.icon} size={15} /> {sys.short}</span></p>
                  {sys.id === 'sweets' && <Badge tone="brand">{tt('naya')}</Badge>}
                </div>
                <p className="text-[11px] text-ink3">{sys.blurb}</p>
              </button>
            ))}
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <p className="mb-3 rounded-xl border border-brand/30 bg-brand/5 px-3 py-2 text-[11px] font-semibold text-ink2">
            {tt('Everything here is optional — finish now, or set it up later from Settings anytime.')}
          </p>

          <StepHead icon={<Database size={16} />} title={tt('Data laaiye')} sub={tt('Dukaan bilkul 0 se shuru hogi — chaaho to apni purani file import kar lo')} />
          <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-dashed border-line p-4 hover:border-brand/50">
            <span className="text-xs text-ink2"><Upload size={14} className="mr-1 inline" /> {tt('JSON / CSV file chuniye (products, customers ya poora backup)')}</span>
            <input type="file" accept=".json,.csv,.txt" className="hidden" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
            <span className="btn-soft">{busy === 'file' ? <Spinner /> : tt('Browse')}</span>
          </label>
          <p className="mt-2 text-[11px] text-ink3">{tt('Koi file nahi hai? Koi baat nahi — dukaan khaali shuru hogi, items baad me Inventory se ek-ek karke jod sakte ho. Baad me bhi import kar sakte hain: Settings → JSON tab.')}</p>

          <div className="my-4 border-t border-line" />
          <StepHead icon={<Wallet size={16} />} title={tt('Payment setup')} sub={tt('UPI QR har bill par apne aap aa jaega')} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tt('UPI ID (VPA)')} hint={tt('jaise shop@okhdfcbank')}><Input value={upi.vpa} onChange={(e) => setUpi({ ...upi, vpa: e.target.value })} /></Field>
            <Field label={tt('Payee name')}><Input value={upi.payeeName} onChange={(e) => setUpi({ ...upi, payeeName: e.target.value })} placeholder={shop.shopName} /></Field>
          </div>
          <p className="mt-2 text-[11px] text-ink3">{tt('Skip kar sakte hain — cash/card modes waise hi chalte rahenge.')}</p>

          <div className="my-4 border-t border-line" />
          <StepHead icon={<ShieldCheck size={16} />} title={tt('Security')} sub={tt('Dukaan par app lock rakhna behtar hota hai')} />
          <Toggle checked={lock} onChange={setLock} label={tt('App lock PIN chalu kijiye')} />
          {lock && (
            <Field label={tt('4-6 digit PIN')} className="mt-3">
              <Input inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" />
            </Field>
          )}
          <div className="mt-3 rounded-xl border border-line bg-surface2 p-3 text-[11px] text-ink3">
            <b className="text-ink">{tt('Aapka data kahan rehta hai?')}</b> {tt('Sab kuch is device ke andar (IndexedDB). Cloud sync tab tak band hai jab tak aap khud Cloud screen par apna Firebase/Supabase nahi jodte.')}
          </div>
        </Card>
      )}

      <div className="flex items-center justify-between gap-2">
        <button className="btn-ghost" onClick={back} disabled={step === 0}><ArrowLeft size={15} /> {tt('Back')}</button>
        <div className="flex gap-2">
          <button className="btn-soft" onClick={() => { s.set({ onboarded: true } as any); nav('/'); }}>{tt('Skip setup')}</button>
          {step < STEPS.length - 1
            ? <button className="btn-primary" onClick={() => { if (step === 0 && !shop.shopName.trim()) return toast(tt('Shop ka naam likhiye'), 'err'); if (step === 1) s.applySystem(systemId as any, true); next(); }}>{tt('Next')} <ArrowRight size={15} /></button>
            : <button className="btn-primary" onClick={finish}><Check size={15} /> {tt('Finish setup')}</button>}
        </div>
      </div>

      <p className="pb-6 text-center text-[11px] text-ink3"><Sparkles size={11} className="mr-1 inline" /> {tt('540 features · offline-first · aapka data aapke paas')}</p>
    </div>
  );
}

const StepHead = ({ icon, title, sub }: { icon: any; title: string; sub: string }) => (
  <div className="mb-3 flex items-center gap-2">
    <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand/10 text-brand">{icon}</span>
    <div><p className="text-sm font-bold text-ink">{title}</p><p className="text-[11px] text-ink3">{sub}</p></div>
  </div>
);
