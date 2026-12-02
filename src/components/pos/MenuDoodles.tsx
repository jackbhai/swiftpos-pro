import type { CSSProperties } from 'react';
import {
  DOODLE_ART, dishDoodleFor, itemComposition, tileTheme, TILE_THEMES,
  type DoodleEl, type DoodleName, type DoodleItemLike,
} from '@/lib/menuArt';

function renderEl(el: DoodleEl, i: number, mono?: string) {
  const common = {
    fill: mono ? 'none' : el.f ?? 'none',
    stroke: mono ?? el.s ?? '#43302a',
    strokeWidth: el.w ?? 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  if (el.d) return <path key={i} d={el.d} {...common} />;
  if (el.c) return <circle key={i} cx={el.c[0]} cy={el.c[1]} r={el.c[2]} {...common} />;
  if (el.e) return <ellipse key={i} cx={el.e[0]} cy={el.e[1]} rx={el.e[2]} ry={el.e[3]} {...common} />;
  return null;
}

/** Ek doodle — haath-ka-bana sketch SVG (48x48). mono rang diya to
 * saari rekhaein usi rang ki (pattern/halke istemal ke liye). */
export function Doodle({ name, size = 24, mono, className, style }: {
  name: DoodleName; size?: number; mono?: string; className?: string; style?: CSSProperties;
}) {
  const els = DOODLE_ART[name] ?? [];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} style={style} aria-hidden="true">
      {els.map((el, i) => renderEl(el, i, mono))}
    </svg>
  );
}

/** Poori doodle library ek baar <defs> me — iske baad har doodle sirf
 * ek chhote <use> reference se banta hai (page halka rehta hai).
 * Page par SIRF ek baar lagao. */
export function DoodleSprite() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        {(Object.keys(DOODLE_ART) as DoodleName[]).map((name) => (
          <g key={name} id={`dd-${name}`}>
            {DOODLE_ART[name].map((el, i) => renderEl(el, i))}
          </g>
        ))}
      </defs>
    </svg>
  );
}

/** Sprite se doodle — DoodleSprite page par maujood hona chahiye. */
export function DoodleUse({ name, size = 24, className, style }: {
  name: DoodleName; size?: number; className?: string; style?: CSSProperties;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} style={style} aria-hidden="true">
      <use href={`#dd-${name}`} />
    </svg>
  );
}

/** Photo na ho to dish ka apna doodle ek naram rang ke tile par —
 * khaali jagah kabhi nahi dikhti. */
export function DoodleTile({ item, size = 56, className }: {
  item: DoodleItemLike & { category?: string }; size?: number; className?: string;
}) {
  const theme = tileTheme(item.category || item.name || 'plate');
  const doodle = dishDoodleFor(item);
  return (
    <div
      className={className}
      style={{
        width: size, height: size, background: theme.bg, borderRadius: Math.max(10, size * 0.22),
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, position: 'relative', overflow: 'hidden',
      }}
      aria-hidden="true"
    >
      <Doodle name={doodle} size={size * 0.78} />
      <Doodle name="sparkle" size={size * 0.26} style={{ position: 'absolute', right: 2, top: 2, opacity: 0.75 }} />
    </div>
  );
}

/** Har item ki apni doodle rachna — mukhya dish doodle beech me, uske
 * saaman wale props kone me, ek sajawat. Vyavastha item ke naam se
 * pakki (4 andaaz). Sprite (<use>) se banta hai — halka. */
export function ItemDoodleScene({ item, size = 56, className }: {
  item: DoodleItemLike & { category?: string }; size?: number; className?: string;
}) {
  const comp = itemComposition(item);
  const theme = TILE_THEMES[comp.theme];
  const propSpots = [
    [{ left: 1, bottom: 1 }, { right: 1, bottom: 1 }, { right: 1, top: 1 }],
    [{ right: 1, bottom: 1 }, { left: 1, bottom: 1 }, { left: 1, top: 1 }],
    [{ left: 1, top: 1 }, { right: 1, bottom: 1 }, { left: 1, bottom: 1 }],
    [{ right: 1, top: 1 }, { left: 1, bottom: 1 }, { right: 1, bottom: 1 }],
  ][comp.variant];
  const propSize = Math.max(11, size * 0.30);
  return (
    <div
      className={className}
      style={{
        width: size, height: size, background: theme.bg, borderRadius: Math.max(10, size * 0.22),
        flexShrink: 0, position: 'relative', overflow: 'hidden',
      }}
      aria-hidden="true"
    >
      <DoodleUse
        name={comp.deco} size={Math.max(9, size * 0.22)}
        style={{ position: 'absolute', left: 2, top: 2, opacity: 0.8 }}
      />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: comp.flip ? 'scaleX(-1)' : undefined }}>
        <DoodleUse name={comp.main} size={size * 0.72} />
      </div>
      {comp.props.map((p, i) => (
        <DoodleUse
          key={p} name={p} size={propSize}
          style={{ position: 'absolute', ...propSpots[i % propSpots.length], transform: `rotate(${i % 2 ? 7 : -7}deg)` }}
        />
      ))}
    </div>
  );
}

/** Aas-paas halke tairte hue doodle props — halki float animation
 * (index.css ki .menu-float; reduced-motion par band). */
export function FloatingDoodles({ names, color, opacity = 0.9 }: {
  names: DoodleName[]; color?: string; opacity?: number;
}) {
  const spots = [
    { right: 10, top: 8, size: 30, delay: '0s', rot: '-8deg' },
    { right: 52, top: 30, size: 20, delay: '0.9s', rot: '10deg' },
    { right: 16, top: 58, size: 17, delay: '1.7s', rot: '-4deg' },
  ];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {names.slice(0, 3).map((n, i) => {
        const s = spots[i % spots.length];
        return (
          <span key={i} className="menu-float" style={{
            position: 'absolute', right: s.right, top: s.top, opacity,
            transform: `rotate(${s.rot})`, animationDelay: s.delay, display: 'inline-flex',
          }}>
            <Doodle name={n} size={s.size} mono={color} />
          </span>
        );
      })}
    </div>
  );
}
