import { ORDER_STAGE_KEYS, type OrderStage } from '@/lib/rms';
import { t as tt } from '@/lib/i18n';

/** Order ki pragati — EK hi strip har screen par (kitchen/counter/floor/guest).
 * stage: 0 mila → 1 KOT → 2 ban raha → 3 taiyaar → 4 serve → 5 bill. */
export default function OrderProgress({ stage, compact = false }: { stage: OrderStage; compact?: boolean }) {
  return (
    <div className="flex items-start gap-0" role="list" aria-label="Order progress">
      {ORDER_STAGE_KEYS.map((key, i) => {
        const done = i < stage; const active = i === stage; const last = i === ORDER_STAGE_KEYS.length - 1;
        return (
          <div key={key} className="flex items-start flex-1 last:flex-none" role="listitem">
            <div className="flex flex-col items-center gap-1 min-w-0">
              <span className={`rounded-full border-2 flex items-center justify-center font-bold ${compact ? 'w-5 h-5 text-[9px]' : 'w-7 h-7 text-[11px]'} ${done || active ? 'bg-brand text-black/75 border-brand' : 'border-line text-muted bg-surface'}`}>
                {done ? '✓' : i + 1}
              </span>
              {!compact && <span className={`text-[9px] leading-tight text-center max-w-[64px] ${active ? 'text-ink font-bold' : done ? 'text-ink/70' : 'text-muted'}`}>{tt(key)}</span>}
            </div>
            {!last && <span className={`flex-1 h-0.5 mt-3 mx-1 rounded ${i < stage ? 'bg-brand' : 'bg-line'}`} />}
          </div>
        );
      })}
    </div>
  );
}
