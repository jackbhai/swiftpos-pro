import type { PayMode } from '@/db/types';

/**
 * Payment-mode selection is a single-value state: exactly one mode is
 * active at any time. Selecting "Split Pay" therefore always deselects
 * "Cash" (and vice versa) — the reducer below is the only way the
 * selection changes, which makes the mutual exclusion testable.
 */
export function selectPayMode(_current: PayMode, next: PayMode): PayMode {
  return next;
}

export function isPayModeActive(selected: PayMode, mode: PayMode): boolean {
  return selected === mode;
}

export const PAY_MODE_IDS: PayMode[] = ['cash', 'upi', 'card', 'wallet', 'credit', 'split'];
