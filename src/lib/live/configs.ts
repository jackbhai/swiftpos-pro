/** Per-niche live screen configs — F2 engine ek hai, har trade ki
 * screen usi par apne naam/labels ke saath chalti hai. Koi niche ke
 * liye alag codebase nahi. */
import type { SystemId } from '@/lib/systems';
import type { LiveOrderStatus } from '@/db/types';

export type LiveKind = 'food' | 'packing' | 'salon' | 'garage' | 'repair' | 'board';

export interface LiveBoardColumn { status: LiveOrderStatus; label: string; icon: string }

export interface LiveConfig {
  kind: LiveKind;
  /** Is trade ke stations — product inhi me se kisi par banta hai. */
  stations: string[];
  defaultStation: string;
  boardTitle: string;
  boardColumns: LiveBoardColumn[];
  kitchenTitle: string;
  counterTitle: string;
  /** Order number ki jagah board par kya bade aksharon me dikhe
   * (garage: gaadi/item, salon: customer). */
  boardIdLabel: string;
  workerTitle?: string;
  queueTitle?: string;
  sortBySlot?: boolean;
}

const FOOD_COLUMNS: LiveBoardColumn[] = [
  { status: 'new', label: 'Naya order', icon: 'inbox' },
  { status: 'preparing', label: 'Ban raha hai', icon: 'chef' },
  { status: 'ready', label: 'Taiyaar hai', icon: 'bell' },
  { status: 'packed', label: 'Pack ho gaya', icon: 'package' },
];

const PACK_COLUMNS: LiveBoardColumn[] = [
  { status: 'new', label: 'Naya order', icon: 'inbox' },
  { status: 'preparing', label: 'Pack ho raha hai', icon: 'basket' },
  { status: 'ready', label: 'Taiyaar hai', icon: 'bell' },
  { status: 'packed', label: 'Pack ho gaya', icon: 'package' },
];

const FOOD: LiveConfig = {
  kind: 'food',
  stations: ['Kitchen', 'Tandoor', 'Juice Counter', 'Packing'],
  defaultStation: 'Kitchen',
  boardTitle: 'Live Orders',
  boardColumns: FOOD_COLUMNS,
  kitchenTitle: 'Kitchen Screen',
  counterTitle: 'Counter Screen',
  boardIdLabel: 'Order No.',
};

export const LIVE_CONFIGS: Record<SystemId, LiveConfig> = {
  rms: { ...FOOD },
  cafe: { ...FOOD, stations: ['Kitchen', 'Coffee Counter', 'Juice Counter', 'Packing'] },
  bakery: {
    kind: 'packing',
    stations: ['Kitchen', 'Counter', 'Packing'],
    defaultStation: 'Packing',
    boardTitle: 'Order Status',
    boardColumns: PACK_COLUMNS,
    kitchenTitle: 'Production Screen',
    counterTitle: 'Packing Counter',
    boardIdLabel: 'Order No.',
    sortBySlot: true,
  },
  sweets: {
    kind: 'packing',
    stations: ['Mithai Counter', 'Packing', 'Counter'],
    defaultStation: 'Mithai Counter',
    boardTitle: 'Order Status',
    boardColumns: PACK_COLUMNS,
    kitchenTitle: 'Mithai Counter Screen',
    counterTitle: 'Packing Counter',
    boardIdLabel: 'Order No.',
    sortBySlot: true,
  },
  salon: {
    kind: 'salon',
    stations: ['Counter'],
    defaultStation: 'Counter',
    boardTitle: 'Waiting Area',
    boardColumns: [
      { status: 'preparing', label: 'Service chal rahi hai', icon: '' },
      { status: 'ready', label: 'Number aa gaya', icon: 'bell' },
      { status: 'packed', label: 'Ho gaya', icon: '' },
    ],
    kitchenTitle: 'Counter Screen',
    counterTitle: 'Counter Screen',
    boardIdLabel: 'Token',
    workerTitle: 'Stylist Screen',
    queueTitle: 'Waiting Queue',
  },
  garage: {
    kind: 'garage',
    stations: ['Workshop'],
    defaultStation: 'Workshop',
    boardTitle: 'Gaadi Status',
    boardColumns: [
      { status: 'preparing', label: 'Kaam chal raha hai', icon: '' },
      { status: 'ready', label: 'Taiyaar hai', icon: 'bell' },
      { status: 'packed', label: 'De di gayi', icon: '' },
    ],
    kitchenTitle: 'Workshop Screen',
    counterTitle: 'Counter Screen',
    boardIdLabel: 'Job / Gaadi',
    workerTitle: 'Mechanic Screen',
  },
  electronics: {
    kind: 'repair',
    stations: ['Repair Counter'],
    defaultStation: 'Repair Counter',
    boardTitle: 'Repair Status',
    boardColumns: [
      { status: 'preparing', label: 'Repair chal raha hai', icon: '' },
      { status: 'ready', label: 'Taiyaar hai', icon: 'bell' },
      { status: 'packed', label: 'De diya gaya', icon: '' },
    ],
    kitchenTitle: 'Repair Screen',
    counterTitle: 'Repair Counter',
    boardIdLabel: 'Job No.',
    workerTitle: 'Technician Screen',
  },
  pharmacy: {
    kind: 'packing',
    stations: ['Counter', 'Packing'],
    defaultStation: 'Packing',
    boardTitle: 'Dawai Taiyaar',
    boardColumns: PACK_COLUMNS,
    kitchenTitle: 'Packing Screen',
    counterTitle: 'Packing Counter',
    boardIdLabel: 'Order No.',
    queueTitle: 'Dawai Taiyaar — Token',
  },
  kirana: {
    kind: 'packing',
    stations: ['Counter', 'Packing'],
    defaultStation: 'Packing',
    boardTitle: 'Order Status',
    boardColumns: PACK_COLUMNS,
    kitchenTitle: 'Packing Screen',
    counterTitle: 'Packing Counter',
    boardIdLabel: 'Order No.',
  },
  retail: {
    kind: 'board',
    stations: ['Counter', 'Packing'],
    defaultStation: 'Counter',
    boardTitle: 'Order Status',
    boardColumns: PACK_COLUMNS,
    kitchenTitle: 'Counter Screen',
    counterTitle: 'Counter Screen',
    boardIdLabel: 'Order No.',
  },
  hardware: {
    kind: 'board',
    stations: ['Godown', 'Counter'],
    defaultStation: 'Godown',
    boardTitle: 'Order Status',
    boardColumns: PACK_COLUMNS,
    kitchenTitle: 'Godown Screen',
    counterTitle: 'Counter Screen',
    boardIdLabel: 'Order No.',
  },
};

export const getLiveConfig = (id: SystemId): LiveConfig => LIVE_CONFIGS[id] || LIVE_CONFIGS.retail;
