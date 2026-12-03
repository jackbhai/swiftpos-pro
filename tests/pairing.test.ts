import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  pairLink, decodePairCfg, screenRoute, readPairing, writePairing, clearPairing,
  registerScreen, fetchScreens, fetchOwnScreenRow, removeScreen, updateScreenRole,
  type PairingInfo,
} from '../src/lib/pairing';
import type { CloudConfig } from '../src/lib/cloud/providers';

/* In-memory Supabase stub (qr-deep wala hi bartav, chhota roop). */
const KEY = 'sb_publishable_goodkey';
function makeWorld() {
  const rows = new Map<string, any>();
  const res = (status: number, body: any) => ({
    ok: status >= 200 && status < 300, status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  });
  const fetchStub = vi.fn(async (url: any, init?: any) => {
    const u = String(url);
    if ((init?.headers?.apikey || '') !== KEY) return res(401, { message: 'Invalid API key' });
    if (u.includes('/rest/v1/swiftpos_sync')) {
      if ((init?.method || 'GET') === 'POST') {
        for (const row of JSON.parse(init.body)) rows.set(row.id, row);
        return res(201, []);
      }
      const m = u.match(/table_name=eq\.([^&]+)/);
      if (m) {
        const out = [...rows.values()]
          .filter((r) => r.table_name === m[1])
          .map((r) => ({ data: r.data, updated_at: r.updated_at }));
        return res(200, out);
      }
      return res(200, []);
    }
    return res(404, { message: 'not found' });
  });
  return { fetchStub };
}
const cfg = (): CloudConfig =>
  ({ provider: 'supabase', url: 'https://shop.supabase.co', anonKey: KEY, deviceId: 'main-dev' } as CloudConfig);

const memStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
};

afterEach(() => vi.unstubAllGlobals());

describe('screen pairing — link aur bhoomika', () => {
  it('join link me cfg bandha rehta hai, decode wapas wahi deta hai', () => {
    const link = pairLink('https://jackbhai.github.io/swiftpos-pro/', cfg(), 'Zaffraan Dilli', 'restaurant');
    expect(link).toContain('#/join?cfg=');
    const param = link.split('cfg=')[1];
    const back = decodePairCfg(param);
    expect(back?.shop).toBe('Zaffraan Dilli');
    expect(back?.cfg.provider).toBe('supabase');
    // Business system bhi bandha hai — bina iske paired device galat
    // system ke stations dikhayega
    expect(back?.systemId).toBe('restaurant');
    expect(decodePairCfg('garbage')).toBeNull();
    expect(decodePairCfg(null)).toBeNull();
  });

  it('har bhoomika ka apna screen route — station lock ke saath', () => {
    expect(screenRoute('kitchen')).toBe('/live/kitchen');
    expect(screenRoute('kitchen', 'Tandoor')).toBe('/live/kitchen?station=Tandoor');
    expect(screenRoute('counter')).toBe('/live/counter');
    expect(screenRoute('board')).toBe('/live/board');
    expect(screenRoute('queue')).toBe('/live/queue');
    expect(screenRoute('worker')).toBe('/live/worker');
    expect(screenRoute('display')).toBe('/display');
  });

  it('pairing local save: likho → padho → saaf karo (setup dobara nahi)', () => {
    const st = memStorage();
    expect(readPairing(st)).toBeNull();
    const info: PairingInfo = { role: 'kitchen', station: 'Tandoor', name: 'Tandoor screen', shop: 'Zaffraan Dilli', pairedAt: 123 };
    writePairing(info, st);
    expect(readPairing(st)).toEqual(info);
    clearPairing(st);
    expect(readPairing(st)).toBeNull();
    // bigda hua data pairing nahi banta
    st.setItem('swiftpos-paired-screen', '{"role":"hacker"}');
    expect(readPairing(st)).toBeNull();
  });
});

describe('screen registry — stub DB par asal chakkar', () => {
  it('register → list → role badlo → hatao (tombstone)', async () => {
    const { fetchStub } = makeWorld();
    vi.stubGlobal('fetch', fetchStub);
    const c = cfg();
    const row = { id: 'dev-kitchen', name: 'Kitchen screen', role: 'kitchen' as const, shop: 'Zaffraan Dilli', joinedAt: 100, lastSeen: 200 };
    expect(await registerScreen(c, row)).toBe(true);
    await registerScreen(c, { id: 'dev-tv', name: 'TV', role: 'board', shop: 'Zaffraan Dilli', joinedAt: 100, lastSeen: 300 });

    let list = await fetchScreens(c);
    expect(list.map((r) => r.id).sort()).toEqual(['dev-kitchen', 'dev-tv']);
    expect(list[0].id).toBe('dev-tv'); // sabse taaza lastSeen pehle

    expect(await updateScreenRole(c, row, 'kitchen', 'Tandoor')).toBe(true);
    list = await fetchScreens(c);
    expect(list.find((r) => r.id === 'dev-kitchen')?.station).toBe('Tandoor');

    // Owner ne hataya → list se gayab, par paired device apni jaanch
    // me removed pehchan leta hai
    expect(await removeScreen(c, row)).toBe(true);
    list = await fetchScreens(c);
    expect(list.map((r) => r.id)).toEqual(['dev-tv']);
    const own = await fetchOwnScreenRow(c, 'dev-kitchen');
    expect(own?.removed).toBe(true);
    const other = await fetchOwnScreenRow(c, 'dev-tv');
    expect(other?.removed).toBeFalsy();
  });
});

describe('pairing ke baad wizard nahi aata', () => {
  it('JoinScreen judte hi onboarded band kar deta hai (screen ka setup pairing hi hai)', () => {
    const { readFileSync } = require('node:fs');
    const { resolve } = require('node:path');
    const j = readFileSync(resolve(process.cwd(), 'src/pages/JoinScreen.tsx'), 'utf8');
    expect(j).toContain('onboarded: true');
    expect(j).toContain('introAsked: true');
    expect(j).toContain('decoded.systemId');
  });
});
