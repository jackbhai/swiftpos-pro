import { useEffect, useReducer } from 'react';

/**
 * Charts (recharts) ke rang — pehle ye hex me hardcode the ('#0b0b0d'
 * tooltip, '#667' axis, '#222' grid), isliye Light/Warm theme me bhi
 * chart par kaale dabbe aur dark grid dikhta tha. Ab har rang asal
 * CSS theme tokens se padha jata hai; `data-theme`/`data-accent`
 * badalte hi MutationObserver component ko re-render kar deta hai
 * taaki naye token-values turant milen.
 */

function cssVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `rgb(${v.replace(/\s+/g, ' ')})` : fallback;
}

export interface ChartTheme {
  grid: string;
  tick: string;
  tipBg: string;
  tipBorder: string;
  tipText: string;
  brand: string;
  brand2: string;
  ok: string;
  warn: string;
  bad: string;
}

export function chartThemeColors(): ChartTheme {
  return {
    grid: cssVar('--line', '#222222'),
    tick: cssVar('--ink3', '#666677'),
    tipBg: cssVar('--surface2', '#141418'),
    tipBorder: cssVar('--line', '#222222'),
    tipText: cssVar('--ink', '#f5f8ff'),
    brand: cssVar('--brand', '#00e5ff'),
    brand2: cssVar('--brand2', '#7c3aed'),
    ok: cssVar('--ok', '#10b981'),
    warn: cssVar('--warn', '#f59e0b'),
    bad: cssVar('--bad', '#ef4444'),
  };
}

/** Theme/accent badle to re-render karne wala hook — rang upar wale
 *  function se har render par taze padhe jate hain. */
export function useChartTheme(): ChartTheme {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(force);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
    return () => obs.disconnect();
  }, []);
  return chartThemeColors();
}

/** Recharts Tooltip ke liye taiyaar contentStyle — theme ke hisaab se. */
export function tooltipStyle(c: ChartTheme): React.CSSProperties {
  return { background: c.tipBg, border: `1px solid ${c.tipBorder}`, borderRadius: 12, fontSize: 12, color: c.tipText };
}
