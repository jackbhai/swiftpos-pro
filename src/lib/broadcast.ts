/**
 * Multi-tab real-time sync via BroadcastChannel.
 * Keeps settings, active cart, and invoice-sequence updates synchronized
 * across open browser tabs on the same counter device.
 */
const CHANNEL_NAME = 'swiftpos-tab-sync';

export type TabEvent =
  | { type: 'settings-sync' }
  | { type: 'cart-sync' }
  | { type: 'sale-done'; invoiceNo: string };

const tabId = Math.random().toString(36).slice(2);
let bc: BroadcastChannel | null = null;

function channel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!bc) bc = new BroadcastChannel(CHANNEL_NAME);
  return bc;
}

export function broadcastTabEvent(ev: TabEvent): void {
  try {
    channel()?.postMessage({ ...ev, from: tabId });
  } catch { /* non-fatal in restricted contexts */ }
}

export function listenTabEvents(handler: (ev: TabEvent) => void): () => void {
  const ch = channel();
  if (!ch) return () => {};
  const onMsg = (e: MessageEvent) => {
    const d = e.data;
    if (!d || d.from === tabId) return;
    handler(d as TabEvent);
  };
  ch.addEventListener('message', onMsg);
  return () => ch.removeEventListener('message', onMsg);
}
