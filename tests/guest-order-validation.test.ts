/**
 * Guest order VALIDATION (Master Prompt, Dec 2026): qty>0, per-item
 * max, kul lines max, payload size, dukaan (slug) mel — invalid
 * order network par jata hi nahi.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { validateQrOrder, submitQrOrder, QR_ORDER_LIMITS } from '../src/lib/qrorder';
import type { CloudConfig } from '../src/lib/cloud/providers';

const lo = (over: any = {}): any => ({
  id: 'qr_abc', channel: 'qr', guestToken: 'tok123', total: 100, status: 'new',
  lines: [{ id: 'a', productId: 'p1', name: 'Dal', qty: 1, price: 100 }],
  meta: {}, ...over,
});
const line = (over: any = {}) => ({ id: 'a' + Math.random(), productId: 'p1', name: 'Dal', qty: 1, price: 100, ...over });

describe('validateQrOrder — seemayein', () => {
  it('sahi order pass hota hai', () => {
    expect(validateQrOrder(lo())).toBeNull();
    expect(validateQrOrder(lo({ meta: { slug: 'zaffraan' } }), 'zaffraan')).toBeNull();
  });
  it('qty 0 / negative / seema se zyada — reject', () => {
    expect(validateQrOrder(lo({ lines: [line({ qty: 0 })] }))).toBe('bad-qty');
    expect(validateQrOrder(lo({ lines: [line({ qty: -2 })] }))).toBe('bad-qty');
    expect(validateQrOrder(lo({ lines: [line({ qty: QR_ORDER_LIMITS.maxQtyPerLine + 1 })] }))).toBe('bad-qty');
  });
  it('lines ki ginati seema se zyada — reject; khaali order — reject', () => {
    const many = Array.from({ length: QR_ORDER_LIMITS.maxLines + 1 }, () => line());
    expect(validateQrOrder(lo({ lines: many }))).toBe('too-many-lines');
    expect(validateQrOrder(lo({ lines: [] }))).toBe('empty-order');
  });
  it('payload seema se bada — reject', () => {
    expect(validateQrOrder(lo({ lines: [line({ name: 'x'.repeat(40000) })] }))).toBe('payload-too-big');
  });
  it('dukaan (slug) mel na khaye — reject; token na ho — reject', () => {
    expect(validateQrOrder(lo({ meta: { slug: 'dusri-dukaan' } }), 'zaffraan')).toBe('shop-mismatch');
    expect(validateQrOrder(lo({ guestToken: '' }))).toBe('no-order-token');
  });
  it('invalid order submit hota hi nahi — network par ek bhi call nahi', async () => {
    const fetchStub = vi.fn(async () => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchStub);
    const cfg = { provider: 'supabase', url: 'https://x.supabase.co', anonKey: 'k', deviceId: 'd' } as CloudConfig;
    expect(await submitQrOrder(cfg, lo({ lines: [line({ qty: 0 })] }))).toBe(false);
    expect(fetchStub).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
