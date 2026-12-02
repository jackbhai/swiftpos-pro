import { useState, useEffect } from 'react';
import { cx } from '@/lib/format';
import {
  Package, ShoppingCart, ShoppingBag, Tag, Coffee, CupSoda, Pizza, Sandwich, CakeSlice, Cake,
  IceCreamCone, Donut, Candy, Milk, Apple, Banana, Carrot, Salad, Egg, Croissant, Pill, Syringe,
  Bandage, Stethoscope, SprayCan, Shirt, Footprints, Glasses, Watch, Smartphone, Laptop,
  Headphones, BatteryCharging, Plug, Wrench, Hammer, Car, Bike, Scissors, Gift, Popcorn,
  GlassWater, Soup, UtensilsCrossed, ChefHat, Sparkles, Heart, Star, Zap, Store, Snowflake,
  Pencil, Brush, type LucideIcon,
} from 'lucide-react';
import { t } from '@/lib/i18n';

interface Props {
  src?: string | null;
  alt?: string;
  className?: string;
  emojiClassName?: string;
  fallbackEmoji?: string;
}

export function isImageUrl(str?: string | null): boolean {
  if (!str || typeof str !== 'string') return false;
  const s = str.trim();
  return (
    s.startsWith('http://') ||
    s.startsWith('https://') ||
    s.startsWith('data:image/') ||
    s.startsWith('blob:') ||
    s.startsWith('./') ||
    s.startsWith('/')
  );
}

/** Product ke liye bane hue SVG icons — owner rule: emoji nahi, icons chalenge.
 * Product ki image value 'icon:<Name>' ki shakal me save hoti hai. */
export const PRODUCT_ICONS: Record<string, LucideIcon> = {
  Package,
  ShoppingCart,
  ShoppingBag,
  Tag,
  Coffee,
  CupSoda,
  Pizza,
  Sandwich,
  CakeSlice,
  Cake,
  IceCreamCone,
  Donut,
  Candy,
  Milk,
  Apple,
  Banana,
  Carrot,
  Salad,
  Egg,
  Croissant,
  Pill,
  Syringe,
  Bandage,
  Stethoscope,
  SprayCan,
  Shirt,
  Footprints,
  Glasses,
  Watch,
  Smartphone,
  Laptop,
  Headphones,
  BatteryCharging,
  Plug,
  Wrench,
  Hammer,
  Car,
  Bike,
  Scissors,
  Gift,
  Popcorn,
  GlassWater,
  Soup,
  UtensilsCrossed,
  ChefHat,
  Sparkles,
  Heart,
  Star,
  Zap,
  Store,
  Snowflake,
  Pencil,
  Brush
};
export const PRODUCT_ICON_NAMES = Object.keys(PRODUCT_ICONS);

/** Purane saved emoji wale product images ke liye — dikhane ke samay icon me
 * badal jata hai, dukaan-daar ka data chheda nahi jata. (Keys unicode-escape
 * me hain taaki source me emoji na rahe.) */
const LEGACY_EMOJI_ICON: Record<string, string> = {
  '\u{1f4e6}': 'Package',
  '\u{1f6d2}': 'ShoppingCart',
  '\u{1f6cd}\ufe0f': 'ShoppingBag',
  '\u{1f6cd}': 'ShoppingBag',
  '\u{1f3f7}\ufe0f': 'Tag',
  '\u{1f3f7}': 'Tag',
  '\u2615': 'Coffee',
  '\u{1f375}': 'CupSoda',
  '\u{1f354}': 'Sandwich',
  '\u{1f355}': 'Pizza',
  '\u{1f35f}': 'Popcorn',
  '\u{1f96a}': 'Sandwich',
  '\u{1f35c}': 'Soup',
  '\u{1f35b}': 'UtensilsCrossed',
  '\u{1f370}': 'CakeSlice',
  '\u{1f9c1}': 'Cake',
  '\u{1f366}': 'IceCreamCone',
  '\u{1f369}': 'Donut',
  '\u{1f36b}': 'Candy',
  '\u{1f36c}': 'Candy',
  '\u{1f95b}': 'Milk',
  '\u{1f964}': 'CupSoda',
  '\u{1f9c3}': 'CupSoda',
  '\u{1f34e}': 'Apple',
  '\u{1f34c}': 'Banana',
  '\u{1f96d}': 'Apple',
  '\u{1f347}': 'Apple',
  '\u{1f955}': 'Carrot',
  '\u{1f954}': 'Salad',
  '\u{1f9c5}': 'Salad',
  '\u{1f95a}': 'Egg',
  '\u{1f35e}': 'Croissant',
  '\u{1f9c8}': 'Milk',
  '\u{1f9c0}': 'Package',
  '\u{1f48a}': 'Pill',
  '\u{1f489}': 'Syringe',
  '\u{1fa79}': 'Bandage',
  '\u{1fa7a}': 'Stethoscope',
  '\u{1f9f4}': 'SprayCan',
  '\u{1f9fc}': 'SprayCan',
  '\u{1f455}': 'Shirt',
  '\u{1f456}': 'Shirt',
  '\u{1f457}': 'Shirt',
  '\u{1f45f}': 'Footprints',
  '\u{1f460}': 'Footprints',
  '\u{1f45c}': 'ShoppingBag',
  '\u{1f392}': 'ShoppingBag',
  '\u{1f576}\ufe0f': 'Glasses',
  '\u{1f576}': 'Glasses',
  '\u231a': 'Watch',
  '\u{1f4f1}': 'Smartphone',
  '\u{1f4bb}': 'Laptop',
  '\u{1f3a7}': 'Headphones',
  '\u{1f50b}': 'BatteryCharging',
  '\u{1f50c}': 'Plug',
  '\u{1f6e0}\ufe0f': 'Wrench',
  '\u{1f6e0}': 'Wrench',
  '\u{1f529}': 'Wrench',
  '\u{1f527}': 'Wrench',
  '\u{1f6e2}\ufe0f': 'Package',
  '\u{1f6e2}': 'Package',
  '\u{1f697}': 'Car',
  '\u{1f3cd}\ufe0f': 'Bike',
  '\u{1f3cd}': 'Bike',
  '\u2702\ufe0f': 'Scissors',
  '\u2702': 'Scissors',
  '\u{1f488}': 'Scissors',
  '\u{1f37f}': 'Popcorn',
  '\u{1f9f9}': 'Brush',
  '\u270f\ufe0f': 'Pencil',
  '\u270f': 'Pencil',
  '\u{1f9ca}': 'Snowflake',
  '\u2b50': 'Star',
  '\u{1f381}': 'Gift',
  '\u26a1': 'Zap',
  '\u{1f3ea}': 'Store'
};

export function productIconName(src?: string | null): string | null {
  if (!src || isImageUrl(src)) return null;
  const s = src.trim();
  if (s.startsWith('icon:')) { const n = s.slice(5); return PRODUCT_ICONS[n] ? n : 'Package'; }
  return LEGACY_EMOJI_ICON[s] || 'Package';
}

export const ProductIconGlyph: React.FC<{ name: string; size?: number; className?: string }> = ({ name, size = 24, className }) => {
  const I = PRODUCT_ICONS[name] || Package;
  return <I size={size} className={className} aria-hidden />;
};

function sizeFromClass(cls?: string): number {
  if (!cls) return 24;
  if (cls.includes('text-5xl')) return 44;
  if (cls.includes('text-4xl')) return 34;
  if (cls.includes('text-3xl')) return 29;
  if (cls.includes('text-2xl')) return 24;
  if (cls.includes('text-xl')) return 20;
  if (cls.includes('text-lg')) return 18;
  return 24;
}

export default function ProductImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  emojiClassName = 'text-2xl',
}: Props) {
  const [hasError, setHasError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setHasError(false);
    setLoaded(false);
  }, [src]);

  const isImg = isImageUrl(src);

  if (isImg && !hasError && src) {
    return (
      <div className="relative h-full w-full overflow-hidden rounded-xl bg-surface2/60 flex items-center justify-center">
        {!loaded && (
          <div className="absolute inset-0 flex items-center justify-center text-ink3 text-xs animate-pulse">
            <Package size={18} className="opacity-40" />
          </div>
        )}
        <img
          src={src}
          alt={alt ?? t('Product')}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setHasError(true)}
          className={cx(
            className,
            'transition-opacity duration-200',
            loaded ? 'opacity-100' : 'opacity-0',
          )}
        />
      </div>
    );
  }

  const iconName = productIconName(src) || 'Package';
  return (
    <div className="flex h-full w-full items-center justify-center select-none text-ink2">
      <ProductIconGlyph name={iconName} size={sizeFromClass(emojiClassName)} />
    </div>
  );
}
