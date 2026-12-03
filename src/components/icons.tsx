/**
 * icons.tsx — Owner rule (Dec 2026): software ki UI me kahin emoji NAHI.
 * Har jagah ya to asal brand logo (BrandLogo — offline ke liye inline SVG,
 * brand ke asal rang ke saath) ya apne bane hue lucide SVG icons chalenge.
 * Bill/receipt ke texts is niyam se bahar hain (wo lib/templates me rehte hain).
 */
import React from 'react';
import { BRAND_LOGOS } from '@/lib/brandLogos';
import {
  UtensilsCrossed, Pill, ShoppingCart, Store, Smartphone, Scissors, Wrench, CakeSlice,
  Candy, Coffee, Car, Shirt, BookOpen, Stethoscope, ChefHat, Bell, Package, ShoppingBasket,
  Rocket, Receipt, Ban, Users, NotebookText, Undo2, TrendingUp, Home, Moon, Calculator,
  Gift, Star, Sparkles, Calendar, Tv, Database, Plug, Palette, Languages, HardDrive,
  FlaskConical, Lock, Printer, Send, Webhook, Table, Leaf, Flame, Zap, Waves, LayoutGrid,
  Gamepad2, Aperture, Puzzle, Mail, MessageSquare, Rocket as RocketIcon, FileText, Globe,
  Braces, DatabaseZap, Rows3, Heart, Crown, ShoppingBag, Hammer, Tv as TvIcon, Scale,
  GraduationCap, Cake, NotebookPen, Phone, Search, Camera, Check, X, AlertTriangle, Inbox,
  type LucideIcon,
} from 'lucide-react';

/* ------------------------------------------------------------------ trades */
export const TRADE_ICONS: Record<string, LucideIcon> = {
  restaurant: UtensilsCrossed, rms: UtensilsCrossed,
  pharmacy: Pill,
  kirana: ShoppingCart, grocery: ShoppingCart,
  retail: Store, general: Store,
  electronics: Smartphone,
  salon: Scissors, clinic: Stethoscope,
  hardware: Wrench,
  bakery: CakeSlice,
  sweets: Candy,
  cafe: Coffee,
  garage: Car,
  fashion: Shirt,
  stationery: BookOpen,
};
export const TradeIcon: React.FC<{ id?: string | null; size?: number; className?: string }> = ({ id, size = 18, className }) => {
  const I = (id && TRADE_ICONS[id]) || Store;
  return <I size={size} className={className} aria-hidden />;
};

/* ---------------------------------------------------------------- tutorial */
export const TUTORIAL_ICONS: Record<string, LucideIcon> = {
  rocket: Rocket, receipt: Receipt, ban: Ban, package: Package, users: Users,
  book: NotebookText, undo: Undo2, chart: TrendingUp, home: Home, moon: Moon,
  calculator: Calculator, gift: Gift, star: Star, staff: Users, care: Sparkles,
  calendar: Calendar, food: UtensilsCrossed, tv: Tv, database: Database, plug: Plug,
  palette: Palette, language: Languages, backup: HardDrive, flask: FlaskConical,
  lock: Lock, printer: Printer,
};
export const TutorialIcon: React.FC<{ icon?: string; size?: number; className?: string }> = ({ icon, size = 16, className }) => {
  const I = (icon && TUTORIAL_ICONS[icon]) || BookOpen;
  return <I size={size} className={className} aria-hidden />;
};

/* ------------------------------------------------------------- live boards */
export const LIVE_ICONS: Record<string, LucideIcon> = {
  chef: ChefHat, bell: Bell, package: Package, basket: ShoppingBasket, inbox: Inbox,
};
export const LiveIcon: React.FC<{ icon?: string; size?: number; className?: string }> = ({ icon, size = 16, className }) => {
  const I = (icon && LIVE_ICONS[icon]) || Bell;
  return <I size={size} className={className} aria-hidden />;
};

/* --------------------------------------------------------------- shop logo */
/** Settings ke logo marks — 'icon:<key>' me save hote hain. Purane emoji wale
 * saved logo bhi yahi se icon me badal kar dikhte hain (data chheda nahi jata). */
export const LOGO_ICONS: Record<string, LucideIcon> = {
  zap: Zap, store: Store, bag: ShoppingBag, star: Star, heart: Heart,
  crown: Crown, cart: ShoppingCart, hammer: Hammer, tv: TvIcon, scale: Scale,
};
export const LOGO_CHOICES = Object.keys(LOGO_ICONS);
const LEGACY_LOGO: Record<string, string> = {
  '\u26A1': 'zap', '\u2B50': 'star', '\u2605': 'star', '\u2764\uFE0F': 'heart', '\u2764': 'heart',
  '\uD83D\uDED2': 'cart', '\uD83C\uDFEA': 'store', '\uD83D\uDECD\uFE0F': 'bag', '\uD83D\uDECD': 'bag',
};
export const ShopLogo: React.FC<{ value?: string | null; size?: number; className?: string }> = ({ value, size = 18, className }) => {
  let key = 'zap';
  if (value) {
    if (value.startsWith('icon:')) key = value.slice(5);
    else if (LEGACY_LOGO[value]) key = LEGACY_LOGO[value];
    else if (LOGO_ICONS[value]) key = value;
  }
  const I = LOGO_ICONS[key] || Zap;
  return <I size={size} className={className} aria-hidden />;
};

/* -------------------------------------------------------------- WhatsApp */
/** WhatsApp ka EXACT asal glyph (simple-icons ka official brand path) —
 * hare disc par safed, taaki har button/background par saaf padhe. */
export const WhatsAppGlyph: React.FC<{ size?: number; className?: string }> = ({ size = 18, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
    <circle cx="12" cy="12" r="12" fill="#25D366" />
    <g transform="translate(3.1 3.1) scale(0.7417)">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" fill="#fff" />
    </g>
  </svg>
);

/* ------------------------------------------------------------ brand logos */
/**
 * BrandLogo — har integration ke liye us brand ka EXACT asal logo.
 * Path data `lib/brandLogos.ts` me hai (simple-icons ke official paths +
 * kuch brands ke apne official files se liye gaye asal chinh), offline
 * bundled. Tile neutral (safed/gahri) rakhi hai taaki brand ke asal rang
 * dono themes me saaf dikhein. Sirf generic (custompay/webhook/rest/gsp)
 * aur PrintNode (jiska official logo file publicly uplabdh nahi) par
 * bane hue icon-tiles bache hain.
 */
type BrandFallback = { bg: string; icon: LucideIcon };
const BRAND_FALLBACKS: Record<string, BrandFallback> = {
  custompay: { bg: '#475569', icon: Puzzle },
  webhook: { bg: '#6B7280', icon: Webhook },
  rest: { bg: '#64748B', icon: Braces },
  gsp: { bg: '#0F766E', icon: FileText },
  printnode: { bg: '#0284C7', icon: Printer },
};
export const BrandLogo: React.FC<{ brand?: string | null; size?: number; className?: string }> = ({ brand, size = 40, className }) => {
  const gradId = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const mark = brand ? BRAND_LOGOS[brand] : undefined;
  if (mark) {
    const inner = Math.round(size * 0.8);
    return (
      <span
        className={`grid shrink-0 place-items-center overflow-hidden rounded-[24%] ring-1 ring-line ${className || ''}`}
        style={{ width: size, height: size, background: mark.tile || '#FFFFFF' }}
        aria-hidden
      >
        <svg width={inner} height={inner} viewBox={mark.vb} preserveAspectRatio="xMidYMid meet">
          <defs>
            {mark.grad ? (
              <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
                {mark.grad.map((c, gi) => <stop key={gi} offset={`${Math.round((gi / (mark.grad!.length - 1)) * 100)}%`} stopColor={c} />)}
              </linearGradient>
            ) : (
              <linearGradient id={gradId} x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#4796E3" /><stop offset="55%" stopColor="#9177C7" /><stop offset="100%" stopColor="#D96570" />
              </linearGradient>
            )}
          </defs>
          {mark.paths.map((p, i) => (
            <path key={i} d={p.d} fill={p.fill === 'GRADIENT' ? `url(#${gradId})` : p.fill} fillRule={p.evenodd ? 'evenodd' : 'nonzero'} clipRule={p.evenodd ? 'evenodd' : 'nonzero'} />
          ))}
        </svg>
      </span>
    );
  }
  const d = (brand && BRAND_FALLBACKS[brand]) || { bg: '#64748B', icon: Database };
  const inner = Math.round(size * 0.58);
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-[24%] ring-1 ring-line ${className || ''}`}
      style={{ width: size, height: size, background: d.bg }}
      aria-hidden
    >
      {React.createElement(d.icon, { size: inner, color: '#fff' })}
    </span>
  );
};

/* ------------------------------------------------------- misc UI glyphs */
export { Cake, GraduationCap, NotebookPen, Phone, Search, Camera, Check, X, AlertTriangle };
