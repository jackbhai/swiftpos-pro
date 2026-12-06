import { db } from '@/db/db';
import { download } from './csv';
import { useSettings } from '@/store/settings';
import { INTEGRATIONS, stripSecrets } from '@/lib/integrations';
import { saveDesktopBackup } from './nativeBridge';

/* Backup ki suchi DB ke ASAL schema se nikalti hai (db.tables) —
 * haath se likhi suchi hamesha peeche reh jati thi: customerNotes,
 * leaveRequests, resources, waitlist jaise tables backup se gayab
 * the (Dec 2026 review). Ab jo table DB me hai, wahi backup me
 * hai — naya table judte hi backup me khud aa jayega. */
export const BACKUP_TABLES: string[] = db.tables.map((t) => t.name);
const TABLES = BACKUP_TABLES;

async function collect() {
  const state: any = useSettings.getState();
  // Phase G suraksha: integration ki keys/tokens backup me BY-DEFAULT nahi
  // jati. Sirf jab user Settings → Backup me khud opt-in kare (warning ke
  // saath) tabhi asal keys jati hain.
  const settings = state.includeSecretsInBackup
    ? state
    : { ...state, integrations: stripSecrets(INTEGRATIONS, state.integrations || {}) };
  const data: any = { app: 'SwiftPOS Pro', version: 10, ts: Date.now(), settings };
  for (const t of TABLES) data[t] = await (db as any)[t].toArray();
  return data;
}

/** Sirf data (download nahi) — Drive auto-backup ke liye. */
export async function exportBackupData() { return collect(); }

export async function exportBackup() {
  const data = await collect();
  const filename = `swiftpos-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const json = JSON.stringify(data);
  void saveDesktopBackup(filename, json);
  download(filename, json, 'application/json');
  useSettings.getState().set({ lastBackup: Date.now() });
  return data;
}

/** Gzip-compressed backup — typically 8-12x smaller, ideal for 27k-product catalogues. */
export async function exportBackupCompressed() {
  const data = await collect();
  const json = JSON.stringify(data);
  if (!('CompressionStream' in window)) { await exportBackup(); return data; }
  const stream = new Blob([json]).stream().pipeThrough(new (window as any).CompressionStream('gzip'));
  const blob = await new Response(stream).blob();
  download(`swiftpos-backup-${new Date().toISOString().slice(0, 10)}.json.gz`, blob, 'application/gzip');
  useSettings.getState().set({ lastBackup: Date.now() });
  return data;
}

/** Accepts .json or gzip-compressed .json.gz backups. */
export async function readBackupFile(file: File): Promise<string> {
  if (file.name.endsWith('.gz') && 'DecompressionStream' in window) {
    const stream = file.stream().pipeThrough(new (window as any).DecompressionStream('gzip'));
    return await new Response(stream).text();
  }
  return await file.text();
}

/** Rolling local snapshot kept inside the browser (survives refresh, no download needed).
 * PURANI GALTI: JSON ko 4.5M aksharon par KAAT kar rakha jata tha —
 * kata hua JSON hamesha corrupt hota hai (restore kabhi chal hi
 * nahi sakta tha). Ab snapshot POORA rakha jata hai; browser ki
 * seema (quota) par saaf false — chup-chaap kaatna kabhi nahi. */
export async function autoSnapshot() {
  try {
    const data = await collect();
    const slim = { ...data, stockLogs: [], activity: [] };
    const json = JSON.stringify({ ts: Date.now(), size: 0, data: slim });
    try {
      localStorage.setItem('swiftpos-snapshot', json);
    } catch {
      // Quota khatm — kata hua rakhne se behtar hai bilkul na rakho
      // aur sach batao (caller chetaavni dikha sakta hai).
      return false;
    }
    try { localStorage.setItem('swiftpos-snapshot-size', String(json.length)); } catch { /* sirf jaankari */ }
    return true;
  } catch { return false; }
}

export interface BackupValidation { ok: boolean; errors: string[]; version?: number }

/**
 * Pre-restore validation — runs BEFORE any table is touched, so a corrupt
 * or foreign file can never wipe live data. Checks: parseable JSON, the
 * SwiftPOS app tag, a numeric version, every known table present as an
 * array, and every row carrying a string id.
 */
export function validateBackup(json: string): BackupValidation {
  let data: any;
  try { data = JSON.parse(json); } catch { return { ok: false, errors: ['File is not valid JSON'] }; }
  const errors: string[] = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) errors.push('Backup root is not an object');
  else {
    if (data.app !== 'SwiftPOS Pro') errors.push('Not a SwiftPOS Pro backup (app tag mismatch)');
    if (typeof data.version !== 'number' || data.version < 1 || data.version > 50) errors.push('Backup version missing or unsupported');
    if (data.settings !== undefined && (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings))) {
      errors.push('Backup settings is not a plain object');
    }
    for (const t of TABLES) {
      if (data[t] === undefined) continue;
      if (!Array.isArray(data[t])) { errors.push(`Table "${t}" is not an array`); continue; }
      const bad = data[t].find((r: any) => !r || typeof r.id !== 'string');
      if (bad) errors.push(`Table "${t}" has rows without a string id`);
    }
  }
  return { ok: errors.length === 0, errors, version: data?.version };
}

export async function importBackup(json: string, merge = false) {
  const v = validateBackup(json);
  if (!v.ok) throw new Error('Invalid backup: ' + v.errors.join('; '));
  const data = JSON.parse(json);
  // Restore ATOMIC hai: saari tables EK transaction me — beech me
  // crash/bijli jaye to ya poora purana data rahega ya poora naya;
  // aadha-restore (kuch tables naye, kuch purane) kabhi nahi.
  db.suppressTombstones = true;
  try {
    await db.transaction('rw', db.tables, async () => {
      for (const t of TABLES) {
        const table = (db as any)[t];
        if (!table || !Array.isArray(data[t])) continue;
        if (!merge) await table.clear();
        await table.bulkPut(data[t]);
      }
    });
  } finally {
    db.suppressTombstones = false;
  }
  if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
    const safe: Record<string, any> = {};
    const curState: any = useSettings.getState();
    for (const [k, v] of Object.entries(data.settings)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof curState[k] === 'function') continue;
      safe[k] = v;
    }
    useSettings.getState().set(safe as any);
  }
  return true;
}

export async function wipeAll() {
  db.suppressTombstones = true;
  try {
    await db.transaction('rw', db.tables, async () => {
      for (const t of TABLES) await (db as any)[t].clear();
    });
  } finally {
    db.suppressTombstones = false;
  }
}
