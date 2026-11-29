import { useGuideLang, type GuideLang } from '@/lib/guideLang';

/** Teen-bhasha wala switch — har wizard / tutorial / Help guidance ke upar.
 *  Default English; user khud badle to hi Hindi/Hinglish aati hai. */
export default function GuideLangToggle({ className = '' }: { className?: string }) {
  const [lang, setLang] = useGuideLang();
  const opts: { id: GuideLang; label: string }[] = [
    { id: 'en', label: 'English' },
    { id: 'hinglish', label: 'Hinglish' },
    { id: 'hi', label: 'हिंदी' },
  ];
  return (
    <div className={`inline-flex items-center gap-1 rounded-full border border-line bg-surface2 p-1 ${className}`} role="tablist" aria-label="Guide language">
      {opts.map((o) => (
        <button key={o.id} role="tab" aria-selected={lang === o.id}
          onClick={() => setLang(o.id)}
          className={`min-h-[36px] rounded-full px-3.5 text-xs font-semibold transition-all duration-200 ${lang === o.id ? 'bg-brand text-black shadow-glow' : 'text-ink2 hover:text-ink'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
