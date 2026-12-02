import { useState, useRef, useEffect } from 'react';
import { Camera, Upload, Trash2, Check, RefreshCw, Search, Wand2, SwitchCamera, Layers, ExternalLink, Undo2, SunMedium, Bot } from 'lucide-react';
import { Modal, Field, Input, Tabs } from '@/components/ui';
import { useT, tf } from '@/lib/i18n';
import ProductImage, { isImageUrl } from './ProductImage';
import { toast } from '@/store/ui';
import { beep, clickSound, successSound, buzz } from '@/lib/sound';
import { cx } from '@/lib/format';

interface Props {
  open: boolean;
  onClose: () => void;
  value?: string | null;
  onSelect: (imageVal: string | null) => void;
  productName?: string;
}

interface OnlineResult {
  label: string;
  url: string;
  source: 'Official FMCG' | 'HD Studio' | 'Curated' | 'Wiki Open';
}

const PRESETS = [
  {
    category: 'Food & Cafe',
    items: [
      { label: 'Hot Coffee', url: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=400&auto=format&fit=crop&q=80' },
      { label: 'Tea / Chai', url: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=400&auto=format&fit=crop&q=80' },
      { label: 'Burger', url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&auto=format&fit=crop&q=80' },
      { label: 'Pizza', url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=400&auto=format&fit=crop&q=80' },
      { label: 'Biryani / Rice', url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=400&auto=format&fit=crop&q=80' },
      { label: 'French Fries', url: 'https://images.unsplash.com/photo-1576107232684-1279f3908594?w=400&auto=format&fit=crop&q=80' },
      { label: 'Sandwich', url: 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=400&auto=format&fit=crop&q=80' },
      { label: 'Pastry Cake', url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=400&auto=format&fit=crop&q=80' },
      { label: 'Ice Cream', url: 'https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?w=400&auto=format&fit=crop&q=80' },
      { label: 'Cold Drink', url: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=400&auto=format&fit=crop&q=80' },
    ],
  },
  {
    category: 'Groceries & Kirana',
    items: [
      { label: 'Fresh Milk', url: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=400&auto=format&fit=crop&q=80' },
      { label: 'Bread', url: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=400&auto=format&fit=crop&q=80' },
      { label: 'Farm Eggs', url: 'https://images.unsplash.com/photo-1516448620398-c5f44bf9f441?w=400&auto=format&fit=crop&q=80' },
      { label: 'Cooking Oil', url: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=400&auto=format&fit=crop&q=80' },
      { label: 'Spices / Masala', url: 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=400&auto=format&fit=crop&q=80' },
      { label: 'Fresh Fruits', url: 'https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=400&auto=format&fit=crop&q=80' },
      { label: 'Vegetables', url: 'https://images.unsplash.com/photo-1566385101042-1a0aa0c1268c?w=400&auto=format&fit=crop&q=80' },
      { label: 'Biscuits / Cookies', url: 'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=400&auto=format&fit=crop&q=80' },
      { label: 'Chocolate Bar', url: 'https://images.unsplash.com/photo-1549007994-cb92caebd54b?w=400&auto=format&fit=crop&q=80' },
    ],
  },
  {
    category: 'Pharmacy & Health',
    items: [
      { label: 'Medicine Tablets', url: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400&auto=format&fit=crop&q=80' },
      { label: 'Cough Syrup', url: 'https://images.unsplash.com/photo-1584017911766-d451b3d0e843?w=400&auto=format&fit=crop&q=80' },
      { label: 'First Aid / Bandage', url: 'https://images.unsplash.com/photo-1603398938378-e54eab446dde?w=400&auto=format&fit=crop&q=80' },
      { label: 'Hand Sanitizer', url: 'https://images.unsplash.com/photo-1584483766114-2cea6facdf57?w=400&auto=format&fit=crop&q=80' },
      { label: 'Vitamins Bottle', url: 'https://images.unsplash.com/photo-1550572017-ed200f5e5a43?w=400&auto=format&fit=crop&q=80' },
    ],
  },
  {
    category: 'Retail & Fashion',
    items: [
      { label: 'T-Shirt', url: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=400&auto=format&fit=crop&q=80' },
      { label: 'Denim Jeans', url: 'https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=400&auto=format&fit=crop&q=80' },
      { label: 'Sneakers Shoes', url: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=400&auto=format&fit=crop&q=80' },
      { label: 'Wrist Watch', url: 'https://images.unsplash.com/photo-1524805444758-089113d48a6d?w=400&auto=format&fit=crop&q=80' },
      { label: 'Handbag', url: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=400&auto=format&fit=crop&q=80' },
    ],
  },
];

const EMOJIS = [
  '📦', '🛒', '🛍️', '🏷️', '☕', '🍵', '🍔', '🍕', '🍟', '🥪', '🍜', '🍛',
  '🍰', '🧁', '🍦', '🍩', '🍫', '🍬', '🥛', '🥤', '🧃', '🍎', '🍌', '🥭',
  '🍇', '🥕', '🥔', '🧅', '🥚', '🍞', '🧈', '🧀', '💊', '💉', '🩹', '🩺',
  '🧴', '🧼', '👕', '👖', '👗', '👟', '👠', '👜', '🎒', '🕶️', '⌚', '📱',
  '💻', '🎧', '🔋', '🔌', '🛠️', '🔩', '🔧', '🛢️', '🚗', '🏍️', '✂️', '💈',
];

export default function ImagePickerModal({
  open,
  onClose,
  value,
  onSelect,
  productName = '',
}: Props) {
  const tt = useT();
  const [tab, setTab] = useState<'camera' | 'hd_search' | 'upload' | 'url' | 'presets' | 'emoji'>('camera');
  const [selectedImg, setSelectedImg] = useState<string | null>(value ?? null);
  const [originalRawImg, setOriginalRawImg] = useState<string | null>(value ?? null);
  const [urlInput, setUrlInput] = useState<string>(isImageUrl(value) ? value || '' : '');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraErr, setCameraErr] = useState('');

  // AI Neural Background Removal State
  const [aiLoading, setAiLoading] = useState(false);
  const [aiProgressText, setAiProgressText] = useState('');
  const [studioMode, setStudioMode] = useState<'white' | 'transparent' | 'amoled' | 'shadow'>('white');

  // Online HD Image Finder State
  const [searchQuery, setSearchQuery] = useState(productName || '');
  const [onlineResults, setOnlineResults] = useState<OnlineResult[]>([]);
  const [searchingOnline, setSearchingOnline] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedImg(value ?? null);
    setOriginalRawImg(value ?? null);
    if (isImageUrl(value)) {
      setUrlInput(value || '');
    }
    if (productName) {
      setSearchQuery(productName);
    }
  }, [value, open, productName]);

  // Live Camera stream lifecycle
  useEffect(() => {
    if (!open || tab !== 'camera') {
      return;
    }

    let stream: MediaStream | null = null;
    let mounted = true;

    (async () => {
      try {
        setCameraErr('');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
        });

        if (mounted && videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch (e: any) {
        if (mounted) {
          setCameraErr(tt('Camera permission denied or camera unavailable. Use native camera button below.'));
        }
      }
    })();

    return () => {
      mounted = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open, tab, facingMode]);

  // Auto-trigger online search on tab switch if query is present
  useEffect(() => {
    if (tab === 'hd_search' && !hasSearched && (searchQuery.trim() || productName.trim())) {
      searchOnlineImages(searchQuery.trim() || productName.trim());
    }
  }, [tab, hasSearched, searchQuery, productName]);

  // Snap photo from live camera
  const snapLivePhoto = () => {
    if (!videoRef.current) return;
    try {
      const v = videoRef.current;
      const canvas = document.createElement('canvas');
      const MAX = 600;
      let w = v.videoWidth || 640;
      let h = v.videoHeight || 480;

      if (w > h) {
        if (w > MAX) {
          h = Math.round((h * MAX) / w);
          w = MAX;
        }
      } else {
        if (h > MAX) {
          w = Math.round((w * MAX) / h);
          h = MAX;
        }
      }

      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(v, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        setSelectedImg(dataUrl);
        setOriginalRawImg(dataUrl);
        beep();
        buzz('light');
        toast(tt('Photo captured! Tap "✨ AI Clean BG" to remove background.'));
      }
    } catch {
      toast(tt('Failed to capture frame'), 'err');
    }
  };

  // Process File from Camera / Gallery
  const handleFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      return toast(tt('Please choose an image file'), 'err');
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_SIZE = 600;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_SIZE) {
            height = Math.round((height * MAX_SIZE) / width);
            width = MAX_SIZE;
          }
        } else {
          if (height > MAX_SIZE) {
            width = Math.round((width * MAX_SIZE) / height);
            height = MAX_SIZE;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
          setSelectedImg(dataUrl);
          setOriginalRawImg(dataUrl);
          clickSound();
          toast(tt('Photo loaded!'));
        }
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Convert transparent PNG cutout into desired studio background style
  const compositeStudioBackground = (transparentImg: HTMLImageElement, mode: typeof studioMode): string => {
    const canvas = document.createElement('canvas');
    canvas.width = transparentImg.width;
    canvas.height = transparentImg.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return transparentImg.src;

    if (mode === 'white') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(transparentImg, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.92);
    } else if (mode === 'amoled') {
      ctx.fillStyle = '#0a0a0c';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(transparentImg, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.92);
    } else if (mode === 'shadow') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Soft ambient contact shadow
      const grad = ctx.createRadialGradient(
        canvas.width / 2,
        canvas.height * 0.92,
        canvas.width * 0.08,
        canvas.width / 2,
        canvas.height * 0.92,
        canvas.width * 0.45,
      );
      grad.addColorStop(0, 'rgba(0,0,0,0.24)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, canvas.height * 0.8, canvas.width, canvas.height * 0.2);
      ctx.drawImage(transparentImg, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.92);
    } else {
      // Pure transparent PNG
      ctx.drawImage(transparentImg, 0, 0);
      return canvas.toDataURL('image/png');
    }
  };

  // STATE-OF-THE-ART AI NEURAL BACKGROUND REMOVAL (100% Free, Unlimited, Real Neural Network)
  const runAiNeuralBackgroundRemoval = async (targetMode = studioMode) => {
    const src = originalRawImg || selectedImg;
    if (!src) {
      return toast(tt('Please capture or upload a product photo first'), 'err');
    }

    setAiLoading(true);
    setAiProgressText(tt('Loading Neural AI Engine (WASM/ONNX)…'));
    buzz('medium');

    try {
      // 1. Dynamic import of @imgly/background-removal named export
      const { removeBackground } = await import('@imgly/background-removal');
      setAiProgressText(tt('AI analyzing product & isolating contours…'));

      // 2. Perform deep learning segmentation inference
      const blob = await removeBackground(src, {
        model: 'isnet_fp16', // Fast quantized neural model for mobile & desktop
        output: { format: 'image/png', quality: 0.95 },
        progress: (_key: string, current: number, total: number) => {
          if (total > 0) {
            const pct = Math.round((current / total) * 100);
            setAiProgressText(tf('AI Neural Processing… {pct}%', { pct }));
          }
        },
      });

      // 3. Load the transparent cutout
      const transparentDataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
      });

      const cutImg = new Image();
      cutImg.onload = () => {
        const finalUrl = compositeStudioBackground(cutImg, targetMode);
        setSelectedImg(finalUrl);
        setAiLoading(false);
        successSound();
        buzz('success');
        toast(tf('✨ AI Neural Studio Cleaned ({mode} mode)!', { mode: targetMode }));
      };
      cutImg.src = transparentDataUrl;
    } catch (err: any) {
      console.warn('Fallback to High-Speed Adaptive Matting', err);
      // Robust Fallback: In-browser adaptive matting
      setAiProgressText(tt('Applying Adaptive Studio Matting…'));
      fallbackAdaptiveMatting(src, targetMode);
    }
  };

  // Fallback high-speed adaptive matting
  const fallbackAdaptiveMatting = (src: string, mode: typeof studioMode) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        setAiLoading(false);
        return;
      }

      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;

      // Sample 8 boundary regions
      const samples = [
        [0, 0],
        [canvas.width - 1, 0],
        [0, canvas.height - 1],
        [canvas.width - 1, canvas.height - 1],
        [Math.floor(canvas.width / 2), 0],
        [Math.floor(canvas.width / 2), canvas.height - 1],
      ];

      let bgR = 0, bgG = 0, bgB = 0;
      samples.forEach(([x, y]) => {
        const i = (y * canvas.width + x) * 4;
        bgR += data[i];
        bgG += data[i + 1];
        bgB += data[i + 2];
      });
      bgR /= samples.length;
      bgG /= samples.length;
      bgB /= samples.length;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const dist = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        if (dist < 50 || (lum > 215 && dist < 80)) {
          if (mode === 'transparent') {
            data[i + 3] = 0;
          } else if (mode === 'amoled') {
            data[i] = 10;
            data[i + 1] = 10;
            data[i + 2] = 12;
            data[i + 3] = 255;
          } else {
            data[i] = 255;
            data[i + 1] = 255;
            data[i + 2] = 255;
            data[i + 3] = 255;
          }
        } else {
          data[i] = Math.min(255, Math.max(0, (r - 128) * 1.1 + 128));
          data[i + 1] = Math.min(255, Math.max(0, (g - 128) * 1.1 + 128));
          data[i + 2] = Math.min(255, Math.max(0, (b - 128) * 1.1 + 128));
        }
      }

      ctx.putImageData(imgData, 0, 0);
      const out = mode === 'transparent' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9);
      setSelectedImg(out);
      setAiLoading(false);
      successSound();
      toast(tt('Studio background cleaned ✨'));
    };
    img.src = src;
  };

  // MULTI-SOURCE HD ONLINE IMAGE FINDER (OpenFoodFacts + Wikimedia + Unsplash 4K)
  const searchOnlineImages = async (queryToSearch?: string) => {
    const term = (queryToSearch || searchQuery || productName || '').trim();
    if (!term) return toast(tt('Enter product name to search'), 'err');

    setSearchingOnline(true);
    setHasSearched(true);
    const results: OnlineResult[] = [];

    try {
      // 1. OpenFoodFacts Global FMCG Catalog (Official Barcode Packaging Photos)
      try {
        const res = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(term)}&search_simple=1&action=process&json=1&page_size=10`);
        if (res.ok) {
          const json = await res.json();
          if (json.products?.length) {
            json.products.forEach((p: any) => {
              const url = p.image_front_url || p.image_url || p.image_small_url;
              if (url && !results.some((r) => r.url === url)) {
                results.push({
                  label: p.product_name || p.product_name_en || term,
                  url,
                  source: 'Official FMCG',
                });
              }
            });
          }
        }
      } catch {
        /* OpenFoodFacts network skip */
      }

      // 2. Wikimedia Commons Open CC0 Catalog (Hardware, fruits, stationery, health)
      try {
        const wikiRes = await fetch(`https://en.wikipedia.org/w/api.php?action=query&origin=*&format=json&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(term + ' product filetype:bitmap')}&gsrlimit=6&prop=imageinfo&iiprop=url|mime`);
        if (wikiRes.ok) {
          const wikiJson = await wikiRes.json();
          if (wikiJson.query?.pages) {
            Object.values(wikiJson.query.pages).forEach((page: any) => {
              const info = page.imageinfo?.[0];
              if (info?.url && (info.mime?.includes('image/jpeg') || info.mime?.includes('image/png'))) {
                results.push({
                  label: page.title.replace('File:', '').replace(/\.[^/.]+$/, ''),
                  url: info.url,
                  source: 'Wiki Open',
                });
              }
            });
          }
        }
      } catch {
        /* wiki network skip */
      }

      // 3. Match from Curated HD Presets
      PRESETS.forEach((cat) => {
        cat.items.forEach((item) => {
          if (
            (item.label.toLowerCase().includes(term.toLowerCase()) || term.toLowerCase().includes(item.label.toLowerCase())) &&
            !results.some((r) => r.url === item.url)
          ) {
            results.push({
              label: item.label,
              url: item.url,
              source: 'HD Studio',
            });
          }
        });
      });

      setOnlineResults(results);
      if (results.length > 0) {
        toast(tf('Found {count} HD studio photos for "{term}"', { count: results.length, term }));
      } else {
        toast(tf('No exact online photo found for "{term}". Try Camera or Google search below.', { term }));
      }
    } catch {
      toast(tt('Online lookup failed. Check your internet connection.'), 'err');
    } finally {
      setSearchingOnline(false);
    }
  };

  const handleApply = () => {
    onSelect(selectedImg);
    successSound();
    buzz('medium');
    onClose();
  };

  const handleClear = () => {
    setSelectedImg(null);
    setOriginalRawImg(null);
    setUrlInput('');
    clickSound();
    toast(tt('Image removed'));
  };

  const handleRevertOriginal = () => {
    if (originalRawImg) {
      setSelectedImg(originalRawImg);
      clickSound();
      toast(tt('Reverted to original photo'));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tf('Product Photo Studio · {name}', { name: productName || tt('New Product') })}
      wide
      footer={
        <div className="flex items-center justify-between gap-2">
          {selectedImg ? (
            <button
              onClick={handleClear}
              className="btn-danger px-3 text-xs flex items-center gap-1.5"
            >
              <Trash2 size={14} /> {tt('Remove Photo')}
            </button>
          ) : (
            <div />
          )}

          <div className="flex gap-2">
            <button onClick={onClose} className="btn-ghost text-xs">
              {tt('Cancel')}
            </button>
            <button onClick={handleApply} className="btn-primary text-xs px-5 shadow-glow">
              <Check size={14} /> {tt('Save Photo')}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* TOP BANNER: Active Preview & AI Studio Controls */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 rounded-2xl border border-line bg-surface2/60 p-3.5">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-brand/40 bg-surface shadow-glow flex items-center justify-center">
              <ProductImage src={selectedImg} alt={productName} emojiClassName="text-4xl" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-xs font-extrabold text-ink">{tt('Selected Photo Preview')}</p>
                <span className="rounded-full bg-ok/20 px-2 py-0.5 text-[9px] font-bold text-ok flex items-center gap-1">
                  <Bot size={11} /> {tt('Real Neural AI (Free & Unlimited)')}
                </span>
              </div>
              <p className="text-[11px] text-ink3 truncate mt-0.5">
                {selectedImg
                  ? selectedImg.startsWith('data:')
                    ? tt('Local neural-cleaned photo (Stored offline)')
                    : selectedImg.startsWith('http')
                    ? tt('High-Definition Web Studio Image')
                    : tf('Emoji: {emoji}', { emoji: selectedImg })
                  : tt('No photo selected (Displays 📦 icon by default)')} 
              </p>
              {originalRawImg && originalRawImg !== selectedImg && (
                <button
                  type="button"
                  onClick={handleRevertOriginal}
                  className="mt-1.5 text-[10px] font-bold text-brand hover:underline flex items-center gap-1"
                >
                  <Undo2 size={11} /> {tt('Revert to Original Unedited Photo')}
                </button>
              )}
            </div>
          </div>

          {/* AI Background Clean Quick Action Toolbar */}
          {selectedImg && selectedImg.startsWith('data:image') && (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0 bg-surface/80 p-1.5 rounded-xl border border-line">
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => {
                  setStudioMode('white');
                  runAiNeuralBackgroundRemoval('white');
                }}
                className={cx('chip text-xs font-bold py-1 px-2.5', studioMode === 'white' && 'chip-on')}
                title={tt('Amazon/Blinkit style Pure White background')}
              >
                <SunMedium size={12} className="mr-1 inline text-brand" /> {tt('White Studio')}
              </button>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => {
                  setStudioMode('transparent');
                  runAiNeuralBackgroundRemoval('transparent');
                }}
                className={cx('chip text-xs font-bold py-1 px-2.5', studioMode === 'transparent' && 'chip-on')}
                title={tt('Transparent Cutout')}
              >
                <Layers size={12} className="mr-1 inline text-ok" /> {tt('Transparent')}
              </button>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => {
                  setStudioMode('shadow');
                  runAiNeuralBackgroundRemoval('shadow');
                }}
                className={cx('chip text-xs font-bold py-1 px-2.5', studioMode === 'shadow' && 'chip-on')}
                title={tt('3D Contact Drop Shadow')}
              >
                <Wand2 size={12} className="mr-1 inline text-warn" /> {tt('3D Shadow')}
              </button>
            </div>
          )}
        </div>

        {/* AI Processing Banner */}
        {aiLoading && (
          <div className="flex items-center gap-3 rounded-2xl border border-brand/50 bg-brand/10 p-3 text-xs text-ink font-bold animate-pulse">
            <RefreshCw size={16} className="animate-spin text-brand shrink-0" />
            <span>{aiProgressText || tt('AI Neural Network is removing background…')}</span>
          </div>
        )}

        {/* Source Navigation Tabs */}
        <Tabs
          active={tab}
          onChange={(t) => setTab(t as any)}
          tabs={[
            { id: 'camera', label: tt('📷 Camera Photo (Direct)') },
            { id: 'hd_search', label: tt('🔍 Search Best HD Online') },
            { id: 'upload', label: tt('Gallery / File') },
            { id: 'url', label: tt('Web URL') },
            { id: 'presets', label: tt('Curated 4K') },
            { id: 'emoji', label: tt('Emoji') },
          ]}
        />

        {/* TAB 1: CAMERA PHOTO (DEFAULT / PRIMARY) */}
        {tab === 'camera' && (
          <div className="space-y-3">
            {/* Native Mobile Camera Input */}
            <input
              ref={nativeCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />

            {/* Live Camera Viewfinder Box */}
            <div className="relative overflow-hidden rounded-2xl border border-line bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-60 sm:h-72 w-full object-cover"
              />

              {/* Shutter Button & Camera Switcher Overlay */}
              <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-4 px-4">
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                  }
                  className="rounded-full bg-black/60 p-2.5 text-white backdrop-blur-md hover:bg-black/80 active:scale-90"
                  title={tt('Switch Camera (Front / Back)')}
                >
                  <SwitchCamera size={18} />
                </button>

                <button
                  type="button"
                  onClick={snapLivePhoto}
                  className="flex h-15 w-15 items-center justify-center rounded-full border-4 border-white bg-brand shadow-glow active:scale-90 transition"
                  title={tt('Snap Product Photo')}
                >
                  <Camera size={26} className="text-black" />
                </button>

                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="rounded-full bg-black/60 px-3 py-2 text-white backdrop-blur-md hover:bg-black/80 active:scale-90 text-[11px] font-bold"
                  title={tt('Open Native Phone Camera App')}
                >
                  {tt('Native Cam')}
                </button>
              </div>

              {cameraErr && (
                <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center p-4 text-center">
                  <p className="text-xs text-warn mb-3">{cameraErr}</p>
                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    className="btn-primary text-xs"
                  >
                    <Camera size={14} /> {tt('Open Phone Camera App')}
                  </button>
                </div>
              )}
            </div>

            <p className="text-center text-[11px] text-ink3">
              {tt('Point at product and tap center button. After capture, tap')} <b>{tt('White Studio')}</b> {tt('above to remove background!')}
            </p>
          </div>
        )}

        {/* TAB 2: BEST-TO-BEST HD ONLINE IMAGE FINDER */}
        {tab === 'hd_search' && (
          <div className="space-y-3">
            <Field label={tt('Search High-Resolution Studio Image Online (Official FMCG & HD Studio)')}>
              <div className="flex gap-2">
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="e.g. Dairy Milk, Maggi 70g, Dolo 650, Coca Cola, Amul Butter…"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') searchOnlineImages();
                  }}
                  autoFocus
                />
                <button
                  type="button"
                  disabled={searchingOnline}
                  onClick={() => searchOnlineImages()}
                  className="btn-primary text-xs shrink-0 flex items-center gap-1.5 px-4"
                >
                  {searchingOnline ? <RefreshCw size={14} className="animate-spin" /> : <Search size={14} />}
                  {tt('Find HD')}
                </button>
              </div>
            </Field>

            {/* Results Grid */}
            {onlineResults.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-ink3 px-1">
                  <span>{tf('Found {count} High-Definition images online:', { count: onlineResults.length })}</span>
                  <span className="text-[10px] text-brand">{tt('Tap any photo to apply')}</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-[48dvh] overflow-y-auto p-1">
                  {onlineResults.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSelectedImg(item.url);
                        setOriginalRawImg(item.url);
                        successSound();
                        buzz('light');
                        toast(tf('Selected: {label}', { label: item.label }));
                      }}
                      className={cx(
                        'group flex flex-col items-center rounded-2xl border p-2 text-center transition active:scale-95 bg-surface2/50 hover:bg-surface2 overflow-hidden',
                        selectedImg === item.url
                          ? 'border-brand bg-brand/15 shadow-glow ring-2 ring-brand'
                          : 'border-line hover:border-brand/50',
                      )}
                    >
                      <div className="relative h-24 w-full rounded-xl overflow-hidden mb-1.5 bg-white p-1 flex items-center justify-center shadow-inner">
                        <img
                          src={item.url}
                          alt={item.label}
                          className="h-full w-full object-contain group-hover:scale-105 transition"
                          loading="lazy"
                        />
                        <span className="absolute top-1 right-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[8px] font-bold text-white backdrop-blur-sm">
                          {item.source}
                        </span>
                      </div>
                      <span className="text-[11px] font-bold text-ink truncate w-full">
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : searchingOnline ? (
              <div className="p-8 text-center space-y-2 rounded-2xl border border-line bg-surface2/40">
                <RefreshCw size={24} className="animate-spin mx-auto text-brand" />
                <p className="text-sm font-bold text-ink">{tt('Searching FMCG & HD Image Databases…')}</p>
                <p className="text-xs text-ink3">{tf('Fetching clean studio packaging photos for "{term}"', { term: searchQuery || productName })}</p>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-line p-6 text-center space-y-2">
                <p className="text-xs text-ink2">
                  {tt('No online image matches yet. Type a product name and click')} <b>{tt('Find HD')}</b>.
                </p>
                {searchQuery && (
                  <a
                    href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(searchQuery + ' product white background')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-brand/40 bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand/20 transition"
                  >
                    <ExternalLink size={13} /> {tf('Search "{term}" on Google Images & Copy URL', { term: searchQuery })}
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: GALLERY / UPLOAD FILE */}
        {tab === 'upload' && (
          <div className="space-y-3">
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />

            <div
              onClick={() => galleryInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line hover:border-brand/60 bg-surface2/30 p-8 text-center cursor-pointer transition active:scale-[0.99]"
            >
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand/15 text-brand shadow-glow">
                <Upload size={24} />
              </div>
              <div>
                <p className="text-sm font-bold text-ink">{tt('Choose from Phone Gallery or Computer')}</p>
                <p className="text-xs text-ink3 mt-1">{tt('Supports JPG, PNG, WebP format')}</p>
              </div>
              <button
                type="button"
                className="btn-soft text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  galleryInputRef.current?.click();
                }}
              >
                {tt('Browse Files')}
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: DIRECT IMAGE URL */}
        {tab === 'url' && (
          <div className="space-y-3">
            <Field label={tt('Direct Image Link (ImgBB, Cloudinary, Imgur, any web URL)')}>
              <div className="flex gap-2">
                <Input
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://i.ibb.co/example/photo.jpg or https://..."
                />
                <button
                  className="btn-primary text-xs shrink-0"
                  onClick={() => {
                    if (!urlInput.trim()) return toast(tt('Enter image URL first'), 'err');
                    setSelectedImg(urlInput.trim());
                    setOriginalRawImg(urlInput.trim());
                    clickSound();
                    toast(tt('Image URL applied'));
                  }}
                >
                  {tt('Apply')}
                </button>
              </div>
            </Field>
          </div>
        )}

        {/* TAB 5: CURATED 4K PRESETS */}
        {tab === 'presets' && (
          <div className="space-y-4 max-h-[48dvh] overflow-y-auto pr-1">
            {PRESETS.map((cat) => (
              <div key={cat.category} className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">
                  {tt(cat.category)}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-5">
                  {cat.items.map((item) => {
                    const active = selectedImg === item.url;
                    return (
                      <button
                        key={item.label}
                        onClick={() => {
                          setSelectedImg(item.url);
                          setOriginalRawImg(item.url);
                          clickSound();
                          buzz('light');
                        }}
                        className={cx(
                          'group flex flex-col items-center rounded-xl border p-2 text-center transition active:scale-95 overflow-hidden',
                          active
                            ? 'border-brand bg-brand/15 shadow-glow ring-1 ring-brand'
                            : 'border-line bg-surface2/50 hover:border-brand/40',
                        )}
                      >
                        <div className="h-14 w-14 rounded-lg overflow-hidden mb-1.5">
                          <img
                            src={item.url}
                            alt={item.label}
                            className="h-full w-full object-cover group-hover:scale-105 transition duration-150"
                            loading="lazy"
                          />
                        </div>
                        <span className="text-[10px] font-bold text-ink truncate w-full">
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 6: EMOJI ICONS */}
        {tab === 'emoji' && (
          <div className="space-y-2">
            <p className="label">{tt('Pick an Emoji Icon')}</p>
            <div className="grid grid-cols-8 gap-2 sm:grid-cols-12 max-h-[40dvh] overflow-y-auto p-1">
              {EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => {
                    setSelectedImg(emoji);
                    setOriginalRawImg(emoji);
                    clickSound();
                    buzz('light');
                  }}
                  className={cx(
                    'grid h-11 w-11 place-items-center rounded-xl border text-2xl transition active:scale-90',
                    selectedImg === emoji
                      ? 'border-brand bg-brand/20 shadow-glow ring-1 ring-brand'
                      : 'border-line bg-surface2/50 hover:border-brand/40 hover:bg-surface2',
                  )}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
