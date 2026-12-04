import { useEffect, useRef, useState } from 'react';
import { Gamepad2, RotateCcw, Trophy, X } from 'lucide-react';
import { Doodle } from '@/components/pos/MenuDoodles';
import type { DoodleName } from '@/lib/menuArt';
import { cx } from '@/lib/format';
import { useT, tf } from '@/lib/i18n';

/** Guest page ke halke mini-games (Phase 4) — intezaar ka time-pass.
 * Teenon game offline hain, koi network nahi, aur order/payment ke
 * raste se POORI tarah alag (koi shared state nahi — game band karne
 * par cart/order par zero asar). Halke DOM animation; motion band ho
 * to bhi khel chalta hai (halchal sirf sajawat hai). */

const DISHES: DoodleName[] = ['momos', 'pizza', 'burger', 'jalebi', 'thali', 'sundae', 'samosa', 'noodles'];

/* ---------------- 1) Momo pakdo ---------------- */
interface FallItem { id: number; x: number; y: number; speed: number; kind: DoodleName }
function MomoCatch({ motion }: { motion: boolean }) {
  const tt = useT();
  const [items, setItems] = useState<FallItem[]>([]);
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState(0);
  const [left, setLeft] = useState(30);
  const [running, setRunning] = useState(false);
  const stateRef = useRef({ items: [] as FallItem[], score: 0, missed: 0, left: 30, running: false, nextId: 1, lastSpawn: 0 });
  const rafRef = useRef(0);

  const start = () => {
    stateRef.current = { items: [], score: 0, missed: 0, left: 30, running: true, nextId: 1, lastSpawn: 0 };
    setItems([]); setScore(0); setMissed(0); setLeft(30); setRunning(true);
    let last = performance.now();
    const loop = (now: number) => {
      const st = stateRef.current;
      if (!st.running) return;
      const dt = Math.min(64, now - last); last = now;
      st.left = Math.max(0, st.left - dt / 1000);
      if (now - st.lastSpawn > 850 && st.left > 0) {
        st.lastSpawn = now;
        st.items.push({ id: st.nextId++, x: 6 + Math.random() * 82, y: -8, speed: 26 + Math.random() * 26, kind: DISHES[Math.floor(Math.random() * 4)] });
      }
      const keep: FallItem[] = [];
      for (const it of st.items) {
        it.y += (it.speed * dt) / 1000;
        if (it.y > 104) st.missed += 1; else keep.push(it);
      }
      st.items = keep;
      if (st.left <= 0) { st.running = false; setRunning(false); }
      setItems([...st.items]); setScore(st.score); setMissed(st.missed); setLeft(Math.ceil(st.left));
      if (st.running) rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  };
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);
  const catchIt = (id: number) => {
    const st = stateRef.current;
    st.items = st.items.filter((i) => i.id !== id);
    st.score += 1;
    setItems([...st.items]); setScore(st.score);
  };
  const best = Number(localStorage.getItem('guest_game_momo_best') || 0);
  useEffect(() => { if (!running && score > best) localStorage.setItem('guest_game_momo_best', String(score)); }, [running, score, best]);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs font-bold">
        <span>{tt('Score')}: {score} · {tt('Chhoota')}: {missed}</span>
        <span>{left}s</span>
      </div>
      <div className="relative h-64 overflow-hidden rounded-2xl border border-line bg-surface2">
        {items.map((it) => (
          <button key={it.id} aria-label="catch" onClick={() => catchIt(it.id)}
            className="absolute p-1" style={{ left: `${it.x}%`, top: `${it.y}%`, transition: motion ? undefined : 'none' }}>
            <Doodle name={it.kind} size={40} />
          </button>
        ))}
        {!running && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 text-center">
            {score > 0 || missed > 0 ? (
              <>
                <Trophy size={22} className="text-amber-400" />
                <p className="text-sm font-extrabold">{tt('Score')}: {score} {best > 0 && `· ${tt('Best')}: ${Math.max(best, score)}`}</p>
              </>
            ) : <p className="px-4 text-sm font-bold">{tt('Girte hue momos aur dishes ko tap karke pakdo — 30 second!')}</p>}
            <button className="btn-primary px-4 py-2 text-xs" onClick={start}>
              <RotateCcw size={13} /> {score > 0 ? tt('Phir khelo') : tt('Khel shuru')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- 2) Dish memory match ---------------- */
function MemoryMatch() {
  const tt = useT();
  const [deck, setDeck] = useState<DoodleName[]>([]);
  const [open, setOpen] = useState<number[]>([]);
  const [done, setDone] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const lockRef = useRef(false);
  const shuffle = () => {
    const cards = [...DISHES.slice(0, 6), ...DISHES.slice(0, 6)];
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    setDeck(cards); setOpen([]); setDone([]); setMoves(0); lockRef.current = false;
  };
  useEffect(shuffle, []);
  const flip = (idx: number) => {
    if (lockRef.current || open.includes(idx) || done.includes(idx)) return;
    const next = [...open, idx];
    setOpen(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      if (deck[next[0]] === deck[next[1]]) { setDone((d) => [...d, ...next]); setOpen([]); }
      else { lockRef.current = true; setTimeout(() => { setOpen([]); lockRef.current = false; }, 650); }
    }
  };
  const won = deck.length > 0 && done.length === deck.length;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs font-bold">
        <span>{tt('Moves')}: {moves} · {tt('Jode')}: {done.length / 2}/6</span>
        <button className="btn-soft px-2.5 py-1 text-[11px]" onClick={shuffle}><RotateCcw size={11} /> {tt('Naya khel')}</button>
      </div>
      {won && <p className="mb-2 rounded-xl bg-ok/15 px-3 py-2 text-center text-sm font-extrabold text-ok">{tt('Saare jode mil gaye — badhai ho!')}</p>}
      <div className="grid grid-cols-4 gap-2">
        {deck.map((d, i) => {
          const face = open.includes(i) || done.includes(i);
          return (
            <button key={i} onClick={() => flip(i)} aria-label="card"
              className={cx('flex h-16 items-center justify-center rounded-2xl border', face ? 'border-brand/60 bg-brand/10' : 'border-line bg-surface2', done.includes(i) && 'opacity-55')}>
              {face ? <Doodle name={d} size={38} /> : <Doodle name="cloche" size={30} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- 3) Thali spin ---------------- */
const SPIN_NAMES = ['Butter Chicken', 'Paneer Tikka', 'Masala Dosa', 'Biryani', 'Chole Bhature', 'Hakka Noodles', 'Gulab Jamun', 'Kulfi Falooda'];
function ThaliSpin({ motion }: { motion: boolean }) {
  const tt = useT();
  const [rot, setRot] = useState(0);
  const [picked, setPicked] = useState('');
  const [spinning, setSpinning] = useState(false);
  const spin = () => {
    if (spinning) return;
    const idx = Math.floor(Math.random() * SPIN_NAMES.length);
    const target = 360 * 5 + (360 - idx * 45);
    setSpinning(true); setPicked('');
    setRot((r) => r - (r % 360) + target);
    setTimeout(() => { setSpinning(false); setPicked(SPIN_NAMES[idx]); }, motion ? 2600 : 60);
  };
  return (
    <div className="text-center">
      <div className="relative mx-auto h-44 w-44">
        <div className="absolute inset-0 rounded-full border-4 border-brand/50 bg-surface2"
          style={{ transform: `rotate(${rot}deg)`, transition: motion ? 'transform 2.6s cubic-bezier(.12,.8,.16,1)' : 'none' }}>
          {SPIN_NAMES.map((n, i) => (
            <span key={n} className="absolute left-1/2 top-1/2 text-[9px] font-extrabold text-ink2"
              style={{ transform: `rotate(${i * 45}deg) translateY(-66px) translateX(-50%)` }}>{n.split(' ')[0]}</span>
          ))}
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"><Doodle name="thali" size={52} /></span>
        </div>
        <span className="absolute -top-1.5 left-1/2 -translate-x-1/2" style={{ width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', borderTop: '10px solid rgb(var(--brand))' }} />
      </div>
      {picked && <p className="mt-3 text-sm font-extrabold">{tf('Aaj ka sujhaav: {dish}', { dish: picked })}</p>}
      <button className="btn-primary mt-3 px-5 py-2.5 text-xs" disabled={spinning} onClick={spin}>
        {spinning ? tt('Ghoom raha hai…') : tt('Spin karo — aaj kya khayein?')}
      </button>
    </div>
  );
}
/* ---------------- Games ki patti ---------------- */
export default function GuestGames({ motion }: { motion: boolean }) {
  const tt = useT();
  const [open, setOpen] = useState(false);
  const [game, setGame] = useState<'momo' | 'memory' | 'spin'>('momo');
  if (!open) {
    return (
      <button className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-bold text-ink" onClick={() => setOpen(true)}>
        <Gamepad2 size={17} className="text-brand" /> {tt('Intezaar me time-pass: chhote games khelo')}
      </button>
    );
  }
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 text-ink">
      <div className="mb-3 flex items-center gap-2">
        <Gamepad2 size={17} className="text-brand" />
        <p className="flex-1 text-sm font-extrabold">{tt('Mini games')}</p>
        <button aria-label="close games" className="rounded-full bg-surface2 p-1.5" onClick={() => setOpen(false)}><X size={15} /></button>
      </div>
      <div className="mb-3 flex gap-1.5">
        {([['momo', 'Momo pakdo'], ['memory', 'Dish jodi'], ['spin', 'Thali spin']] as const).map(([id, label]) => (
          <button key={id} className={cx('chip flex-1 text-[11px]', game === id && 'chip-on')} onClick={() => setGame(id)}>{tt(label)}</button>
        ))}
      </div>
      {game === 'momo' && <MomoCatch motion={motion} />}
      {game === 'memory' && <MemoryMatch />}
      {game === 'spin' && <ThaliSpin motion={motion} />}
      <p className="mt-3 text-center text-[10px] text-ink3">{tt('Games sirf time-pass hain — aapke order par inka koi asar nahi.')}</p>
    </div>
  );
}
