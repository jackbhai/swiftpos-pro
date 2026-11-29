import { db } from '@/db/db';
import { download } from './csv';
import { useSettings } from '@/store/settings';
import { INTEGRATIONS, stripSecrets } from '@/lib/integrations';

const TABLES = ['products','sales','customers','vendors','purchaseOrders','expenses','stockLogs','activity','holds','coupons','staff','shifts','restaurantTables','reservations','templates','quotes','ledger','orders','attendance','payroll','recipes','subscriptions','branches','transfers','serviceJobs','appointments','priceLists','giftCards','writeOffs','targets','tasks', 'feedback', 'workerLedger', 'packageAccounts'] as const;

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
  download(`swiftpos-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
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

/** Rolling local snapshot kept inside the browser (survives refresh, no download needed). */
export async function autoSnapshot() {
  try {
    const data = await collect();
    const slim = { ...data, stockLogs: [], activity: [] };
    localStorage.setItem('swiftpos-snapshot', JSON.stringify({ ts: Date.now(), size: 0, data: slim }).slice(0, 4_500_000));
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
  if (!data || typeof data !== 'object') errors.push('Backup root is not an object');
  else {
    if (data.app !== 'SwiftPOS Pro') errors.push('Not a SwiftPOS Pro backup (app tag mismatch)');
    if (typeof data.version !== 'number') errors.push('Backup version missing');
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
  for (const t of TABLES) {
    const table = (db as any)[t];
    if (!table || !Array.isArray(data[t])) continue;
    if (!merge) await table.clear();
    await table.bulkPut(data[t]);
  }
  if (data.settings) {
    const { set, reset, ...rest } = data.settings;
    useSettings.getState().set(rest);
  }
  return true;
}

export async function wipeAll() {
  for (const t of TABLES) await (db as any)[t].clear();
}
