import { Card, SectionTitle } from '@/components/ui';

import { BrandLogo, TradeIcon } from '@/components/icons';
import { useShop, useSettings } from '@/store/settings';
import { SHOP_PROFILES } from '@/lib/shopProfiles';
import { PROVIDER_GUIDES, TROUBLESHOOTING, guideText } from '@/lib/cloud/guide';
import GuideLangToggle from '@/components/GuideLangToggle';
import TutorialCentre from '@/components/TutorialCentre';
import { useGuideLang } from '@/lib/guideLang';
import { Link, useLocation } from 'react-router-dom';
import { useT, tf } from '@/lib/i18n';

const KEYS = [
  ['Ctrl / ⌘ + K', 'Command palette — jump anywhere, add any product'],
  ['F1 … F4', 'Billing · Inventory · Customers · Reports'],
  ['/', 'Focus the product search on the billing screen'],
  ['F8', 'Open barcode scanner'],
  ['F9', 'Hold the current bill'],
  ['F10', 'Attach a customer'],
  ['Ctrl / ⌘ + Enter', 'Charge the current cart'],
  ['Ctrl / ⌘ + B', 'Quick calculator'],
  ['Esc', 'Close any dialog'],
];

export default function Help() {
  const tt = useT();
  const { profile, terms } = useShop();
  const s = useSettings();
  const [lang] = useGuideLang();
  const loc = useLocation();
  const openTutorial = !!(loc.state as any)?.openTutorial;
  return (
    <div className="space-y-3">
      <TutorialCentre autoOpenFirst={openTutorial} />
      <Card>
        <SectionTitle title={s.shopName} sub={tf('Running as {x}', { x: profile.label })} />
        <p className="text-sm leading-relaxed text-ink2">
          SwiftPOS Pro is a fully offline point-of-sale suite. Everything — {terms.products.toLowerCase()}, {terms.sales.toLowerCase()},
          {' '}{terms.customers.toLowerCase()}, reports — is stored inside your browser, so it keeps working with no internet and no server bill.
          Install it to your home screen for a native, full-screen app.
        </p>
      </Card>

      <Card>
        <SectionTitle title={tt('Keyboard shortcuts')} sub={tt('Desktop power-user flow')} />
        <div className="space-y-1.5">
          {KEYS.map(([k, d]) => (
            <div key={k} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
              <kbd className="shrink-0 rounded-md border border-line bg-surface2 px-2 py-1 font-mono text-[11px] text-brand">{k}</kbd>
              <span className="text-xs text-ink2">{tt(d)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle title={tt('Getting started in 4 steps')} />
        <ol className="space-y-2 text-sm text-ink2">
          <li><b className="text-ink">1. Pick your shop type</b> — Settings → Shop Type. Wording and modules adapt to your trade.</li>
          <li><b className="text-ink">2. Load your catalogue</b> — Settings → JSON Data. Import your own JSON/CSV, or one-tap a bundled demo catalogue.</li>
          <li><b className="text-ink">3. Set store details & tax</b> — Settings → Store and Billing so invoices print correctly.</li>
          <li><b className="text-ink">4. Start billing</b> — press F1, scan or tap items, then Ctrl+Enter to charge.</li>
        </ol>
      </Card>

      <Card>
        <SectionTitle title={tt('Supported business types')} sub={tt('Switch any time — your data stays put')} />
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {SHOP_PROFILES.map((p) => (
            <div key={p.id} className="rounded-xl border border-line p-3">
              <p className="flex items-center gap-2 text-sm font-bold text-ink"><span className="text-brand"><TradeIcon id={p.icon} size={20} /></span> {p.label}</p>
              <p className="text-[11px] text-ink3">{p.blurb}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle title={tt(' Apna Database Jodo — poora tutorial')}
          sub={tt('Database judte hi LIVE screens khulti hain: kitchen screen, mithai/packing counter, badi TV par order status — sab ek saath live')}
          right={<Link to="/cloud" className="btn-primary px-3 py-1.5 text-xs">{tt('Setup Wizard kholo')}</Link>} />
        <p className="text-sm leading-relaxed text-ink2">
          Bina database ke SwiftPOS ek device par poora chalta hai. Database jodne se <b className="text-ink">saare devices ek</b> ho
          jate hain — billing counter par kata bill cook ki screen par usi pal, mithai counter par pack hone ko, aur TV par
          "Ban raha hai → Taiyaar hai → Pack ho gaya" live. Provider koi bhi chuno — neeche har ek ke poore steps hain.
          MySQL/PostgreSQL seedha browser se nahi judta; unke liye "Custom REST" bridge lagta hai (repo me ready code: docs/bridge/).
        </p>
        <div className="mt-3 flex justify-end"><GuideLangToggle /></div>
        <div className="mt-3 space-y-3">
          {PROVIDER_GUIDES.map((g) => {
            const gt = guideText(g, lang);
            return (
              <details key={g.id} className="rounded-xl border border-line p-3">
                <summary className="cursor-pointer text-sm font-bold text-ink">
                  {gt.title} <span className="ml-1 text-[11px] font-normal text-ink3"> {g.time} · {g.cost} · {gt.realtime}</span>
                </summary>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-ink2">
                  {gt.steps.map((st, i) => <li key={i}>{st}</li>)}
                </ol>
                <p className="mt-2 text-xs text-ink3"> {gt.after}</p>
              </details>
            );
          })}
        </div>
        <p className="mt-3 text-[13px] font-bold text-ink">{tt('Live screens kaise kaam karti hain?')}</p>
        <ol className="list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-ink2">
          <li>Har device par Cloud page → Live Screens tab me apna <b className="text-ink">role</b> chuno (Billing / Kitchen / Counter / TV Board / Worker) aur counter device par apna <b className="text-ink">station</b>.</li>
          <li>Product par station likho (Inventory → product → Live station) ya Category → Station mapping bharo — order ki har line apne station jati hai.</li>
          <li>Billing par bill bante hi order saari screens par. Kitchen wala "Shuru karo → Taiyaar → Pack" dabata hai, TV par number column badalta hai, billing par status chips wapas dikhte hain.</li>
          <li>Sirf Supabase par ye pal-bhar me (realtime) hota hai; baaki providers par screens har 3 second me khud refresh hoti hain.</li>
        </ol>
        <p className="mt-3 text-[13px] font-bold text-ink">{tt('Aam galtiyaan aur ilaaj')}</p>
        <div className="mt-1 space-y-1.5">
          {TROUBLESHOOTING.map((t) => (
            <div key={t.problem} className="rounded-lg border border-line px-3 py-2 text-[12px]">
              <b className="text-ink">{t.problem}</b>
              <p className="text-ink2">{t.fix}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle title={tt('Your data')} />
        <p className="text-sm text-ink2">
          Stored locally with IndexedDB. Take regular backups from Settings → Backup (a single JSON file that restores everything),
          and export CSVs from any list for your accountant.
        </p>
      </Card>
    </div>
  );
}
