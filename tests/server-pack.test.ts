/**
 * Local Server Pack (packaging/server/server.cjs) ke asal test — server ko
 * temp port + temp data dir par boot karke HTTP par assert karte hain.
 * Review me mile 4 server bug (crash URL, body limit, atomic save/backup,
 * server timestamp) + naya pagination contract — sab yahan band hain.
 * Koi assert fail ho to vitest fail hoga (exit code non-zero).
 */
import { describe, it, expect, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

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

async function boot(dataDir: string): Promise<{ child: ChildProcess; port: number }> {
  const port = 18700 + Math.floor(Math.random() * 1500);
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PORT: String(port), SWIFTPOS_DATA_DIR: dataDir },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    try { const r = await req(port, 'GET', '/api/ping'); if (r.status === 200) return { child, port }; } catch { /* abhi boot ho raha hai */ }
    await sleep(200);
  }
  child.kill('SIGKILL');
  throw new Error('server boot nahi hua');
}

const children: ChildProcess[] = [];
afterAll(() => { for (const c of children) { try { c.kill('SIGKILL'); } catch { /* already dead */ } } });

describe('server pack: hardening (review fixes)', () => {
  it('/% par 400 aata hai aur server zinda rehta hai; 6MB body → 413', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
    const { child, port } = await boot(dir);
    children.push(child);

    const bad = await req(port, 'GET', '/%');
    expect(bad.status).toBe(400);
    const alive = await req(port, 'GET', '/api/ping');
    expect(alive.status).toBe(200);
    expect(JSON.parse(alive.body).ok).toBe(true);

    const big = 'x'.repeat(6 * 1024 * 1024);
    const tooBig = await req(port, 'POST', '/api/sales', big);
    expect(tooBig.status).toBe(413);
    const stillAlive = await req(port, 'GET', '/api/ping');
    expect(stillAlive.status).toBe(200);
  }, 30000);

  it('purani client-ghadi wali row bhi server cursor se milti hai', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
    const { child, port } = await boot(dir);
    children.push(child);

    // Device ki ghadi 1970 par atki hai (updatedAt=1000) — server apna
    // timestamp lagata hai, isliye haal ke cursor se bhi row milni chahiye.
    const post = await req(port, 'POST', '/api/misc', JSON.stringify({ rows: [{ id: 'old1', updatedAt: 1000, name: 'Purana bill' }], device: 'devA' }));
    expect(post.status).toBe(200);
    const recentCursor = Date.now() - 60000;
    const got = await req(port, 'GET', `/api/misc?since=${recentCursor}`);
    const env = JSON.parse(got.body);
    expect(env.rows.map((r: any) => r.id)).toContain('old1');
    expect(env.cursor).toBeGreaterThan(recentCursor);
  }, 30000);
});

describe('server pack: pagination contract', () => {
  it('600 rows: pehla pull 500 + hasMore + cursor, dusra pull baaki 100 + hasMore false', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
    const { child, port } = await boot(dir);
    children.push(child);

    const rows = Array.from({ length: 600 }, (_, i) => ({ id: 'p' + i, updatedAt: 5000 + i, name: 'Item ' + i }));
    const post = await req(port, 'POST', '/api/products', JSON.stringify({ rows, device: 'devA' }));
    expect(post.status).toBe(200);
    expect(JSON.parse(post.body).count).toBe(600);

    const p1 = JSON.parse((await req(port, 'GET', '/api/products?since=0')).body);
    expect(p1.rows).toHaveLength(500);
    expect(p1.hasMore).toBe(true);
    expect(typeof p1.cursor).toBe('number');
    expect(p1.cursor).toBeGreaterThan(0);

    const p2 = JSON.parse((await req(port, 'GET', `/api/products?since=${p1.cursor}`)).body);
    expect(p2.rows).toHaveLength(100);
    expect(p2.hasMore).toBe(false);
    expect(p2.cursor).toBeGreaterThan(p1.cursor);

    const ids = new Set([...p1.rows, ...p2.rows].map((r: any) => r.id));
    expect(ids.size).toBe(600); // koi row dohra nahi, koi chhoota nahi
  }, 30000);
});

describe('server pack: atomic save + backup restore', () => {
  it('main data file corrupt ho jaye to backup se data wapas aata hai', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
    const dataFile = path.join(dir, 'swiftpos-data.json');
    let s = await boot(dir);
    children.push(s.child);

    await req(s.port, 'POST', '/api/sales', JSON.stringify({ rows: [{ id: 'a1', total: 100 }], device: 'd' }));
    await sleep(450); // save debounce (150ms) + likhne ka samay
    await req(s.port, 'POST', '/api/sales', JSON.stringify({ rows: [{ id: 'b2', total: 200 }], device: 'd' }));
    await sleep(450);
    s.child.kill('SIGKILL');
    await sleep(150);

    // Power-cut wali haalat: main file aadhi/gandi likhi gayi.
    fs.writeFileSync(dataFile, '{"sales":{"sales:a1":{"id":"sales:a1","da');
    expect(fs.existsSync(dataFile + '.bak1')).toBe(true);

    s = await boot(dir);
    children.push(s.child);
    const got = JSON.parse((await req(s.port, 'GET', '/api/sales?since=0')).body);
    const ids = got.rows.map((r: any) => r.id);
    expect(ids).toContain('a1'); // backup (.bak1) se restore — poora data gayab nahi
  }, 30000);
});
