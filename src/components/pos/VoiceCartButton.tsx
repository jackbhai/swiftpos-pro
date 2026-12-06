import { useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import type { IndexedProduct } from '@/hooks/useCatalog';
import { searchProducts } from '@/hooks/useCatalog';
import { toast } from '@/store/ui';
import { cx } from '@/lib/format';
import { useT } from '@/lib/i18n';

interface Props {
  products: IndexedProduct[];
  onAdd: (p: IndexedProduct, qty?: number) => void;
}

const getSpeechRec = (): any =>
  typeof window !== 'undefined'
    ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    : null;

/**
 * Voice-to-Cart Billing (Web Speech API, en-IN / hi-IN).
 * Parses spoken phrases like "2 milk and 1 bread" or "3 paracetamol"
 * against the live catalog with zero external dependencies.
 */
export default function VoiceCartButton({ products, onAdd }: Props) {
  const tt = useT();
  const [listening, setListening] = useState(false);
  const recRef = useRef<any>(null);

  if (!getSpeechRec()) return null;

  const stop = () => {
    try { recRef.current?.stop?.(); } catch { /* ignore */ }
    setListening(false);
  };

  const start = () => {
    if (listening) { stop(); return; }
    const SR = getSpeechRec();
    if (!SR) return;
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    recRef.current = rec;
    setListening(true);

    rec.onresult = (ev: any) => {
      const text = String(ev?.results?.[0]?.[0]?.transcript || '').trim();
      if (!text) return;
      const chunks = text.split(/\b(?:and|aur|plus|,)\b/i).map((s) => s.trim()).filter(Boolean);
      let added = 0;
      for (const ch of chunks) {
        const m = ch.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
        const qty = m ? Math.max(0.1, parseFloat(m[1])) : 1;
        const q = (m ? m[2] : ch).trim();
        const hit = searchProducts(products, q, 1)[0];
        if (hit) {
          onAdd(hit, qty);
          added++;
        }
      }
      if (!added) toast(`${tt('No matches')}: "${text}"`, 'warn');
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    try { rec.start(); } catch { setListening(false); }
  };

  return (
    <button
      type="button"
      onClick={start}
      className={cx('btn-ghost px-3', listening && 'border-bad/60 bg-bad/15 text-bad animate-pulse')}
      title={tt('Voice billing')}
      aria-label={tt('Voice billing')}
    >
      {listening ? <MicOff size={18} /> : <Mic size={18} />}
    </button>
  );
}
