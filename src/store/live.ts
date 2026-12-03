import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { LiveOrder } from '@/db/types';

export type DeviceRole = 'billing' | 'kitchen' | 'counter' | 'board' | 'packing' | 'worker';

export const ROLE_LABELS: Record<DeviceRole, string> = {
  billing: ' Billing counter (aam POS)',
  kitchen: ' Kitchen / banane wali screen',
  counter: ' Counter screen (apna station)',
  board: ' Badi TV — order status board',
  packing: ' Packing counter',
  worker: ' Worker screen (stylist / mechanic)',
};

interface LiveStore {
  /* device setup (persisted) */
  role: DeviceRole;
  myStation: string;
  /** category → station mapping (product par station na ho to) */
  stationByCategory: Record<string, string>;
  /* runtime feed state */
  orders: LiveOrder[];
  feedMode: 'off' | 'realtime' | 'polling';
  feedError: string;
  lastFeedAt: number;
  /** POS bill-link: counter ne kisi live order ka 'Bill banao'
   * dabakar cart load kiya ho to us order ki id yahan rehti hai —
   * bill bante hi sale usi order se jud jata hai (stage 5).
   * Persist NAHI hota; sirf isi session ke liye. */
  billForOrderId?: string;
  billForOrderTs?: number;
  set: (p: Partial<LiveStore>) => void;
  setOrders: (orders: LiveOrder[]) => void;
  upsertOrder: (o: LiveOrder) => void;
}

export const useLive = create<LiveStore>()(
  persist(
    (set, get) => ({
      role: 'billing',
      myStation: '',
      stationByCategory: {},
      orders: [],
      feedMode: 'off',
      feedError: '',
      lastFeedAt: 0,
      set: (p) => set(p as any),
      setOrders: (orders) => set({ orders, lastFeedAt: Date.now() }),
      upsertOrder: (o) => {
        const cur = get().orders;
        const i = cur.findIndex((x) => x.id === o.id);
        const next = i >= 0 ? cur.map((x) => (x.id === o.id ? o : x)) : [o, ...cur];
        set({ orders: next.slice(0, 300), lastFeedAt: Date.now() });
      },
    }),
    {
      name: 'swiftpos-live',
      partialize: (s) => ({ role: s.role, myStation: s.myStation, stationByCategory: s.stationByCategory }) as any,
    },
  ),
);

/** Aaj ke khule (band na hue) live orders — purane din ka board par na atke. */
export const openOrders = (orders: LiveOrder[], now = Date.now()) =>
  orders
    .filter((o) => o.status !== 'delivered' && o.status !== 'cancelled' && now - o.ts < 1000 * 60 * 60 * 24)
    .sort((a, b) => a.ts - b.ts);
