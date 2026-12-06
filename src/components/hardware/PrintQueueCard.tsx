import { useState } from 'react';
import { Printer, RefreshCw, Trash2, Monitor } from 'lucide-react';
import { Card } from '@/components/ui';
import { readPrintQueue, flushPrintQueue, clearPrintQueue } from '@/lib/hardware';
import { isDesktopApp, openDesktopCustomerDisplay } from '@/lib/nativeBridge';
import { toast } from '@/store/ui';
import { useT } from '@/lib/i18n';

/**
 * Offline Print Retry Queue & Desktop 2nd-Display control card.
 * Automatically surfaces queued Bluetooth thermal jobs & desktop hardware controls.
 */
export default function PrintQueueCard() {
  const tt = useT();
  const [jobs, setJobs] = useState(() => readPrintQueue());
  const [busy, setBusy] = useState(false);
  const desktop = isDesktopApp();

  if (!desktop && jobs.length === 0) return null;

  const refresh = () => setJobs(readPrintQueue());

  return (
    <Card className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Printer size={16} className="text-brand" />
          <span className="text-sm font-bold text-ink">{tt('Print queue')}</span>
          {jobs.length > 0 && (
            <span className="rounded-full bg-warn/15 px-2 py-0.5 font-mono text-[11px] font-bold text-warn">
              {jobs.length}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {desktop && (
            <button
              type="button"
              className="btn-soft px-3 py-1.5 text-xs"
              onClick={() => openDesktopCustomerDisplay()}
            >
              <Monitor size={14} /> {tt('Customer Display')}
            </button>
          )}
          {jobs.length > 0 && (
            <>
              <button
                type="button"
                disabled={busy}
                className="btn-primary px-3 py-1.5 text-xs"
                onClick={async () => {
                  setBusy(true);
                  const r = await flushPrintQueue();
                  refresh();
                  setBusy(false);
                  toast(`${r.printed} printed · ${r.remaining} pending`, r.remaining ? 'warn' : 'ok');
                }}
              >
                <RefreshCw size={13} className={busy ? 'animate-spin' : ''} /> {tt('Reprint')}
              </button>
              <button
                type="button"
                className="btn-ghost px-2.5 py-1.5 text-xs text-bad"
                onClick={() => { clearPrintQueue(); refresh(); toast(tt('Cleared')); }}
              >
                <Trash2 size={13} />
              </button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
