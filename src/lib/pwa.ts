import { toast } from '@/store/ui';

let deferredPrompt: any = null;
let updateReady: ServiceWorkerRegistration | null = null;
let registration: ServiceWorkerRegistration | null = null;
/** true sirf tab jab user ne khud "Abhi update karo" dabaya ho —
 *  controllerchange par reload SIRF isi haal me hoga. Bina iske
 *  naya worker activate ho bhi jaye (dusri tab se) to billing ke
 *  beech zabardasti reload kabhi nahi hoga. */
let applyingUpdate = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const onPwaChange = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const isStandalone = (): boolean => {
  if (typeof window === 'undefined') return false;
  const match = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  return (
    Boolean(match) ||
    Boolean((window.navigator as any)?.standalone) ||
    Boolean(document.referrer?.includes('android-app://'))
  );
};

export const isIOS = (): boolean => {
  if (typeof window === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
};

export const canInstall = () => !!deferredPrompt && !isStandalone();
export const hasUpdate = () => !!updateReady;

export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) {
    if (isIOS()) {
      return false; // Handled by UI modal with iOS instructions
    }
    return false;
  }
  try {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    emit();
    return outcome === 'accepted';
  } catch (e) {
    console.warn('Install prompt error:', e);
    return false;
  }
}

function setUpdateReady(reg: ServiceWorkerRegistration) {
  if (!updateReady) {
    updateReady = reg;
    emit();
  } else {
    updateReady = reg;
  }
}

/** Ek installing worker ko 'installed' (waiting) hone tak dekho. */
function watchInstalling(reg: ServiceWorkerRegistration) {
  const sw = reg.installing;
  if (!sw) return;
  sw.addEventListener('statechange', () => {
    if (sw.state === 'installed' && navigator.serviceWorker.controller) setUpdateReady(reg);
  });
}

/**
 * User ke "Abhi update karo" par: waiting worker ko activate karo.
 * Activation ke baad controllerchange fire hoga aur page reload
 * hoga — sirf program files badlengi, dukaan ka data (IndexedDB /
 * localStorage) jaisa tha waisa rahega.
 */
export function applyUpdate() {
  applyingUpdate = true;
  if (updateReady?.waiting) {
    updateReady.waiting.postMessage({ type: 'SKIP_WAITING' });
    // Safety: kuch browser me controllerchange der se aata hai —
    // 1.2s me na aaye to khud reload (data phir bhi salamat hai,
    // reload sirf page ko naya code deta hai).
    setTimeout(() => window.location.reload(), 1200);
  } else {
    window.location.reload();
  }
}

export type UpdateCheckResult = 'latest' | 'update' | 'offline' | 'unsupported';

/**
 * Taaza jaanch — service worker se abhi puchho ki naya version hai
 * ya nahi. Settings ke "Update check karo" button aur background
 * periodic check dono yahi istemal karte hain.
 *  - 'update'  → naya version mil gaya, waiting me hai (banner /
 *                "Abhi update karo" ke liye updateReady set hai)
 *  - 'latest'  → yahi sabse naya version chal raha hai
 *  - 'offline' → internet nahi, jaanch ho hi nahi payi
 */
export async function checkForUpdate(): Promise<UpdateCheckResult> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return 'unsupported';
  if (!navigator.onLine) return 'offline';
  try {
    const reg = registration ?? (await navigator.serviceWorker.getRegistration());
    if (!reg) return 'unsupported';
    registration = reg;
    // Pehle se waiting pada hai (pichhle session ka download)?
    if (reg.waiting && navigator.serviceWorker.controller) {
      setUpdateReady(reg);
      return 'update';
    }
    // Naya worker install ho raha ho to uske 'installed' hone ka
    // intezaar karo — update() ke turant baad faisla galat hoga.
    const settled = new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (v: boolean) => { if (!done) { done = true; resolve(v); } };
      const check = () => {
        if (reg.waiting) return finish(true);
        const sw = reg.installing;
        if (!sw) return finish(false);
        if (sw.state === 'installed') return finish(true);
        sw.addEventListener('statechange', () => {
          if (sw.state === 'installed') finish(true);
          else if (sw.state === 'redundant') finish(!!reg.waiting);
        });
      };
      reg.addEventListener('updatefound', check);
      setTimeout(() => finish(!!reg.waiting), 10000);
      // update() ke baad koi installing hi nahi → koi update nahi.
      setTimeout(check, 350);
    });
    await reg.update();
    const found = await settled;
    if (found && navigator.serviceWorker.controller) {
      setUpdateReady(reg);
      return 'update';
    }
    return 'latest';
  } catch {
    return 'unsupported';
  }
}

export function initPWA() {
  if (typeof window === 'undefined') return;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    emit();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    emit();
    toast('🎉 SwiftPOS Pro successfully installed!');
  });

  if ('serviceWorker' in navigator && (location.protocol.startsWith('http') || location.hostname === 'localhost')) {
    window.addEventListener('load', async () => {
      try {
        const swUrl = new URL('sw.js', document.baseURI).href;
        const reg = await navigator.serviceWorker.register(swUrl, { scope: './' });
        registration = reg;

        // Pichhle session me download hokar waiting pada update —
        // app khulte hi banner ke liye taiyaar rakho.
        if (reg.waiting && navigator.serviceWorker.controller) setUpdateReady(reg);
        reg.addEventListener('updatefound', () => watchInstalling(reg));
        if (reg.installing) watchInstalling(reg);

        // Khud jaanch: har 30 minute + app dobara saamne aane par.
        // Sirf suchna (banner) aayegi — reload kabhi khud nahi hoga.
        setInterval(() => { checkForUpdate().catch(() => {}); }, 30 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) checkForUpdate().catch(() => {});
        });
      } catch (err) {
        console.warn('SW registration failed:', err);
      }
    });

    // Naya worker tabhi takeover kare jab user ne update apply kiya
    // ho — reload bhi sirf tabhi. Warna page chalta rahega purane
    // code par, banner suchna deta rahega.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (applyingUpdate) window.location.reload();
    });
  }
}
