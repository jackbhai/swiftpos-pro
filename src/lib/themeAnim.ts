import { useSettings } from '@/store/settings';

/**
 * Theme switch motion — owner ka hukum (2026-11-30): theme badalte hi
 * rang achanak cut na hon; poori screen par naram crossfade ho, aur
 * switch dabane ki jagah se naye theme ki halki sweep/ripple aaye.
 *
 * Kaise kaam karta hai:
 * - `html.theme-anim` class ~650ms ke liye lagti hai; index.css us
 *   dauran saare themed rangon (bg/surface/text/border/fill/stroke/
 *   shadow) par 0.45s transition lagata hai. Class hat-te hi aam
 *   hover/state transitions bilkul waise ke waise rehte hain.
 * - Ripple: ek fixed overlay div jo naye theme ke bg rang ke saath
 *   click wali jagah se clip-path circle me phailta hai (sirf
 *   transform-jaisa GPU-friendly clip-path + opacity; layout nahi
 *   hilta), phir fade hokar gayab.
 * - prefers-reduced-motion ya Settings → Animations OFF ho to
 *   kuch nahi hota — theme seedha badalta hai.
 */

let timer: number | undefined;

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function spawnRipple(x: number, y: number, bgCss: string) {
  const old = document.getElementById('theme-ripple');
  if (old) old.remove();
  const el = document.createElement('div');
  el.id = 'theme-ripple';
  el.setAttribute('aria-hidden', 'true');
  el.style.background = bgCss;
  const maxR = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 40;
  el.style.clipPath = `circle(0px at ${x}px ${y}px)`;
  el.style.opacity = '0.55';
  document.body.appendChild(el);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.style.transition = 'clip-path 0.5s ease, opacity 0.35s ease 0.25s';
      el.style.clipPath = `circle(${maxR}px at ${x}px ${y}px)`;
      el.style.opacity = '0';
    });
  });
  window.setTimeout(() => el.remove(), 950);
}

/**
 * Theme change ke samay bulayo. `point` + `nextBg` milein to ripple bhi
 * chalega (Settings ke theme card / header toggle wahi se bhejte hain);
 * bina point ke sirf crossfade (AppShell ka safety net).
 */
export function beginThemeTransition(point?: { x: number; y: number }, nextBg?: string) {
  if (typeof document === 'undefined') return;
  let animationsOn = true;
  try { animationsOn = useSettings.getState().animations !== false; } catch { /* store na mile to default */ }
  if (!animationsOn || prefersReducedMotion()) return;
  const el = document.documentElement;
  el.classList.add('theme-anim');
  window.clearTimeout(timer);
  timer = window.setTimeout(() => el.classList.remove('theme-anim'), 680);
  if (point && nextBg) {
    try { spawnRipple(point.x, point.y, nextBg); } catch { /* ripple sajawat hai, theme asal kaam hai */ }
  }
}
