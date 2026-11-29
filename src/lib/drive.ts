/**
 * Phase G4 — Google Drive backup. User ke apne Google OAuth Client ID se
 * browser me hi token flow (Google Identity Services). Token sirf is
 * device par rehta hai; expire ho to "Google से जोड़ो" phir dabana padta
 * hai — ye sach Hub me bhi likha hai. Drive par "SwiftPOS Backups" folder
 * me backup files jaati hain, wahi se 1-tap restore.
 */
import { cfgOf, unlockedNow, saveIntegration } from '@/lib/integrations';
import { exportBackupData, importBackup } from '@/lib/backup';

declare global { interface Window { google?: any } }

function loadGis(): Promise<void> {
  return new Promise((res, rej) => {
    if (window.google?.accounts?.oauth2) return res();
    const sc = document.createElement('script');
    sc.src = 'https://accounts.google.com/gsi/client';
    sc.onload = () => res();
    sc.onerror = () => rej(new Error('Google script load nahi hua — net check kijiye'));
    document.head.appendChild(sc);
  });
}

export async function driveConnect(): Promise<{ ok: boolean; message: string }> {
  const cfg = cfgOf('gdrive');
  if (!cfg.clientId) return { ok: false, message: 'Pehle Client ID daliye' };
  try {
    await loadGis();
    return await new Promise((resolve) => {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: cfg.clientId,
        scope: 'https://www.googleapis.com/auth/drive.file',
        callback: (resp: any) => {
          if (resp?.access_token) {
            saveIntegration('gdrive', { cfg: { ...cfgOf('gdrive'), accessToken: resp.access_token, tokenExpiry: String(Date.now() + (resp.expires_in || 3600) * 1000) } });
            resolve({ ok: true, message: 'Google account jud gaya ✅ — ab Test dabakar pakka kijiye' });
          } else resolve({ ok: false, message: 'Google ne token nahi diya — phir try kijiye' });
        },
        error_callback: (e: any) => resolve({ ok: false, message: `Google login fail: ${String(e?.type || e).slice(0, 120)} — Client ID ke "Authorized origins" me is app ka address joda hai na?` }),
      });
      client.requestAccessToken({ prompt: 'consent' });
    });
  } catch (e: any) { return { ok: false, message: e?.message || 'Drive connect fail' }; }
}

const driveHeaders = () => ({ Authorization: `Bearer ${cfgOf('gdrive').accessToken}` });
export const driveTokenValid = () => {
  const cfg = cfgOf('gdrive');
  return !!cfg.accessToken && Number(cfg.tokenExpiry || 0) > Date.now() + 60000;
};

async function ensureFolder(): Promise<string | null> {
  const q = encodeURIComponent("name='SwiftPOS Backups' and mimeType='application/vnd.google-apps.folder' and trashed=false");
  const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`, { headers: driveHeaders() });
  const j = await r.json().catch(() => ({}));
  if (j.files?.[0]?.id) return j.files[0].id;
  const cr = await fetch('https://www.googleapis.com/drive/v3/files', { method: 'POST', headers: { ...driveHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'SwiftPOS Backups', mimeType: 'application/vnd.google-apps.folder' }) });
  const cj = await cr.json().catch(() => ({}));
  return cj.id || null;
}

export async function driveUploadBackup(): Promise<{ ok: boolean; message: string }> {
  if (!unlockedNow('gdrive')) return { ok: false, message: 'Google Drive connected nahi hai' };
  if (!driveTokenValid()) return { ok: false, message: 'Google token expire ho gaya — Hub me "Google से जोड़ो" phir dabaiye' };
  try {
    const folder = await ensureFolder();
    if (!folder) return { ok: false, message: 'Drive par folder nahi bana — permission check kijiye' };
    const data = await exportBackupData();
    const name = `swiftpos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const boundary = 'swiftpos_boundary';
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder] })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data)}\r\n--${boundary}--`;
    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', headers: { ...driveHeaders(), 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
    return r.ok ? { ok: true, message: `Backup Drive par gaya ✅ (${name})` } : { ok: false, message: `Drive upload fail: HTTP ${r.status}` };
  } catch (e: any) { return { ok: false, message: e?.message?.slice(0, 160) || 'Upload fail' }; }
}

export interface DriveFile { id: string; name: string; createdTime: string; size?: string }
export async function driveListBackups(): Promise<{ ok: boolean; files: DriveFile[]; message: string }> {
  if (!driveTokenValid()) return { ok: false, files: [], message: 'Google token expire — Hub me phir jodiye' };
  try {
    const folder = await ensureFolder();
    if (!folder) return { ok: false, files: [], message: 'Folder nahi mila' };
    const q = encodeURIComponent(`'${folder}' in parents and trashed=false`);
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,createdTime,size)&orderBy=createdTime desc&pageSize=20`, { headers: driveHeaders() });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, files: j.files || [], message: r.ok ? '' : `Drive HTTP ${r.status}` };
  } catch (e: any) { return { ok: false, files: [], message: e?.message || 'List fail' }; }
}

export async function driveRestore(fileId: string): Promise<{ ok: boolean; message: string }> {
  if (!driveTokenValid()) return { ok: false, message: 'Google token expire — Hub me phir jodiye' };
  try {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, { headers: driveHeaders() });
    if (!r.ok) return { ok: false, message: `Download fail: HTTP ${r.status}` };
    const text = await r.text();
    await importBackup(text);
    return { ok: true, message: 'Drive se restore ho gaya ✅ — app refresh kar lo' };
  } catch (e: any) { return { ok: false, message: e?.message?.slice(0, 160) || 'Restore fail' }; }
}
