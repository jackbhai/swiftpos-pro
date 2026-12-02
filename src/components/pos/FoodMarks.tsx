/** Veg / Non-veg / Egg chinh — asal Bharatiya nishan (chaukor ghare me
 * gola), SVG se bana hai — emoji bilkul nahi (owner ka pakka niyam). */
export function FoodMark({ type, size = 14 }: { type?: 'veg' | 'nonveg' | 'egg'; size?: number }) {
  if (!type) return null;
  const color = type === 'veg' ? '#16a34a' : type === 'nonveg' ? '#b91c1c' : '#d97706';
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" role="img" aria-label={type} className="shrink-0">
      <rect x="1.5" y="1.5" width="17" height="17" rx="3" fill="none" stroke={color} strokeWidth="2" />
      <circle cx="10" cy="10" r="4.2" fill={color} />
    </svg>
  );
}

/** Mirch ka star — spice level 1–3, bhare hue sitare SVG se. */
export function SpiceStars({ level, size = 11 }: { level?: number; size?: number }) {
  if (!level) return null;
  return (
    <span className="inline-flex items-center gap-px" aria-label={`spice ${level}`}>
      {Array.from({ length: Math.min(3, level) }).map((_, i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" fill="#dc2626" aria-hidden>
          <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
        </svg>
      ))}
    </span>
  );
}
