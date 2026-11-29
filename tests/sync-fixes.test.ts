/**
 * Sync data-loss fixes ke E2E saboot — asal server.cjs + asal engine +
 * fake-indexeddb. Teen cheezein sabit hoti hain:
 *  1) 600 rows ka pull pagination se poora aata hai aur lastPull SERVER
 *     cursor banta hai (Date.now kabhi nahi).
 *  2) Ek device ka delete (tombstone) dusri device par apply hota hai,
 *     aur local delete khud tombstone banakar cloud tak jata hai.
 *  3) Purane client-ghadi wale lastPull (bina cursorV) par ek baar ka
 *     reset — beech ki rows phir bhi aa jati hain.
 * Saath me tombstone hook aur tableStatOne ki unit jaanch.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, flushPendingTombstones } from '../src/db/db';
import { syncNow, tableStatOne } from '../src/lib/cloud/engine';
import { useCloud } from '../src/store/cloud';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../packaging/server/server.cjs');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function req(port: number, method: string, p: string, body?: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { 'Content-Type': 'application/json' } }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode || 0, body: data }));
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

let child: ChildProcess | null = null;
let port = 0;

async function bootServer() {
  // Har E2E test ka apna fresh server + data dir — tests ek dusre ka
  // data na dekhein.
  try { child?.kill('SIGKILL'); } catch { /* dead */ }
  child = null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-sync-'));
  port = 20500 + Math.floor(Math.random() * 1500);
  child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PORT: String(port), SWIFTPOS_DATA_DIR: dir },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    try { const r = await req(port, 'GET', '/api/ping'); if (r.status === 200) return; } catch { /* boot ho raha hai */ }
    await sleep(200);
  }
  throw new Error('server boot nahi hua');
}

afterAll(() => { try { child?.kill('SIGKILL'); } catch { /* dead */ } });

async function cleanLocal() {
  await db.products.clear();
  await db.syncState.clear();
  await db.tombstones.clear();
  await db.devices.clear();
}

function configureCloud(direction: 'both' | 'push' | 'pull') {
  useCloud.setState({
    enabled: true, running: false, direction, tables: ['products'], autoFix: false,
    cfg: { provider: 'rest', endpoint: `http://127.0.0.1:${port}/api`, deviceId: 'dev_test', deviceName: 'Test' },
  } as any);
}

describe('tombstone hook (db v12)', () => {
  beforeEach(async () => { await cleanLocal(); });

  it('syncable table se delete → tombstone banta hai', async () => {
    await db.products.put({ id: 'px1', name: 'Rice', updatedAt: 100 } as any);
    await db.products.delete('px1');
    await flushPendingTombstones();
    const tombs = await db.tombstones.toArray();
    expect(tombs).toHaveLength(1);
    expect(tombs[0]).toMatchObject({ id: 'products:px1', table: 'products', rowId: 'px1' });
  });

  it('suppress flag ON ho to tombstone nahi banta (cloud-apply wala rasta)', async () => {
    await db.products.put({ id: 'px2', name: 'Dal', updatedAt: 100 } as any);
    db.suppressTombstones = true;
    try { await db.products.delete('px2'); } finally { db.suppressTombstones = false; }
    await flushPendingTombstones();
    expect(await db.tombstones.count()).toBe(0);
  });

  it('bulkDelete par bhi har row ka tombstone banta hai', async () => {
    await db.products.bulkPut([
      { id: 'pb1', name: 'A', updatedAt: 1 } as any,
      { id: 'pb2', name: 'B', updatedAt: 1 } as any,
    ]);
    await db.products.bulkDelete(['pb1', 'pb2']);
    await flushPendingTombstones();
    const ids = (await db.tombstones.toArray()).map((t) => t.id).sort();
    expect(ids).toEqual(['products:pb1', 'products:pb2']);
  });

  it('non-sync table (holds) se delete par tombstone nahi banta', async () => {
    await db.holds.put({ id: 'h1', ts: 1 } as any);
    await db.holds.delete('h1');
    await flushPendingTombstones();
    expect(await db.tombstones.count()).toBe(0);
  });
});

describe('tableStatOne (count-based)', () => {
  beforeEach(async () => { await cleanLocal(); });

  it('total aur pending sahi ginata hai (lastPush ke baad wale rows)', async () => {
    await db.products.bulkPut([
      { id: 's1', name: 'A', updatedAt: 100 } as any,
      { id: 's2', name: 'B', updatedAt: 200 } as any,
      { id: 's3', name: 'C', ts: 300 } as any, // updatedAt nahi — ts fallback
    ]);
    const st = await tableStatOne('products', { table: 'products', lastPush: 150, lastPull: 0, pushed: 0, pulled: 0, failed: 0 });
    expect(st).toMatchObject({ table: 'products', total: 3, pending: 2, synced: 1 });
    const fresh = await tableStatOne('products', null);
    expect(fresh).toMatchObject({ total: 3, pending: 3, synced: 0 });
  });
});

describe('sync E2E — asal server ke saath', () => {
  beforeEach(async () => { await cleanLocal(); });

  it('600 rows pagination se poore aate hain; lastPull = server cursor', async () => {
    await bootServer();
    const rows = Array.from({ length: 600 }, (_, i) => ({ id: 'p' + i, name: 'Item ' + i, updatedAt: 5000 + i }));
    const post = await req(port, 'POST', '/api/products', JSON.stringify({ rows, device: 'devA' }));
    expect(post.status).toBe(200);

    configureCloud('pull');
    const r = await syncNow();
    expect(r.pulled).toBe(600);
    expect(await db.products.count()).toBe(600);

    const st = await db.syncState.get('products');
    expect(st?.cursorV).toBe(2);
    // lastPull wahi hai jo server apna AAKHRI cursor kehta hai (saare
    // pages ke baad wala) — client ghadi (Date.now) kabhi nahi.
    let serverCursor = 0;
    for (let i = 0; i < 5; i++) {
      const env = JSON.parse((await req(port, 'GET', `/api/products?since=${serverCursor}`)).body);
      serverCursor = env.cursor;
      if (!env.hasMore) break;
    }
    expect(st?.lastPull).toBe(serverCursor);
    const after = JSON.parse((await req(port, 'GET', `/api/products?since=${st?.lastPull}`)).body);
    expect(after.rows).toHaveLength(0);
    expect(after.hasMore).toBe(false);
  }, 60000);

  it('dusri device ka tombstone yahan apply hota hai; apna delete cloud tak jata hai', async () => {
    await bootServer();
    // Server par pehle se do products (devA ne bheje).
    await req(port, 'POST', '/api/products', JSON.stringify({
      rows: [
        { id: 'keep1', name: 'Keep', updatedAt: 1000 },
        { id: 'gone1', name: 'Gone', updatedAt: 1000 },
      ], device: 'devA',
    }));
    configureCloud('pull');
    await syncNow();
    expect(await db.products.count()).toBe(2);

    // devA ne gone1 delete kiya — tombstone server par.
    await req(port, 'POST', '/api/products', JSON.stringify({
      rows: [{ id: 'gone1', _deleted: true, updatedAt: Date.now() }], device: 'devA',
    }));
    await syncNow();
    expect(await db.products.get('gone1')).toBeUndefined();
    expect(await db.products.get('keep1')).toBeTruthy();
    // Cloud se apply hue delete ne LOCAL tombstone nahi banana chahiye
    // (warna delete devices ke beech ghumta rahega).
    await flushPendingTombstones();
    expect(await db.tombstones.count()).toBe(0);

    // Ab is device par keep1 delete → tombstone push hokar server par.
    await db.products.delete('keep1');
    await flushPendingTombstones();
    expect(await db.tombstones.count()).toBe(1);
    configureCloud('push');
    await syncNow();
    expect(await db.tombstones.count()).toBe(0); // push ke baad saaf
    const env = JSON.parse((await req(port, 'GET', '/api/products?since=0')).body);
    const tomb = env.rows.find((x: any) => x.id === 'keep1');
    expect(tomb?._deleted).toBe(true);
  }, 60000);

  it('purana client-ghadi wala lastPull (cursorV nahi) — reset ke baad beech ki row bhi aati hai', async () => {
    await bootServer();
    await req(port, 'POST', '/api/products', JSON.stringify({
      rows: [{ id: 'mid1', name: 'Beech wali', updatedAt: 2000 }], device: 'devA',
    }));
    // Purana install: lastPull client ki ghadi se aage ka bana pada hai.
    await db.syncState.put({ table: 'products', lastPush: 0, lastPull: Date.now() + 10_000_000, pushed: 0, pulled: 0, failed: 0 });
    configureCloud('pull');
    await syncNow();
    expect(await db.products.get('mid1')).toBeTruthy();
    const st = await db.syncState.get('products');
    expect(st?.cursorV).toBe(2);
  }, 60000);
});

describe('adapter cursor (mocked fetch)', () => {
  it('supabase pull: cursor = aakhri row ka updated_at, hasMore page-size se', async () => {
    const { getAdapter } = await import('../src/lib/cloud/providers');
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => [
        { data: { id: 'a', updatedAt: 10 }, updated_at: 111 },
        { data: { id: 'b', updatedAt: 20 }, updated_at: 222 },
      ],
      text: async () => '',
    })));
    try {
      const ad = getAdapter('supabase')!;
      const r = await ad.pull({ provider: 'supabase', url: 'https://x.supabase.co', anonKey: 'k' }, 'products', 0);
      expect(r.ok).toBe(true);
      expect(r.rows.map((x: any) => x.id)).toEqual(['a', 'b']);
      expect(r.cursor).toBe(222);
      expect(r.hasMore).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });

  it('rest pull: purana array-only bridge bhi chalta hai (cursor undefined, engine fallback)', async () => {
    const { getAdapter } = await import('../src/lib/cloud/providers');
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => [{ id: 'z', updatedAt: 42 }],
      text: async () => '',
    })));
    try {
      const ad = getAdapter('rest')!;
      const r = await ad.pull({ provider: 'rest', endpoint: 'https://api.x.com/sync' }, 'products', 0);
      expect(r.ok).toBe(true);
      expect(r.rows).toHaveLength(1);
      expect(r.cursor).toBeUndefined();
      expect(r.hasMore).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });
});
