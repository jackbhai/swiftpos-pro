import { Doodle } from '@/components/pos/MenuDoodles';
import type { DoodleName } from '@/lib/menuArt';
import type { OrderStage } from '@/lib/rms';
import { cx } from '@/lib/format';

/** Guest ke liye jeevant props + order-stage ke animated drishya
 * (Phase 4). Saari animation CSS transform/opacity par hai (index.css
 * ki guest-* classes) — koi JS timer nahi, isliye saste phone par bhi
 * sust nahi. `motion` false ho (reduced-motion / sasta phone / guest
 * ki apni "band" pasand) to sab sthir — koi class hi nahi lagti.
 * Emoji bilkul nahi — saare chinh haath-bane SVG doodle hain. */

/** Dish garam hai ya thandi — naam/category ke shabdon se andaza.
 * Andaza na lage to kuch nahi (jhootha bhaap/chamak nahi dikhega). */
export function dishTemperature(item: { name?: string; category?: string }): 'hot' | 'cold' | null {
  const s = `${item.name || ''} ${item.category || ''}`.toLowerCase();
  if (/\b(ice ?cream|kulfi|falooda|gola|cold|shake|lassi|juice|soda|mojito|cooler|salad|raita|dahi|curd|sundae|sorbet|frozen|chilled|iced)\b/.test(s)) return 'cold';
  if (/\b(tandoori|tikka|kebab|seekh|roast|grill|fried|fry|masala|curry|dal|paneer|biryani|pulao|naan|roti|paratha|soup|tea|chai|coffee|hot|sizzler|momos|noodles|pasta|pizza|burger|sandwich|dosa|uttapam|idli|vada|pakora|samosa|thali|handi|kadhai|jalebi|halwa|khichdi|rajma|chole|bhindi|baingan|palak|saag|egg curry|omelette|maggi)\b/.test(s)) return 'hot';
  return null;
}

/** Dish ke saath hilta hua asal prop: garam par uthti bhaap, thande
 * par chamak — doodle ke upar chhota animated chinh. */
export function AnimatedProp({ item, size = 80, motion }: {
  item: { name?: string; category?: string }; size?: number; motion: boolean;
}) {
  const temp = dishTemperature(item);
  return (
    <span className="guest-prop" style={{ width: size, height: size }} aria-hidden="true">
      {temp === 'hot' && (
        <span className={cx('guest-steam', motion && 'guest-steam-on')} style={{ left: '50%', top: -2 }}>
          <Doodle name="steam" size={Math.round(size * 0.42)} />
        </span>
      )}
      {temp === 'cold' && (
        <>
          <span className={cx('guest-sparkle', motion && 'guest-sparkle-on')} style={{ right: 2, top: 0 }}>
            <Doodle name="sparkle" size={Math.round(size * 0.3)} />
          </span>
          <span className={cx('guest-sparkle', motion && 'guest-sparkle-on')} style={{ left: 0, bottom: 2, animationDelay: '0.7s' }}>
            <Doodle name="snowflake" size={Math.round(size * 0.24)} />
          </span>
        </>
      )}
    </span>
  );
}

/* Stage ke drishya: har stage ka apna chinh + apni halchal.
 * 0 mila (counter) · 1 KOT · 2 ban raha (bhaap uthta bartan) ·
 * 3 taiyaar (ghanti/cloche) · 4 serve (thali) · 5 bill (mohor). */
const STAGE_ART: { main: DoodleName; anim: string; fx?: DoodleName; fxAnim?: string }[] = [
  { main: 'katori', anim: 'guest-bob' },
  { main: 'spatula', anim: 'guest-tilt' },
  { main: 'handi', anim: 'guest-bob', fx: 'steam', fxAnim: 'guest-steam-on' },
  { main: 'cloche', anim: 'guest-ring', fx: 'sparkle', fxAnim: 'guest-sparkle-on' },
  { main: 'thali', anim: 'guest-slide-in' },
  { main: 'plate', anim: 'guest-pop-in', fx: 'star', fxAnim: 'guest-sparkle-on' },
];

export function StageScene({ stage, motion }: { stage: OrderStage; motion: boolean }) {
  const art = STAGE_ART[stage] ?? STAGE_ART[0];
  return (
    <div className="guest-scene" aria-hidden="true">
      <span className={cx('guest-scene-main', motion && art.anim)}>
        <Doodle name={art.main} size={74} />
      </span>
      {art.fx && (
        <span className={cx('guest-scene-fx', motion && art.fxAnim)}>
          <Doodle name={art.fx} size={30} />
        </span>
      )}
      <span className={cx('guest-scene-ring', motion && 'guest-ring-pulse')} />
    </div>
  );
}
