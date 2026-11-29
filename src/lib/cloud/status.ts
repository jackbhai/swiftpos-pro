import type { ProviderId } from './providers';

/** Ek hi sach: LIVE features kab khulti hain. Provider chuna ho,
 *  sync ON ho, aur aakhri test/sync safal raha ho — teeno zaroori. */
export interface CloudGateState {
  provider: ProviderId;
  enabled: boolean;
  connected: boolean;
}

export const isCloudConnected = (s: CloudGateState): boolean =>
  s.provider !== 'none' && s.enabled && s.connected;

/** Locked screen par dikhane ke liye wajah — user ko saaf pata chale
 *  ki agla kadam kya hai. */
export function cloudLockReason(s: CloudGateState): string {
  if (s.provider === 'none') return 'Abhi koi database nahi juda hai.';
  if (!s.enabled) return 'Database juda hai, par Sync OFF hai.';
  if (!s.connected) return 'Database se connection abhi safal nahi hua hai.';
  return '';
}
