import { useMemo, useState } from 'react';

import { BrandLogo } from '@/components/icons';
import { CheckCircle2, XCircle, Plug, Unplug, ChevronRight, ExternalLink, Copy, ShieldCheck, Clock3, Wallet, Sparkles, Loader2, Lock, Wrench } from 'lucide-react';
import { supabaseSqlWithToken } from '@/lib/cloud/providers';
import { useCloud } from '@/store/cloud';
import { Card, SectionTitle, Badge, Modal, Toggle, Input } from '@/components/ui';
import { INTEGRATIONS, MODE_LABEL, integrationState, disconnectIntegration, setIntegrationToggle, prepareIntegrationConfig, validateIntegrationConfig, recordIntegrationTest, isFieldRequired, type IntegrationDef } from '@/lib/integrations';
import { SHEETS_SCRIPT, GCAL_SCRIPT } from '@/lib/integrations';
import { lt, TEST_EXPLAIN, useGuideLang } from '@/lib/guideLang';
import GuideLangToggle from '@/components/GuideLangToggle';
import { useSettings } from '@/store/settings';
import { useT } from '@/lib/i18n';
import { copyWithToast } from '@/lib/clipboard';
import { useSession } from '@/store/session';
import { permsFor } from '@/lib/roles';
import { toast } from '@/store/ui';
import { driveConnect, driveUploadBackup, driveListBackups, driveRestore, type DriveFile } from '@/lib/drive';

const CATS: IntegrationDef['category'][] = ['Payments', 'Messaging', 'Alerts', 'Database', 'Data & AI', 'Business'];

export default function IntegrationsTab() {
  const tt = useT();
  const integrations = useSettings((s) => s.integrations);
  const role = useSession((s) => s.staff?.role);
  const [openId, setOpenId] = useState<string | null>(null);
  const [lang] = useGuideLang();
  const def = openId ? INTEGRATIONS.find((d) => d.id === openId) : null;

  if (role && !permsFor(role).integrations) {
    return <Card><div className="flex items-center gap-3 py-6 text-ink2"><Lock className="text-warn" /> Integrations sirf Malik (Owner) jod sakta hai. Apne role se ye hissa band hai.</div></Card>;
  }

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-base font-bold">Integrations — jo chahiye, sirf wahi jodo</div>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-ink2">
              Har service <b className="text-ink">optional</b> hai. Jab tak aap kisi ko jodkar Test pass nahi karte, uske features
              app me <b className="text-ink">kahin nahi dikhte</b>. Jodte hi wo apni asal jagah (bill, reminders, reports) par khul jate hain.
              Saari keys sirf <b className="text-ink">isi device</b> par rehti hain — backup me bhi by-default nahi jati.
            </p>
          </div>
          <GuideLangToggle />
        </div>
      </Card>

      {CATS.map((cat) => (
        <div key={cat}>
          <SectionTitle title={tt(cat)} />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {INTEGRATIONS.filter((d) => d.category === cat).map((d) => {
              const st = integrationState(integrations, d.id);
              return (
                <button key={d.id} onClick={() => setOpenId(d.id)}
                  className="group rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-glow">
                  <div className="flex items-start gap-3">
                    <BrandLogo brand={d.brand} size={48} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-bold">{d.name}</span>
                        {st.connected
                          ? <Badge tone="ok">{tt('Connected ✓')}</Badge>
                          : (st.testedAt && st.lastOk === false && st.lastCode === 'SETUP')
                            ? <Badge tone="warn">Setup baki hai</Badge>
                            : (st.testedAt && st.lastOk === false && st.lastCode === 'WRITE_BLOCKED')
                              ? <Badge tone="warn">Likhna band hai — SQL baki</Badge>
                            : (st.testedAt && st.lastOk === false)
                              ? <Badge tone="bad">Error — test fail</Badge>
                              : <Badge tone="muted">{tt('Not connected')}</Badge>}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink2">{lt(d.tagline, lang)}</p>
                      {st.testedAt > 0 && <p className="mt-1 text-[11px] font-medium text-ink3">Aakhri test: {new Date(st.testedAt).toLocaleString('en-IN')} · {st.lastOk ? 'Pass' : 'Fail'}</p>}
                    </div>
                    <ChevronRight size={16} className="mt-1 shrink-0 text-ink3 transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-ink3">
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface2 px-2 py-1"><Clock3 size={11} /> {d.timeLabel}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface2 px-2 py-1"><Wallet size={11} /> {d.costLabel}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface2 px-2 py-1">{lt(MODE_LABEL[d.mode], lang)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {def && <Wizard def={def} onClose={() => setOpenId(null)} />}
    </div>
  );
}


function testHint(def: IntegrationDef): string {
  if (def.id === 'ntfy') return 'Test dabate hi isi topic par ASAL notification jayega. Safalta tabhi milegi jab ntfy khud message ki ID ke saath pushti karega.';
  if (['telegram', 'discord', 'slack'].includes(def.id)) return 'Test dabate hi wahan ASAL test message jayega — phone/channel me aaya, tabhi Connected banega.';
  if (def.id === 'webhook') return 'Test dabate hi aapke URL par ASAL test event (POST) jayega.';
  if (def.id === 'sheets' || def.id === 'gcal') return 'Test aapke Google script ko asal ping bhejega — koi data nahi badlega.';
  if (def.category === 'Database') return 'Test asal database par padhne ke saath ek chhoti si probe-row likh kar turant mita kar bhi parkhega — aapka asal data bilkul nahi chhedega. Isiliye "Connected" ka matlab hai: padhna + likhna dono asal me chal raha hai (sirf padhna pass ho aur likhna band ho, to Test wahi ruk kar ilaaj bata dega).';
  if (def.mode === 'bridge') return 'Test aapke bridge ke /ping ko asal call karega.';
  if (def.id === 'custompay') return 'Test provider se ₹1 ka ASAL test payment link banakar dekhega — jawab me link mila, tabhi Connected banega. Koi paisa nahi katega.';
  if (def.id === 'sms') return 'Test MSG91 account ka balance padhega — koi SMS nahi jayega.';
  if (def.id === 'laaffic') return 'Test dabate hi Test Number par ASAL SMS jayega (Laaffic docs wala sendSms API). SMS aaya aur Laaffic ne msgId diya, tabhi Connected banega — galat key par Laaffic ki asal wajah shabdon me dikhegi.';
  if (def.id === 'shiprocket') return 'Test aapke Shiprocket account me asal login karke dekhega.';
  if (def.id === 'gsp') return 'Test GSP ke API address ko jaanchega. Antim pushti pehle asal B2B bill ka IRN bane par hi hoti hai.';
  if (def.category === 'Payments') return 'Test sirf keys se account ki read-only jaanch karega — koi paisa nahi katega aur customer ko koi link nahi jayega.';
  if (def.id === 'gdrive') return 'Test Google account ki jaankari padhega — pehle neeche Google se jodna zaroori hai.';
  return 'Test is service ko ASAL chhoti si call karke dekhega — nakli pass nahi milega.';
}

/* ------------------------------------------------------------ 3-step wizard */
function Wizard({ def, onClose }: { def: IntegrationDef; onClose: () => void }) {
  const [lang] = useGuideLang();
  const tt = useT();
  const saved = useSettings((s) => s.integrations?.[def.id]);
  const [step, setStep] = useState(saved?.connected ? 3 : 1);
  const [cfg, setCfg] = useState<Record<string, string>>(() => prepareIntegrationConfig(def, saved?.cfg || {}));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; code?: string } | null>(null);
  const [applied, setApplied] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [dirty, setDirty] = useState(false);
  const preparedCfg = useMemo(() => prepareIntegrationConfig(def, cfg), [cfg, def]);
  const validation = useMemo(() => validateIntegrationConfig(def, preparedCfg), [def, preparedCfg]);
  const errors = useMemo(() => {
    const e: Record<string, string | null> = { ...validation.errors };
    if (attempted) for (const f of def.fields) {
      if (isFieldRequired(def, f) && !String(preparedCfg[f.key] || '').trim()) e[f.key] = 'Ye bharna zaroori hai';
    }
    return e;
  }, [attempted, def, preparedCfg, validation]);
  const hasError = validation.missing.length > 0 || Object.values(errors).some(Boolean);
  const updateCfg = (next: Record<string, string>) => { setCfg(next); setDirty(true); setResult(null); setApplied(''); };

  const runTest = async () => {
    const prepared = prepareIntegrationConfig(def, cfg);
    setCfg(prepared); setAttempted(true); setResult(null); setApplied('');
    const v = validateIntegrationConfig(def, prepared);
    if (v.missing.length || Object.keys(v.errors).length) {
      const firstError = Object.values(v.errors)[0];
      const r = { ok: false, code: 'CONFIG' as const, message: v.missing.length ? `Ye bharna baki hai: ${v.missing.join(', ')}` : (firstError || 'Details sahi nahi hain') };
      recordIntegrationTest(def.id, prepared, r); setResult(r); setDirty(false);
      return;
    }
    setBusy(true);
    try {
      const r = await def.test(prepared);
      const finalCfg = r.extraCfg ? { ...prepared, ...r.extraCfg } : prepared;
      let applyMsg = '';
      if (r.ok && def.apply) { try { applyMsg = def.apply(finalCfg); } catch { applyMsg = ''; } }
      recordIntegrationTest(def.id, finalCfg, r);
      setResult(r); setApplied(applyMsg); setDirty(false);
      if (r.ok) toast(`${def.name} jud gaya`);
    } catch {
      const r = { ok: false, code: 'NETWORK' as const, message: 'Test ke dauran server se saaf jawab nahi mila. Internet aur bhari hui details dobara check karke phir Test dabao.' };
      recordIntegrationTest(def.id, prepared, r); setResult(r); setDirty(false);
    } finally { setBusy(false); }
  };

  const script = def.id === 'sheets' ? SHEETS_SCRIPT : def.id === 'gcal' ? GCAL_SCRIPT : null;
  const dots = [1, 2, 3];
  // SETUP haalat = galti nahi: URL/key sahi, sirf ek baar ka setup baki
  // (jaise Supabase table banana). Ye laal error nahi, setup card hai.
  // WRITE_BLOCKED bhi waisi hi haalat hai: padhna chal raha hai par
  // likhne ki ijazat (RLS policy) baki hai — ilaaj wahi Repair SQL hai,
  // isliye teeno par wahi amber ilaaj-card dikhta hai.
  const isSetup = !!result && !result.ok && (result.code === 'SETUP' || result.code === 'WRITE_BLOCKED' || result.code === 'SCHEMA');
  const isWriteBlocked = !!result && !result.ok && result.code === 'WRITE_BLOCKED';
  const shopToken = useCloud((x) => x.cfg.shopToken);
  const screenToken = useCloud((x) => x.cfg.screenToken);
  const supabaseSteps = [
    lt({ hi: 'Supabase खोलो — supabase.com पर अपने project में जाओ', hinglish: 'Supabase kholo — supabase.com par apne project me jao', en: 'Open Supabase — go to your project on supabase.com' }, lang),
    lt({ hi: 'Cloud page par dukaan ka gupt shop-token banao — SQL me wahi token set hoga (data ki suraksha isi se hai)', hinglish: 'Cloud page par dukaan ka gupt shop-token banao — SQL me wahi token set hoga (data ki suraksha isi se hai)', en: 'Create the shop secret token on the Cloud page — the SQL sets that same token (this is what protects the data)' }, lang),
    lt({ hi: 'बाएँ मेनू में SQL Editor खोलो → New query दबाओ', hinglish: 'Baayein menu me SQL Editor kholo → New query dabao', en: 'In the left menu, open SQL Editor → press New query' }, lang),
    lt({ hi: 'नीचे दिया पूरा SQL paste करो → Run दबाओ ("Success" आना चाहिए)', hinglish: 'Neeche diya pura SQL paste karo → Run dabao ("Success" aana chahiye)', en: 'Paste the full SQL below → press Run (you should see "Success")' }, lang),
    lt({ hi: 'यहाँ वापस आकर नीचे "फिर से test करो" दबाओ', hinglish: 'Yahan wapas aakar neeche "Phir se test karo" dabao', en: 'Come back here and press "Test again" below' }, lang),
  ];

  return (
    <Modal open onClose={onClose} title={def.name} wide
      footer={<div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] text-ink3"><ShieldCheck size={13} /> Keys sirf isi device par rehti hain</span>
        <div className="flex gap-2">
          {step > 1 && <button className="btn-soft min-h-[48px] px-5" onClick={() => setStep(step - 1)}>Peeche</button>}
          {step < 3 && <button className="btn-primary min-h-[48px] px-6 text-sm" onClick={() => { if (step === 2 && hasError) { setAttempted(true); return; } setStep(step + 1); }}>{step === 1 ? 'Samajh gaya — aage' : 'Ab Test karo →'}</button>}
        </div>
      </div>}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {dots.map((d) => (
              <span key={d} className={`h-2.5 rounded-full transition-all duration-300 ${step === d ? 'w-8 bg-brand' : step > d ? 'w-2.5 bg-ok' : 'w-2.5 bg-surface3'}`} />
            ))}
            <span className="ml-1 text-xs font-semibold text-ink2">
              {step === 1 ? lt({ hi: 'चरण 1 — खाता / Key लाओ', hinglish: 'Step 1 — Account / Key lao', en: 'Step 1 — Get the account / key' }, lang)
                : step === 2 ? lt({ hi: 'चरण 2 — यहाँ paste करो', hinglish: 'Step 2 — Yahan paste karo', en: 'Step 2 — Paste it here' }, lang)
                : lt({ hi: 'चरण 3 — Test करो', hinglish: 'Step 3 — Test karo', en: 'Step 3 — Test it' }, lang)}
            </span>
          </div>
          <GuideLangToggle />
        </div>

        {step === 1 && (
          <div className="animate-[fadein_.25s_ease] space-y-3">
            <p className="text-sm leading-relaxed text-ink2">{lt(def.tagline, lang)}</p>
            <ol className="space-y-3">
              {def.setupSteps.map((st, i) => (
                <li key={i} className="flex gap-3 rounded-xl border border-line bg-surface2 p-3.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand font-bold text-black">{i + 1}</span>
                  <span className="text-sm leading-relaxed">{lt(st, lang)}</span>
                </li>
              ))}
            </ol>
            {def.dashboardUrl && (
              <a href={def.dashboardUrl} target="_blank" rel="noreferrer" className="btn-primary min-h-[52px] w-full text-sm">
                <ExternalLink size={17} /> {def.dashboardLabel || def.name} {lt({ hi: 'खोलो', hinglish: 'kholo', en: '— open it' }, lang)}
              </a>
            )}
            {script && (
              <div className="rounded-xl border border-line bg-surface2 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold">Ready code — Google me paste karne ke liye</span>
                  <button className="btn-soft px-2.5 py-1.5 text-xs" onClick={() => { void copyWithToast(script, 'Code copy ho gaya'); }}><Copy size={13} /> {tt('Copy')}</button>
                </div>
                <pre className="max-h-44 overflow-auto whitespace-pre-wrap rounded-lg bg-scrim/40 p-3 font-mono text-[10.5px] leading-relaxed text-ink2">{script}</pre>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="animate-[fadein_.25s_ease] space-y-3.5">
            {def.fields.map((f) => (
              <div key={f.key}>
                <label className="mb-1.5 block text-sm font-semibold">{f.label}{isFieldRequired(def, f) && <span className="text-bad"> *</span>}</label>
                {f.options ? (
                  <select className="input min-h-[52px] w-full text-base" value={cfg[f.key] || f.options[0].value} onChange={(e) => updateCfg({ ...cfg, [f.key]: e.target.value })}>
                    {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : (
                  <Input type={f.secret ? 'password' : 'text'} autoComplete="off"
                    className="min-h-[52px] text-base"
                    placeholder={f.placeholder || f.label}
                    value={cfg[f.key] || ''}
                    onChange={(e) => updateCfg({ ...cfg, [f.key]: e.target.value })} />
                )}
                {f.help && !errors[f.key] && <p className="mt-1 text-xs text-ink3">{lt(f.help, lang)}</p>}
                {errors[f.key] && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-bad"><XCircle size={13} /> {errors[f.key]}</p>}
                {!errors[f.key] && cfg[f.key] && f.validate && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-ok"><CheckCircle2 size={13} /> Format theek lag raha hai</p>}
              </div>
            ))}
            {validation.missing.length > 0 && (
              <p className="rounded-xl border border-warn/40 bg-warn/10 p-3 text-xs font-semibold text-warn">Ye bharna baki hai: {validation.missing.join(', ')}</p>
            )}
            {def.id === 'ntfy' && preparedCfg.topic && (
              <p className="rounded-xl border border-line bg-surface2 p-3 text-xs leading-relaxed text-ink2">
                Test alert is address par jayega: <b className="break-all text-ink">{preparedCfg.server}/{preparedCfg.topic}</b><br />
                Phone ke ntfy app me bilkul yahi topic subscribe hona chahiye — ek akshar ka farak bhi dusra topic bana deta hai.
              </p>
            )}
            <p className="rounded-xl bg-surface2 p-3 text-xs leading-relaxed text-ink3">
              Jo cheez yahan bharoge wo sirf isi phone/computer me save hogi — koi server par nahi jati, hum bhi nahi dekh sakte.
            </p>
          </div>
        )}

        {step === 3 && (
          <div className="animate-[fadein_.25s_ease] space-y-3">
            <p className="rounded-xl border border-line bg-surface2 p-3 text-xs leading-relaxed text-ink2">{testHint(def)}</p>
            {dirty && <p className="rounded-xl border border-warn/40 bg-warn/10 p-3 text-xs font-semibold text-warn">Details badle hain — nayi details par abhi test nahi hua hai. Test dabane par hi nayi haalat save hogi.</p>}
            {!result && saved?.testedAt ? <p className="text-xs text-ink3">Aakhri test: {new Date(saved.testedAt).toLocaleString('en-IN')} · {saved.lastOk ? 'Pass' : saved.lastCode === 'SETUP' ? 'Setup baki hai' : saved.lastCode === 'WRITE_BLOCKED' ? 'Likhna band hai' : 'Fail'}{saved.lastMsg ? ` — ${saved.lastMsg}` : ''}</p> : null}
            {!result && !(saved?.connected && !dirty) && (
              <button className="btn-primary min-h-[56px] w-full text-base" disabled={busy} onClick={runTest}>
                {busy ? <Loader2 className="animate-spin" size={19} /> : <Plug size={19} />} {busy ? 'Test ho raha hai…' : 'Test Connection — bada button'}
              </button>
            )}
            {isSetup && result && (
              <div className="rounded-2xl border border-warn/50 bg-warn/10 p-4">
                <div className="flex items-start gap-3">
                  <Wrench className="mt-0.5 shrink-0 text-warn" size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">{isWriteBlocked
                      ? lt({ hi: 'पढ़ना चल रहा है, लिखना बंद है — Repair SQL चलाओ', hinglish: 'Padhna chal raha hai, likhna band hai — Repair SQL chalao', en: 'Reading works, writing is blocked — run the Repair SQL' }, lang)
                      : lt({ hi: 'एक कदम बाकी है — setup पूरा करो', hinglish: 'Ek kadam baki hai — setup pura karo', en: 'One step left — finish the setup' }, lang)}</div>
                    <p className="mt-0.5 text-sm text-ink2">{result.message}</p>
                    {TEST_EXPLAIN[result.code!] && <p className="mt-1.5 text-sm">{lt(TEST_EXPLAIN[result.code!], lang)}</p>}
                  </div>
                </div>
                {def.id === 'db-supabase' ? (
                  <div className="mt-3 space-y-3">
                    <ol className="space-y-2">
                      {supabaseSteps.map((st, i) => (
                        <li key={i} className="flex gap-2.5 text-sm leading-relaxed">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-warn/25 text-xs font-bold">{i + 1}</span>
                          <span>{st}</span>
                        </li>
                      ))}
                    </ol>
                    <div className="rounded-xl border border-line bg-surface2 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{lt({ hi: 'पूरा SQL — एक paste में चलेगा', hinglish: 'Pura SQL — ek paste me chalega', en: 'The full SQL — runs in one paste' }, lang)}</span>
                        <button className="btn-soft px-2.5 py-1.5 text-xs" onClick={() => { void copyWithToast(supabaseSqlWithToken(shopToken, screenToken), 'SQL copy ho gaya'); }}><Copy size={13} /> {tt('Copy')}</button>
                      </div>
                      <pre className="max-h-44 overflow-auto whitespace-pre-wrap rounded-lg bg-scrim/40 p-3 font-mono text-[10.5px] leading-relaxed text-ink2">{supabaseSqlWithToken(shopToken, screenToken)}</pre>
                    </div>
                  </div>
                ) : def.category === 'Database' ? (
                  <ol className="mt-3 space-y-2">
                    {def.setupSteps.map((st, i) => (
                      <li key={i} className="flex gap-2.5 text-sm leading-relaxed">
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-warn/25 text-xs font-bold">{i + 1}</span>
                        <span>{lt(st, lang)}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn-primary min-h-[52px] flex-1 text-sm" disabled={busy} onClick={runTest}>
                    {busy ? <Loader2 className="animate-spin" size={17} /> : <Plug size={17} />} {lt({ hi: 'फिर से test करो', hinglish: 'Phir se test karo', en: 'Test again' }, lang)}
                  </button>
                  <button className="btn-soft min-h-[52px]" onClick={() => setStep(2)}>{lt({ hi: 'Keys देखो', hinglish: 'Keys dekho', en: 'Check keys' }, lang)}</button>
                </div>
              </div>
            )}
            {!isSetup && (result || (saved?.connected && !dirty)) && (
              <div className={`rounded-2xl border p-4 ${(result ? result.ok : (saved?.connected && !dirty)) ? 'border-ok/40 bg-ok/10' : 'border-bad/40 bg-bad/10'}`}>
                <div className="flex items-start gap-3">
                  {(result ? result.ok : (saved?.connected && !dirty)) ? <CheckCircle2 className="mt-0.5 shrink-0 text-ok" size={26} /> : <XCircle className="mt-0.5 shrink-0 text-bad" size={26} />}
                  <div>
                    <div className="font-bold">{(result ? result.ok : (saved?.connected && !dirty)) ? 'Ho gaya! Jud gaya' : 'Abhi nahi juda'}</div>
                    <p className="mt-0.5 text-sm text-ink2">{result?.message || saved?.lastMsg}</p>
                    {!result?.ok && result?.code && TEST_EXPLAIN[result.code] && <p className="mt-1.5 text-sm">{lt(TEST_EXPLAIN[result.code], lang)}</p>}
                    {applied && <p className="mt-1.5 text-sm text-ok">{applied}</p>}
                  </div>
                </div>
              </div>
            )}
            {(result ? result.ok : (saved?.connected && !dirty)) && (
              <>
                <div className="rounded-xl border border-line bg-surface2 p-3.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink3"><Sparkles size={13} /> Ab ye features khul gaye</div>
                  <ul className="space-y-1">
                    {def.unlocks.map((u, i) => <li key={i} className="flex gap-2 text-sm"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-ok" /> {lt(u, lang)}</li>)}
                  </ul>
                </div>
                {def.toggles?.map((t) => (
                  <Toggle key={t.key} label={lt(t.label, lang)} hint={t.hint ? lt(t.hint, lang) : undefined}
                    checked={saved?.toggles?.[t.key] ?? t.def}
                    onChange={(v) => setIntegrationToggle(def.id, t.key, v)} />
                ))}
                {def.id === 'gdrive' && <DrivePanel />}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button className="btn-soft min-h-[48px]" disabled={busy} onClick={runTest}>{busy ? <Loader2 className="animate-spin" size={16} /> : <Plug size={16} />} Dobara Test</button>
                  <button className="btn-soft min-h-[48px]" onClick={() => setStep(2)}>Keys badlo</button>
                  <button className="btn-soft min-h-[48px] text-bad" onClick={() => { disconnectIntegration(def.id); toast('Disconnect ho gaya — features band'); onClose(); }}><Unplug size={16} /> {tt('Disconnect')}</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------- Drive extras */
function DrivePanel() {
  const tt = useT();
  const [files, setFiles] = useState<DriveFile[] | null>(null);
  const [busy, setBusy] = useState('');
  return (
    <div className="space-y-2 rounded-xl border border-line bg-surface2 p-3.5">
      <div className="text-xs font-bold uppercase tracking-wide text-ink3">{tt('Google Drive Backup')}</div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary min-h-[44px]" disabled={!!busy} onClick={async () => { setBusy('c'); const r = await driveConnect(); toast(r.message, r.ok ? 'ok' : 'warn'); setBusy(''); }}>Google से जोड़ो / Token taza karo</button>
        <button className="btn-soft min-h-[44px]" disabled={!!busy} onClick={async () => { setBusy('u'); const r = await driveUploadBackup(); toast(r.message, r.ok ? 'ok' : 'err'); setBusy(''); }}>Abhi Drive par backup bhejo</button>
        <button className="btn-soft min-h-[44px]" disabled={!!busy} onClick={async () => { setBusy('l'); const r = await driveListBackups(); if (r.ok) setFiles(r.files); else toast(r.message, 'err'); setBusy(''); }}>Purane backups dekho</button>
      </div>
      {busy && <p className="flex items-center gap-2 text-xs text-ink2"><Loader2 className="animate-spin" size={13} /> Ho raha hai…</p>}
      {files && (files.length === 0
        ? <p className="text-xs text-ink3">Drive par abhi koi backup nahi hai.</p>
        : <ul className="space-y-1.5">{files.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-xs">
            <span>{f.name}<span className="block text-ink3">{new Date(f.createdTime).toLocaleString('en-IN')}</span></span>
            <button className="btn-soft px-2.5 py-1.5" onClick={async () => { const r = await driveRestore(f.id); toast(r.message, r.ok ? 'ok' : 'err'); }}>{tt('Restore')}</button>
          </li>))}</ul>)}
      <p className="text-[11px] leading-relaxed text-ink3">Sach: Google ka token ~1 ghante me expire hota hai — backup fail ho to "Google से जोड़ो" phir dabana hoga. Manual download wala backup hamesha Backup tab me hai.</p>
    </div>
  );
}
