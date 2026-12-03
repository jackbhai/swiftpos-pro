/** Order pattern (Dec 2026) — counter ↔ chef ka poora chakkar:
 * guest order pehle sirf counter par (stage 0), counter payment
 * pakka + chef ko bhejo (stage 1/KOT), chef ke checkpoints
 * (stage 2–3), counter serve (stage 4), bill judna (stage 5),
 * aur mana karne par wajah. Saare badlav lib/live/stations ke
 * shudh functions + lib/rms ke EK stage source se parkhe jate
 * hain — koi parallel status nahi. */
import { describe, it, expect } from 'vitest';
import {
  advanceStationCheckpoint, buildLiveOrder, confirmLivePayment, derivePayState,
  payMethodLabel, rejectLiveOrder, sendToKitchen, serveLiveOrder, stationPhase,
  visibleToKitchen,
} from '../src/lib/live/stations';
import { liveOrderStage, stageFromLiveStatus } from '../src/lib/rms';
import { buildQrLiveOrder } from '../src/lib/qrorder';
import type { LiveOrder, Order } from '../src/db/types';

const guestOrder = (over: Partial<LiveOrder> = {}): LiveOrder => ({
  ...buildQrLiveOrder({
    tableLabel: '6', name: 'Ramesh Kumar', phone: '9811012345', payChoice: 'upi',
    items: [
      { item: { id: 'p1', name: 'Shahi Paneer', price: 240, category: 'Main', unit: 'plate', foodType: 'veg', station: 'Kitchen' }, qty: 1 },
      { item: { id: 'p2', name: 'Butter Chicken', price: 340, category: 'Main', unit: 'plate', foodType: 'nonveg', station: 'Kitchen', addons: [{ id: 'a1', name: 'Extra Butter', price: 30 }] }, qty: 1, addons: [{ name: 'Extra Butter', price: 30 }] },
    ],
    now: 1_700_000_000_000,
  }),
  ...over,
});

describe('guest order ka bandhan (buildQrLiveOrder)', () => {
  it('har line par chinh + asal unit keemat, payment claimed (UPI), kotAt NAHI', () => {
    const o = guestOrder();
    expect(o.channel).toBe('qr');
    expect(o.kotAt).toBeUndefined();
    expect(o.lines[0].foodType).toBe('veg');
    expect(o.lines[1].foodType).toBe('nonveg');
    expect(o.lines[0].price).toBe(240);
    expect(o.lines[1].price).toBe(370); // 340 + addon 30
    expect(o.total).toBe(610);
    expect(o.payState).toBe('claimed');
    expect(o.payMethod).toBe('UPI');
  });
  it('counter-cash par payState due', () => {
    const o = buildQrLiveOrder({ tableLabel: '2', items: [{ item: { id: 'x', name: 'Chai', price: 20, category: 'Drink', unit: 'cup' }, qty: 1 }], payChoice: 'counter', now: 5 });
    expect(o.payState).toBe('due');
    expect(derivePayState(o)).toBe('due');
  });
});

describe('stage — ek hi source (liveOrderStage)', () => {
  it('poora pattern: 0 Received → 1 KOT → 2 Cooking → 3 Ready → 4 Served → 5 Billed', () => {
    let o = guestOrder();
    expect(liveOrderStage(o)).toBe(0);                       // abhi sirf counter par
    o = sendToKitchen(o, 2000);
    expect(liveOrderStage(o)).toBe(1);                       // KOT ban gaya
    o = advanceStationCheckpoint(o, 'Kitchen', 3000);
    expect(o.status).toBe('preparing');
    expect(liveOrderStage(o)).toBe(2);                       // ban raha hai
    o = advanceStationCheckpoint(o, 'Kitchen', 4000);
    expect(o.status).toBe('ready');
    expect(liveOrderStage(o)).toBe(3);                       // taiyaar
    o = serveLiveOrder(o, 5000);
    expect(liveOrderStage(o)).toBe(4);                       // serve ho gaya
    o = { ...o, saleId: 'sa_1' };
    expect(liveOrderStage(o)).toBe(5);                       // bill ban gaya
  });
  it('billing wala order paida hi KOT par (stage 1) — purana bartav barkarar', () => {
    expect(stageFromLiveStatus('new')).toBe(1);
    expect(stageFromLiveStatus('new', false, false)).toBe(0);
    const o = guestOrder();
    expect(liveOrderStage({ ...o, channel: 'dine-in', kotAt: undefined })).toBe(1);
  });
});

describe('chef ko bhejna — gate', () => {
  it('bhejne se pehle kitchen me NAHI, bhejne ke baad dikhe', () => {
    let o = guestOrder();
    expect(visibleToKitchen(o)).toBe(false);
    o = sendToKitchen(o, 123);
    expect(o.kotAt).toBe(123);
    expect(visibleToKitchen(o)).toBe(true);
  });
  it('dobara bhejna aur shuru ho chuke order ko bhejna no-op hai', () => {
    const o = sendToKitchen(guestOrder(), 111);
    expect(sendToKitchen(o, 222).kotAt).toBe(111);
    expect(sendToKitchen({ ...guestOrder(), status: 'preparing' }, 222).kotAt).toBeUndefined();
  });
  it('billing order hamesha kitchen me dikhta hai', () => {
    expect(visibleToKitchen({ channel: 'dine-in', kotAt: undefined })).toBe(true);
  });
});

describe('payment dhara — order se alag', () => {
  it('derivePayState: darj > saleId > guest pasand > billing pakka', () => {
    expect(derivePayState(guestOrder())).toBe('claimed');                        // UPI chuna
    expect(derivePayState({ channel: 'qr', meta: { payChoice: 'counter' } })).toBe('due');
    expect(derivePayState({ channel: 'qr', meta: { payChoice: 'upi' } })).toBe('claimed');
    expect(derivePayState({ channel: 'dine-in' })).toBe('confirmed');
    expect(derivePayState({ channel: 'qr', meta: {}, saleId: 'sa_9' })).toBe('confirmed');
    expect(payMethodLabel(guestOrder())).toBe('UPI');
    expect(payMethodLabel({ meta: { payChoice: 'counter' } })).toBe('Counter cash');
  });
  it('confirmLivePayment kisne-kab darj karta hai; pakka par no-op', () => {
    const o = confirmLivePayment(guestOrder(), 'Mohan (counter)', 777);
    expect(o.payState).toBe('confirmed');
    expect(o.payConfirmedAt).toBe(777);
    expect(o.payConfirmedBy).toBe('Mohan (counter)');
    expect(confirmLivePayment(o, 'Dusra', 888)).toBe(o);
  });
  it('payment pakka kiye bina bhi chef ko bheja ja sakta hai (freedom neeti)', () => {
    const o = guestOrder();
    expect(derivePayState(o)).toBe('claimed'); // pushti baki…
    expect(sendToKitchen(o).kotAt).toBeGreaterThan(0); // …phir bhi KOT ban gaya
  });
});

describe('chef checkpoint — station star par', () => {
  it('stationPhase: start → finish → done', () => {
    const o = guestOrder();
    expect(stationPhase(o.lines, 'Kitchen')).toBe('start');
    expect(stationPhase(o.lines, 'Tandoor')).toBe('done'); // is station ki line hi nahi
    const mid = advanceStationCheckpoint(o, 'Kitchen');
    expect(stationPhase(mid.lines, 'Kitchen')).toBe('finish');
    const done = advanceStationCheckpoint(mid, 'Kitchen');
    expect(stationPhase(done.lines, 'Kitchen')).toBe('done');
    expect(advanceStationCheckpoint(done, 'Kitchen')).toBe(done);
  });
  it('do stations: ek ka checkpoint dusre ko nahi chhuta', () => {
    const o = guestOrder({
      lines: [
        { productId: 'a', name: 'Naan', qty: 2, station: 'Tandoor', status: 'new' },
        { productId: 'b', name: 'Dal', qty: 1, station: 'Kitchen', status: 'new' },
      ],
    });
    const out = advanceStationCheckpoint(o, 'Tandoor');
    expect(out.lines[0].status).toBe('preparing');
    expect(out.lines[1].status).toBe('new');
    expect(out.status).toBe('preparing');
  });
});

describe('serve aur mana karna', () => {
  it('serve sirf taiyaar order ka hota hai; lines asal flow se served', () => {
    const fresh = guestOrder();
    expect(serveLiveOrder(fresh).servedAt).toBeUndefined(); // bana hi nahi — serve nahi
    let o = advanceStationCheckpoint(advanceStationCheckpoint(sendToKitchen(fresh), 'Kitchen'), 'Kitchen');
    o = serveLiveOrder(o, 999);
    expect(o.servedAt).toBe(999);
    expect(o.lines.every((l) => l.status === 'served')).toBe(true);
    expect(serveLiveOrder(o, 1000)).toBe(o); // dobara no-op
  });
  it('reject: wajah ke saath cancelled; delivered mana nahi hota', () => {
    const o = rejectLiveOrder(guestOrder(), 'Item khatam hai', 555);
    expect(o.status).toBe('cancelled');
    expect(o.rejectReason).toBe('Item khatam hai');
    const d = { ...guestOrder(), status: 'delivered' as const };
    expect(rejectLiveOrder(d, 'x')).toBe(d);
    expect(rejectLiveOrder(guestOrder(), '  ').rejectReason).toBeTruthy(); // khaali wajah par aam wajah
  });
});

describe('buildLiveOrder — billing order ke naye bandhan', () => {
  it('kotAt = order ts, payState confirmed, line par chinh + keemat', () => {
    const order = {
      id: 'o9', orderNo: 'ORD-9', ts: 4242, channel: 'dine-in', total: 260,
      lines: [{ productId: 'a', name: 'Paneer Tikka', qty: 1, unit: 'plate', price: 250, addons: [{ name: 'Extra', price: 10 }] }],
      customerName: 'Ram',
    } as unknown as Order;
    const byId = new Map([['a', { station: 'Tandoor', category: 'Starters', foodType: 'veg' as const }]]);
    const out = buildLiveOrder(order, byId);
    expect(out.kotAt).toBe(4242);
    expect(out.payState).toBe('confirmed');
    expect(out.lines[0].foodType).toBe('veg');
    expect(out.lines[0].price).toBe(260);
    expect(liveOrderStage(out)).toBe(1);
  });
});
