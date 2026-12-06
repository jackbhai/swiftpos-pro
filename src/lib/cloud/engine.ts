/** Sync engine: offline-first outbox → cloud, cloud → local merge,
 * live progress, multi-device registry and self-healing retries. */
import { db, uid, flushPendingTombstones, SYNC_TABLE_NAMES } from '@/db/db';
import { getAdapter, type Adapter, type CloudConfig } from './providers';
import { diagnose, logSync, stripHeavy, repairLocalDb } from './doctor';
import { useCloud, guessDevice } from '@/store/cloud';
import type { TableProgress } from '@/store/cloud';
import type { SyncState } from '@/db/types';

/** Canonical list db.ts me hai (delete-hooks bhi wahi se lagte hain) —
 * yahan sirf purane imports ke liye re-export. */
export const SYNC_TABLES = SYNC_TABLE_NAMES;

const rowTime = (r: any) => r?.updatedAt || r?.ts || r?.createdAt || 0;
const table = (name: string): any => (db as any)[name];

/** Ek table ki progress. Pehle ye har sync par har table ka poora
 * toArray() karke pending ginata tha — 27k products par phone dheema
 * padta tha. Ab: total = count(), pending = cursor-streaming filter
 * count (poori array memory me nahi banti), aur syncNow poori list
 * baar-baar na gin kar sirf badli hui table ko refresh karta hai. */
export async function tableStatOne(t: string, st?: SyncState | null): Promise<TableProgress | null> {
  try {
    const tbl = table(t);
    if (!tbl) return null;
    const total = await tbl.count();
    const since = st?.lastPush || 0;
    const pending = since === 0
      ? total // kabhi push hi nahi hua — sab kuch pending hai, ginne ki zaroorat nahi
      : await tbl.filter((r: any) => rowTime(r) > since).count();
    return { table: t, total, synced: Math.max(0, total - pending), pending, failed: st?.failed || 0 };
  } catch { return null; }
}

export async function tableStats(): Promise<TableProgress[]> {
  const states = await db.syncState.toArray();
  const map = new Map(states.map((s) => [s.table, s]));
  const out: TableProgress[] = [];
  for (const t of SYNC_TABLES) {
    const one = await tableStatOne(t, map.get(t));
    if (one) out.push(one);
  }
  return out;
}

async function saveState(t: string, patch: Partial<SyncState>) {
  const cur = (await db.syncState.get(t)) || { table: t, lastPush: 0, lastPull: 0, pushed: 0, pulled: 0, failed: 0 };
  await db.syncState.put({ ...cur, ...patch });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Push one table with automatic error handling. Returns rows pushed + ok status. */
async function pushTable(t: string, onTick: (msg: string) => void): Promise<{ pushed: number; ok: boolean }> {
  const st = useCloud.getState();
  const ad = getAdapter(st.cfg.provider);
  if (!ad) return { pushed: 0, ok: true };
  const tbl = table(t);
  if (!tbl) return { pushed: 0, ok: true };

  const state = await db.syncState.get(t);
  const since = state?.lastPush || 0;
  let rows: any[];
  if (since > 0 && tbl.schema?.idxByName?.updatedAt) {
    rows = await tbl.where('updatedAt').above(since).toArray();
  } else if (since > 0) {
    rows = await tbl.filter((r: any) => rowTime(r) > since).toArray();
  } else {
    rows = await tbl.toArray();
  }
  // Delete tombstones bhi isi push me jayenge — dusri devices ko delete
  // ki khabar inhi se milti hai. Safal batch ke baad wale tombstone
  // neeche saaf ho jate hain; fail ho to bache rehte hain, agla push
  // phir bhejega (idempotent).
  await flushPendingTombstones();
  const tombs = await db.tombstones.where('table').equals(t).toArray().catch(() => []);
  const tombIds = new Set(tombs.map((tb) => tb.rowId));
  if (tombs.length) rows = [...rows, ...tombs.map((tb) => ({ id: tb.rowId, _deleted: true, updatedAt: tb.updatedAt }))];
  if (!rows.length) return { pushed: 0, ok: true };

  let batch = st.batchSize;
  let pushed = 0;
  let attempt = 0;
  let maxPushedTime = since;
  let failed = false;

  while (rows.length) {
    const slice = rows.slice(0, batch);
    const res = await ad.push(st.cfg, t, slice);
    if (res.ok) {
      pushed += res.count;
      attempt = 0;
      for (const r of slice) {
        const rt = rowTime(r);
        if (rt > maxPushedTime) maxPushedTime = rt;
      }
      // Is batch ke tombstone cloud pahunch gaye — local safai.
      const sentTombs = slice.filter((r: any) => r._deleted && tombIds.has(String(r.id))).map((r: any) => `${t}:${r.id}`);
      if (sentTombs.length) { try { await db.tombstones.bulkDelete(sentTombs); } catch { /* agla push dobara bhejega */ } }
      rows = rows.slice(batch);
      onTick(`${t}: ${pushed} rows pushed`);
      continue;
    }
    attempt++;
    const d = diagnose(res.code, res.error);
    await logSync(d.autoFixable ? 'warn' : 'error', `${t}: ${d.title} — ${res.error || ''}`, { table: t, code: res.code, attempt });
    if (!st.autoFix || attempt > 3 || !d.retry) {
      failed = true;
      await saveState(t, { failed: rows.length, lastError: res.error });
      await logSync('error', `${t}: gave up after ${attempt} attempts. ${d.hindi}`, { table: t, code: res.code });
      break;
    }
    // --- auto fixes ---
    const fixes: string[] = [];
    if (d.shrinkBatch && batch > 1) { batch = Math.max(1, Math.floor(batch / 2)); fixes.push(`batch → ${batch}`); }
    if (d.stripBig) { rows = rows.map((r) => stripHeavy(r)); fixes.push('heavy fields stripped'); }
    if (d.resetCursor) { await saveState(t, { lastPush: 0 }); fixes.push('cursor reset'); }
    if (d.kind === 'schema') { await repairLocalDb(); fixes.push('local db repaired'); }
    await logSync('fix', `${t}: auto-fix applied — ${fixes.join(', ') || d.fix}. ${d.hindi}`, { table: t, code: res.code, fix: d.fix, fixed: true, attempt });
    onTick(`${t}: auto-fixing (${d.title})…`);
    await sleep(d.backoffMs);
  }
  if (!failed && pushed > 0) {
    await saveState(t, { lastPush: maxPushedTime || Date.now(), pushed: (state?.pushed || 0) + pushed, failed: 0, lastError: undefined });
  }
  return { pushed, ok: !failed };
}

/** Ek page ke rows ko local table me merge karo. Tombstone (_deleted)
 * aaye to local record hata do — par tabhi jab local record tombstone
 * se purana ho; baad me dobara bana/bada record (resurrect) zinda rahe. */
async function mergePage(t: string, tbl: any, rows: any[], conflict: string): Promise<number> {
  let merged = 0;
  for (const row of rows) {
    if (!row?.id) continue;
    try {
      if (row._deleted) {
        const local = await tbl.get(row.id);
        if (local && rowTime(local) <= rowTime(row)) {
          // Apna hi tombstone wapas na bane — warna delete ghumta rahega.
          db.suppressTombstones = true;
          try { await tbl.delete(row.id); } finally { db.suppressTombstones = false; }
          merged++;
        }
        continue;
      }
      const local = await tbl.get(row.id);
      if (!local) { await tbl.put(row); merged++; continue; }
      const keepCloud = conflict === 'cloud' || (conflict === 'newest' && rowTime(row) > rowTime(local));
      if (keepCloud) {
        const mergedRow: any = { ...local, ...row };
        // Preserve local heavy image fields when remote row was stripped to ''
        if (row.image === '' && typeof local.image === 'string' && local.image.length > 0) mergedRow.image = local.image;
        await tbl.put(mergedRow);
        merged++;
      }
    } catch (e: any) {
      await logSync('warn', `${t}: row ${row.id} merge failed — ${e?.message || e}`, { table: t });
    }
  }
  return merged;
}

/** Adapter se saare pages ek-ek karke lao jab tak hasMore khatm na ho.
 * Cursor hamesha SERVER ka updated_at hai (adapter deta hai); adapter
 * cursor na de to rows ke sabse bade rowTime ko cursor mana jata hai.
 * Date.now() KABHI cursor nahi banta — wahi purana data-loss bug tha:
 * client ghadi aage ho to server ki baad wali rows hamesha ke liye
 * "purani" maan li jati thi. */
async function pullPaged(
  ad: Adapter, cfg: CloudConfig, t: string, startCursor: number,
  onPage?: (rows: any[], cursor: number) => Promise<void>,
): Promise<{ ok: boolean; cursor: number; total: number; error?: string; code?: string }> {
  let cursor = startCursor;
  let total = 0;
  for (let page = 0; page < 1000; page++) { // hard safety: 1000 pages × 500 = 5 lakh rows
    const res = await ad.pull(cfg, t, cursor);
    if (!res.ok) return { ok: false, cursor, total, error: res.error, code: res.code };
    total += res.rows.length;
    const prev = cursor;
    if (typeof res.cursor === 'number' && res.cursor > cursor) cursor = res.cursor;
    else if (res.rows.length) {
      const m = Math.max(...res.rows.map(rowTime));
      if (m > cursor) cursor = m;
    }
    if (onPage) await onPage(res.rows, cursor);
    if (!res.hasMore || !res.rows.length) break;
    if (cursor <= prev) {
      // Adapter hasMore keh raha hai par cursor aage nahi badha — infinite
      // loop se bachne ke liye yahi ruk jao (agla sync phir koshish karega).
      await logSync('warn', `${t}: pull cursor aage nahi badha — pagination roka`, { table: t });
      break;
    }
  }
  return { ok: true, cursor, total };
}

/** Pull one table and merge into local storage. */
async function pullTable(t: string, onTick: (msg: string) => void): Promise<{ pulled: number; ok: boolean }> {
  const st = useCloud.getState();
  const ad = getAdapter(st.cfg.provider);
  if (!ad) return { pulled: 0, ok: true };
  const tbl = table(t);
  if (!tbl) return { pulled: 0, ok: true };

  const state = await db.syncState.get(t);
  let since = state?.lastPull || 0;
  // ONE-TIME MIGRATION: purane installs ka lastPull client-ghadi
  // (Date.now) se bana tha — server cursor se aage ho sakta hai, aur
  // beech ki rows phir kabhi nahi aati. cursorV=2 na ho to ek baar 0 se
  // dobara pull karo. Merge idempotent hai (id se put + newest-wins),
  // isliye ye dobara-pull koi data kharab nahi karta.
  if (state && state.cursorV !== 2) since = 0;

  let merged = 0;
  const res = await pullPaged(ad, st.cfg, t, since, async (rows, cursor) => {
    merged += await mergePage(t, tbl, rows, st.conflict);
    // Har page ke baad cursor save — beech me app band ho jaye to bhi
    // mile hue pages dobara nahi mangne padenge.
    await saveState(t, { lastPull: cursor, pulled: (state?.pulled || 0) + merged, cursorV: 2 });
  });
  if (!res.ok) {
    const d = diagnose(res.code, res.error);
    await logSync(d.autoFixable ? 'warn' : 'error', `${t} pull: ${d.title} — ${res.error || ''}`, { table: t, code: res.code });
    if (st.autoFix && d.retry) {
      if (d.resetCursor) await saveState(t, { lastPull: 0, cursorV: 2 });
      await logSync('fix', `${t} pull: auto-fix — ${d.fix}. ${d.hindi}`, { table: t, fixed: true, fix: d.fix });
    }
    return { pulled: merged, ok: false };
  }
  if (merged) onTick(`${t}: ${merged} rows pulled`);
  return { pulled: merged, ok: true };
}

/** Heartbeat so every device shows up in the device list. */
export async function heartbeat(pushes = 0, pulls = 0) {
  const st = useCloud.getState();
  const id = st.cfg.deviceId || 'dev_local';
  const cur = await db.devices.get(id);
  const rec = {
    id, name: st.cfg.deviceName || guessDevice(), platform: guessDevice(),
    version: 'v' + __APP_VERSION__, lastSeen: Date.now(),
    pushes: (cur?.pushes || 0) + pushes, pulls: (cur?.pulls || 0) + pulls, current: true,
  };
  await db.devices.put(rec);
  const ad = getAdapter(st.cfg.provider);
  if (ad && st.enabled) { try { await ad.push(st.cfg, 'devices', [rec]); } catch { /* non-fatal */ } }
}

export async function pullDevices() {
  const st = useCloud.getState();
  const ad = getAdapter(st.cfg.provider);
  if (!ad) return 0;
  const all: any[] = [];
  const res = await pullPaged(ad, st.cfg, 'devices', 0, async (rows) => { all.push(...rows); });
  if (!res.ok) return 0;
  let n = 0;
  for (const d of all) {
    if (!d?.id) continue;
    await db.devices.put({ ...d, current: d.id === st.cfg.deviceId });
    n++;
  }
  return n;
}

let timer: any = null;

export async function syncNow(): Promise<{ pushed: number; pulled: number; errors: number }> {
  const store = useCloud.getState();
  if (store.running) return { pushed: 0, pulled: 0, errors: 0 };
  const ad = getAdapter(store.cfg.provider);
  if (!ad || !store.enabled) return { pushed: 0, pulled: 0, errors: 0 };

  useCloud.setState({ running: true, phase: 'starting…' });
  const tick = (msg: string) => useCloud.setState({ phase: msg });
  let pushed = 0, pulled = 0, errors = 0;
  const list = store.tables && store.tables.length ? store.tables : [...SYNC_TABLES];
  // Progress ek baar shuru me, phir har table ke baad SIRF wahi table
  // refresh — pehle har table ke baad saari 27 tables ki ginati hoti thi.
  let progress = await tableStats();
  useCloud.setState({ progress });

  try {
    await logSync('info', `Sync started (${list.length} tables, ${store.direction})`);
    for (const t of list) {
      try {
        if (store.direction !== 'pull') {
          const pr = await pushTable(t, tick);
          pushed += pr.pushed;
          if (!pr.ok) errors++;
        }
        if (store.direction !== 'push') {
          const pl = await pullTable(t, tick);
          pulled += pl.pulled;
          if (!pl.ok) errors++;
        }
      } catch (e: any) {
        errors++;
        const d = diagnose('', e?.message);
        await logSync('error', `${t}: ${e?.message || e}`, { table: t });
        if (store.autoFix) { await repairLocalDb(); await logSync('fix', `${t}: recovered — ${d.fix}`, { table: t, fixed: true }); }
      }
      const one = await tableStatOne(t, await db.syncState.get(t));
      if (one) {
        progress = progress.some((p) => p.table === t) ? progress.map((p) => (p.table === t ? one : p)) : [...progress, one];
        useCloud.setState({ progress });
      }
    }
    await heartbeat(pushed, pulled);
    await pullDevices();
    useCloud.setState(errors === 0 ? { lastSync: Date.now(), connected: true } : { connected: false });
    await logSync('info', `Sync finished · ${pushed} pushed · ${pulled} pulled · ${errors} errors`);
  } finally {
    useCloud.setState({ running: false, phase: 'idle', progress });
  }
  return { pushed, pulled, errors };
}

export function startAutoSync() {
  stopAutoSync();
  const s = useCloud.getState();
  if (!s.enabled || !s.autoSync) return;
  timer = setInterval(() => { syncNow().catch(() => { /* handled inside */ }); }, Math.max(15, s.intervalSec) * 1000);
  window.addEventListener('online', onOnline);
}
export function stopAutoSync() {
  if (timer) clearInterval(timer);
  timer = null;
  window.removeEventListener('online', onOnline);
}
const onOnline = () => { logSync('fix', 'Internet wapas aa gaya — pending queue apne aap bhej rahe hain', { fixed: true }); syncNow(); };

/** Full re-upload: forget cursors so everything goes up again. */
export async function fullPush() {
  for (const t of SYNC_TABLES) await saveState(t, { lastPush: 0, failed: 0 });
  await logSync('info', 'Full re-upload requested — all cursors reset');
  return syncNow();
}
export async function fullPull() {
  for (const t of SYNC_TABLES) await saveState(t, { lastPull: 0 });
  await logSync('info', 'Full download requested — pulling every cloud row');
  return syncNow();
}
export async function resetSyncState() {
  await db.syncState.clear();
  await db.syncLog.clear();
  await logSync('info', 'Sync state cleared');
}
export const newSyncId = () => uid('sy_');
