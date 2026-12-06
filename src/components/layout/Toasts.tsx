import { CheckCircle2, AlertTriangle, XCircle, Info, Undo2 } from 'lucide-react';
import { useUI } from '@/store/ui';

const icons = { ok: CheckCircle2, err: XCircle, warn: AlertTriangle, info: Info } as const;
const tones = { ok: 'text-ok border-ok/40', err: 'text-bad border-bad/40', warn: 'text-warn border-warn/40', info: 'text-brand border-brand/40' } as const;

export default function Toasts() {
  const { toasts, dismiss } = useUI();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 z-[110] flex flex-col items-center gap-2 px-3 sm:top-auto sm:bottom-6">
      {toasts.map((t) => {
        const Icon = icons[t.kind];
        return (
          <button key={t.id} onClick={() => dismiss(t.id)}
            className={`pointer-events-auto animate-pop flex w-full max-w-sm items-center gap-2.5 rounded-xl border bg-surface/95 px-3.5 py-2.5 text-sm font-semibold text-ink shadow-2xl backdrop-blur ${tones[t.kind]}`}>
            <Icon size={17} className="shrink-0" />
            <span className="flex-1 text-left">{t.msg}</span>
            {t.undo && (
              <span role="button" tabIndex={0}
                onClick={(e) => { e.stopPropagation(); t.undo?.(); dismiss(t.id); }}
                className="shrink-0 rounded-lg border border-line px-2 py-1 text-[11px] font-bold text-brand hover:bg-surface2">
                <Undo2 size={12} className="mr-1 inline" />{t.undoLabel}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
