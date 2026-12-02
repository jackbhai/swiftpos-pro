/**
 * icons.tsx — Owner rule (Dec 2026): software ki UI me kahin emoji NAHI.
 * Har jagah ya to asal brand logo (BrandLogo — offline ke liye inline SVG,
 * brand ke asal rang ke saath) ya apne bane hue lucide SVG icons chalenge.
 * Bill/receipt ke texts is niyam se bahar hain (wo lib/templates me rehte hain).
 */
import React from 'react';
import {
  UtensilsCrossed, Pill, ShoppingCart, Store, Smartphone, Scissors, Wrench, CakeSlice,
  Candy, Coffee, Car, Shirt, BookOpen, Stethoscope, ChefHat, Bell, Package, ShoppingBasket,
  Rocket, Receipt, Ban, Users, NotebookText, Undo2, TrendingUp, Home, Moon, Calculator,
  Gift, Star, Sparkles, Calendar, Tv, Database, Plug, Palette, Languages, HardDrive,
  FlaskConical, Lock, Printer, Send, Webhook, Table, Leaf, Flame, Zap, Waves, LayoutGrid,
  Gamepad2, Aperture, Puzzle, Mail, MessageSquare, Rocket as RocketIcon, FileText, Globe,
  Braces, DatabaseZap, Rows3, Heart, Crown, ShoppingBag, Hammer, Tv as TvIcon, Scale,
  GraduationCap, Cake, NotebookPen, Phone, Search, Camera, Check, X, AlertTriangle,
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
  chef: ChefHat, bell: Bell, package: Package, basket: ShoppingBasket,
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
/** WhatsApp ka pehchan glyph — chat bubble ke andar phone, asal hare rang par.
 * (Asal brand path offline bundle me nahi mil paya, isliye usi pehchan ke
 * aakaar se banaya hua saaf SVG hai.) */
export const WhatsAppGlyph: React.FC<{ size?: number; className?: string }> = ({ size = 18, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2Z" fill="#25D366" />
    <path d="M8.2 6.8c.2-.5.4-.5.7-.5h.6c.2 0 .4 0 .5.4l.6 1.5c.1.2 0 .4-.1.6l-.4.5c.5 1 1.4 1.9 2.5 2.4l.5-.4c.2-.1.4-.2.6-.1l1.5.6c.4.1.4.3.4.5v.6c0 .3 0 .5-.5.7-.7.2-1.5.1-2.4-.2-2.9-.9-5.3-3.3-6.2-6.2-.3-.9-.4-1.7-.2-2.4Z" fill="#fff" />
  </svg>
);

/* ------------------------------------------------------------ brand logos */
/**
 * BrandLogo — har integration/provider ke liye usi brand ka nishan.
 * 'glyph' = brand ke pehchan-aakaar se banaya SVG/lucide chinh,
 * 'mono' = brand ke asal rang ki tile par safed akshar (jahan brand ka
 * asal chinh hi akshar hai ya saaf path offline uplabdh nahi tha).
 */
type BrandDef = { bg: string; fg?: string; glyph?: 'wa' | 'telegram' | 'gemini' | 'drive'; icon?: LucideIcon; mono?: string; ring?: boolean };
export const BRANDS: Record<string, BrandDef> = {
  razorpay: { bg: '#0F52BA', mono: 'R' },
  stripe: { bg: '#635BFF', mono: 'S' },
  cashfree: { bg: '#00B386', mono: 'C' },
  paypal: { bg: '#003087', mono: 'P' },
  payu: { bg: '#44B749', mono: 'U' },
  phonepe: { bg: '#5F259F', mono: 'Pe' },
  paytm: { bg: '#00B9F1', mono: 'P' },
  custompay: { bg: '#475569', icon: Puzzle },
  whatsapp: { bg: '#25D366', glyph: 'wa' },
  sms: { bg: '#303F9F', mono: 'M' },
  email: { bg: '#111827', icon: Mail },
  telegram: { bg: '#229ED9', glyph: 'telegram', ring: true },
  ntfy: { bg: '#338574', icon: Bell },
  discord: { bg: '#5865F2', icon: Gamepad2 },
  slack: { bg: '#4A154B', mono: 'S' },
  webhook: { bg: '#6B7280', icon: Webhook },
  gdrive: { bg: '#FFFFFF', glyph: 'drive' },
  sheets: { bg: '#34A853', icon: Table },
  gcal: { bg: '#4285F4', icon: Calendar },
  gemini: { bg: '#1B1B2F', glyph: 'gemini' },
  openai: { bg: '#000000', icon: Aperture },
  printnode: { bg: '#0284C7', icon: Printer },
  shiprocket: { bg: '#7C3AED', icon: RocketIcon },
  gsp: { bg: '#0F766E', icon: FileText },
  supabase: { bg: '#1F2937', icon: Zap, fg: '#3ECF8E' },
  firebase: { bg: '#263238', icon: Flame, fg: '#FFA000' },
  rest: { bg: '#64748B', icon: Braces },
  mongodb: { bg: '#47A248', icon: Leaf },
  airtable: { bg: '#F82B60', mono: 'A' },
  pocketbase: { bg: '#B8DBE4', icon: Database, fg: '#1F2937' },
  turso: { bg: '#111827', icon: Waves, fg: '#4FF8D2' },
  upstash: { bg: '#00E9A3', icon: DatabaseZap, fg: '#052E16' },
  appwrite: { bg: '#FD366E', icon: LayoutGrid },
  nocodb: { bg: '#4351E8', icon: Table },
  baserow: { bg: '#111827', icon: Rows3 },
  neon: { bg: '#000000', mono: 'N', fg: '#00E599' },
  planetscale: { bg: '#000000', icon: Globe },
};
const GeminiGlyph: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <defs>
      <linearGradient id="spGeminiGrad" x1="0" y1="24" x2="24" y2="0">
        <stop offset="0%" stopColor="#4796E3" /><stop offset="55%" stopColor="#9177C7" /><stop offset="100%" stopColor="#D96570" />
      </linearGradient>
    </defs>
    <path d="M12 2 L14.2 9.8 L22 12 L14.2 14.2 L12 22 L9.8 14.2 L2 12 L9.8 9.8 Z" fill="url(#spGeminiGrad)" />
  </svg>
);
const DriveGlyph: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path d="M8.2 3h7.6L22 15h-7.6Z" fill="#34A853" />
    <path d="M8.2 3 2 15l3.4 6L12.6 9Z" fill="#FABB05" transform="translate(-1.2 0)" />
    <path d="M5.4 21h13.2L22 15H8.8Z" fill="#4285F4" />
  </svg>
);
export const BrandLogo: React.FC<{ brand?: string | null; size?: number; className?: string }> = ({ brand, size = 40, className }) => {
  const d = (brand && BRANDS[brand]) || { bg: '#64748B', icon: Database };
  const inner = Math.round(size * 0.58);
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden ${d.ring ? 'rounded-full' : 'rounded-[24%]'} ring-1 ring-line ${className || ''}`}
      style={{ width: size, height: size, background: d.bg }}
      aria-hidden
    >
      {d.glyph === 'wa' ? <WhatsAppGlyph size={inner + 6} />
        : d.glyph === 'telegram' ? <Send size={inner} color="#fff" fill="#fff" style={{ marginLeft: -2, marginTop: 2 }} />
        : d.glyph === 'gemini' ? <GeminiGlyph size={inner + 4} />
        : d.glyph === 'drive' ? <DriveGlyph size={inner + 4} />
        : d.icon ? React.createElement(d.icon, { size: inner, color: d.fg || '#fff' })
        : <span style={{ color: d.fg || '#fff', fontSize: Math.round(size * (d.mono && d.mono.length > 1 ? 0.34 : 0.46)), fontWeight: 800, lineHeight: 1, fontStyle: brand === 'paypal' || brand === 'razorpay' ? 'italic' : 'normal' }}>{d.mono}</span>}
    </span>
  );
};

/* ------------------------------------------------------- misc UI glyphs */
export { Cake, GraduationCap, NotebookPen, Phone, Search, Camera, Check, X, AlertTriangle };
