/**
 * Unified native runtime bridge for Desktop (Electron) & Mobile (Capacitor).
 * Keeps web/PWA 100% zero-dependency while unlocking native silent printing,
 * multi-monitor customer display, and local disk backups when packaged.
 */
export interface SwiftPosNativeApi {
  platform: string;
  version: string;
  printHTML: (html: string, silent?: boolean) => Promise<{ ok: boolean; error?: string }>;
  openCustomerDisplay: () => Promise<{ ok: boolean }>;
  saveBackupToDisk: (filename: string, json: string) => Promise<{ ok: boolean; path?: string; error?: string }>;
  getPrinters: () => Promise<{ name: string; isDefault: boolean }[]>;
}

declare global {
  interface Window {
    swiftposNative?: SwiftPosNativeApi;
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }
}

export const isDesktopApp = (): boolean =>
  typeof window !== 'undefined' && !!window.swiftposNative;

export const isCapacitorApp = (): boolean =>
  typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();

export const runtimeLabel = (): 'desktop' | 'mobile-app' | 'web' =>
  isDesktopApp() ? 'desktop' : isCapacitorApp() ? 'mobile-app' : 'web';

export async function nativePrintHTML(html: string, silent = true): Promise<boolean> {
  if (!isDesktopApp()) return false;
  try {
    const res = await window.swiftposNative!.printHTML(html, silent);
    return !!res?.ok;
  } catch {
    return false;
  }
}

export async function openDesktopCustomerDisplay(): Promise<boolean> {
  if (!isDesktopApp()) return false;
  try {
    const res = await window.swiftposNative!.openCustomerDisplay();
    return !!res?.ok;
  } catch {
    return false;
  }
}

export async function saveDesktopBackup(filename: string, json: string): Promise<string | null> {
  if (!isDesktopApp()) return null;
  try {
    const res = await window.swiftposNative!.saveBackupToDisk(filename, json);
    return res?.ok ? (res.path || filename) : null;
  } catch {
    return null;
  }
}
