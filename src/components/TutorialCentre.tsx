import { useEffect, useState } from 'react';

import { TutorialIcon } from '@/components/icons';
import { Card, SectionTitle, Modal } from '@/components/ui';
import GuideLangToggle from '@/components/GuideLangToggle';
import { useGuideLang, lt } from '@/lib/guideLang';
import { TUTORIAL_TOPICS, type TutorialTopic } from '@/lib/tutorial';
import { GraduationCap, ChevronLeft, ChevronRight, X, Lightbulb, ListOrdered } from 'lucide-react';
import { cx } from '@/lib/format';

/**
 * TUTORIAL CENTRE — har module/feature ka apna topic: kya hai, kaise karte
 * hain (numbered steps), ek tip. Topic khulne par guided pager chalta hai —
 * steps ek-ek karke Aage/Peeche se badhte hain, bilkul naya user haath
 * pakad kar seekh sakta hai. Neeche saare steps ek saath dekhne ka raasta bhi hai.
 * (Screen par ungli rakhkar ghumane wala spotlight-tour NAHI hai — ye
 * pager + centre hai.)
 */
export default function TutorialCentre({ autoOpenFirst = false }: { autoOpenFirst?: boolean }) {
  const [lang] = useGuideLang();
  const [topic, setTopic] = useState<TutorialTopic | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (autoOpenFirst && TUTORIAL_TOPICS.length) { setTopic(TUTORIAL_TOPICS[0]); setStepIdx(0); setShowAll(false); }
  }, [autoOpenFirst]);

  const open = (t: TutorialTopic) => { setTopic(t); setStepIdx(0); setShowAll(false); };
  const total = topic?.steps.length ?? 0;

  return (
    <Card>
      <SectionTitle
        title=" Tutorial Centre — har cheez step-by-step"
        sub={`${TUTORIAL_TOPICS.length} topics — har feature ka kya, kaise aur ek kaam ki tip`}
        right={<GraduationCap className="text-brand" size={20} />}
      />
      <div className="mb-3 flex justify-end"><GuideLangToggle /></div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {TUTORIAL_TOPICS.map((t) => (
          <button key={t.id} onClick={() => open(t)}
            className="rounded-xl border border-line p-3 text-left transition hover:border-brand/50 hover:bg-brand/5">
            <p className="flex items-center gap-1.5 text-sm font-bold text-ink"><TutorialIcon icon={t.icon} /> {lt(t.title, lang)}</p>
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink3">{lt(t.what, lang)}</p>
            <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-brand">{t.steps.length} steps →</p>
          </button>
        ))}
      </div>

      <Modal open={!!topic} onClose={() => setTopic(null)} title={topic ? lt(topic.title, lang) : ''} wide
        footer={topic ? (
          <div className="flex items-center gap-2">
            <button className="btn-ghost" disabled={stepIdx === 0} onClick={() => setStepIdx((i) => Math.max(0, i - 1))}>
              <ChevronLeft size={15} /> {lt({ hi: 'Peeche', hinglish: 'Peeche', en: 'Back' }, lang)}
            </button>
            <p className="flex-1 text-center text-[11px] font-semibold text-ink3">
              {lt({ hi: 'Kadam', hinglish: 'Step', en: 'Step' }, lang)} {stepIdx + 1} / {total}
            </p>
            {stepIdx < total - 1
              ? <button className="btn-primary" onClick={() => setStepIdx((i) => Math.min(total - 1, i + 1))}>
                  {lt({ hi: 'Aage', hinglish: 'Aage', en: 'Next' }, lang)} <ChevronRight size={15} />
                </button>
              : <button className="btn-primary" onClick={() => setTopic(null)}>
                  <X size={15} /> {lt({ hi: 'Khatm', hinglish: 'Khatm', en: 'Done' }, lang)}
                </button>}
          </div>
        ) : undefined}>
        {topic && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-ink2">{lt(topic.what, lang)}</p>
            <div className="flex gap-1">
              {topic.steps.map((_, i) => (
                <button key={i} aria-label={`Step ${i + 1}`} onClick={() => setStepIdx(i)}
                  className={cx('h-1.5 flex-1 rounded-full transition', i <= stepIdx ? 'bg-brand' : 'bg-surface2')} />
              ))}
            </div>
            <div className="rounded-2xl border border-brand/30 bg-brand/5 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
                {lt({ hi: 'Kadam', hinglish: 'Step', en: 'Step' }, lang)} {stepIdx + 1}
              </p>
              <p className="mt-1 text-base font-semibold leading-relaxed text-ink">{lt(topic.steps[stepIdx], lang)}</p>
            </div>
            <button className="btn-ghost text-xs" onClick={() => setShowAll((v) => !v)}>
              <ListOrdered size={14} /> {showAll
                ? lt({ hi: 'Saare steps chhupao', hinglish: 'Saare steps chhupao', en: 'Hide all steps' }, lang)
                : lt({ hi: 'Saare steps ek saath dekho', hinglish: 'Saare steps ek saath dekho', en: 'See all steps together' }, lang)}
            </button>
            {showAll && (
              <ol className="list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-ink2">
                {topic.steps.map((st, i) => <li key={i} className={cx(i === stepIdx && 'font-bold text-ink')}>{lt(st, lang)}</li>)}
              </ol>
            )}
            <p className="rounded-xl border border-line bg-surface2 p-3 text-[12px] leading-relaxed text-ink2">
              <Lightbulb size={13} className="mr-1 inline text-brand" />
              <b className="text-ink">{lt({ hi: 'Tip: ', hinglish: 'Tip: ', en: 'Tip: ' }, lang)}</b>{lt(topic.tip, lang)}
            </p>
          </div>
        )}
      </Modal>
    </Card>
  );
}
