import { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, CloudOff, Download } from 'lucide-react';
import { Card, SectionTitle } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { checkForUpdate, applyUpdate, hasUpdate, onPwaChange, type UpdateCheckResult } from '@/lib/pwa';
import { BUILD_ID, APP_VERSION } from '@/lib/version';

/**
 * Settings → About ka update card — "Update check karo" button.
 * Teen saaf jawab: sabse naya version / naya update mila (→ "Abhi
 * update karo") / internet nahi. Cookies ya site data clear karne
 * ki kabhi zaroorat nahi — service worker sirf program files
 * badalta hai, dukaan ka data (IndexedDB) waisa ka waisa rehta hai.
 */
export default function UpdateCard() {
  const tt = useT();
  const [state, setState] = useState<'idle' | 'checking' | UpdateCheckResult>('idle');
  const [ready, setReady] = useState(hasUpdate());

  useEffect(() => {
    const off = onPwaChange(() => setReady(hasUpdate()));
    return () => { off(); };
  }, []);

  const check = async () => {
    setState('checking');
    const r = await checkForUpdate();
    setReady(hasUpdate());
    setState(r);
  };

  return (
    <Card className="space-y-3">
      <SectionTitle title={tt('App update')} sub={tt('New features and fixes — without clearing any data')} right={<RefreshCw size={16} className="text-ink3" />} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="rounded-xl border border-line bg-surface2/50 px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-ink3">{tt('Current build')}</p>
          <p className="font-mono text-sm font-bold text-ink">Build: {BUILD_ID} · v{APP_VERSION}</p>
        </div>
        {ready ? (
          <button className="btn-primary" onClick={applyUpdate}><Download size={15} /> {tt('Update now')}</button>
        ) : (
          <button className="btn-primary" onClick={check} disabled={state === 'checking'}>
            <RefreshCw size={15} className={state === 'checking' ? 'animate-spin' : ''} />
            {state === 'checking' ? tt('Checking…') : tt('Check for update')}
          </button>
        )}
      </div>
      {ready || state === 'update' ? (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ok"><Download size={13} /> {tt('A new update is ready — tap Update now. Your shop data will stay exactly as it is.')}</p>
      ) : state === 'latest' ? (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ok"><CheckCircle2 size={13} /> {tt('You are on the latest version')}</p>
      ) : state === 'offline' ? (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-warn"><CloudOff size={13} /> {tt('No internet — try again later')}</p>
      ) : state === 'unsupported' ? (
        <p className="text-xs text-ink3">{tt('Update check is not available in this browser.')}</p>
      ) : (
        <p className="text-xs text-ink3">{tt('Updates only replace the app files. Your items, bills and settings are never touched — no need to clear cookies or site data.')}</p>
      )}
    </Card>
  );
}
