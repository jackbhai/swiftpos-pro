import { useNavigate, useLocation } from 'react-router-dom';
import { Modal } from '@/components/ui';
import { useSettings } from '@/store/settings';
import { GraduationCap, Rocket } from 'lucide-react';
import { useT } from '@/lib/i18n';

/**
 * PEHLI BAAR ka introduction sawaal — wizard khatm hote hi (onboarded true,
 * introAsked false) ek hi baar aata hai. Jawab jo bhi ho, `introAsked`
 * flag pakka ho jata hai — dobara kabhi nahi puchha jata.
 * "Haan" → Help ka Tutorial Centre khulta hai (pehla topic pager ke saath).
 * "Nahi" → seedha app; tutorial baad me Help se kabhi bhi khul sakta hai.
 */
export default function IntroAsk() {
  const tt = useT();
  const onboarded = useSettings((x) => x.onboarded);
  const introAsked = useSettings((x) => x.introAsked);
  const set = useSettings((x) => x.set);
  const nav = useNavigate();
  const loc = useLocation();

  /* L1 (onboarding ki gati): wizard ke baad app seedha /pos khulta hai —
   * ye sawaal pehle bill ke raaste me NAHI aayega. /pos par ye ruka
   * rehta hai (flag abhi bhi false), aur dukaan-daar ke kisi aur screen
   * (Dashboard waghera) par jaate hi ek baar puchha jata hai — niyam
   * wahi: pehli baar, sirf ek baar. */
  const onPos = loc.pathname.startsWith('/pos');
  const open = onboarded && !introAsked && !onPos;
  if (!open) return null;

  const answer = (yes: boolean) => {
    set({ introAsked: true });
    if (yes) nav('/help', { state: { openTutorial: true } });
  };

  return (
    <Modal open={open} onClose={() => answer(false)} title={tt(' Ek chhota sa sawaal')}
      footer={<div className="flex gap-2">
        <button className="btn-ghost flex-1" onClick={() => answer(false)}>
          <Rocket size={15} /> {tt('Nahi, seedha app me jao')}
        </button>
        <button className="btn-primary flex-1" onClick={() => answer(true)}>
          <GraduationCap size={15} /> {tt('Haan, tutorial dikhao')}
        </button>
      </div>}>
      <p className="text-base font-bold text-ink">{tt('Kya aapko introduction chahiye?')}</p>
      <p className="mt-2 text-sm leading-relaxed text-ink2">
        Tutorial me <b className="text-ink">har cheez step-by-step</b> samjhayi gayi hai — billing kaise karein,
        item kaise jodein, khata kaise rakhein, reports kaise dekhein — sab kuch, aapki bhasha
        (Hindi / Hinglish / English) me.
      </p>
      <p className="mt-2 text-[12px] text-ink3">
        Ye sawaal sirf ek baar aata hai. Baad me tutorial kabhi bhi Help → Tutorial Centre se khul sakta hai.
      </p>
    </Modal>
  );
}
