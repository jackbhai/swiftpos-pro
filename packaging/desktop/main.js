'use strict';
/**
 * SwiftPOS Pro — Windows desktop shell (Electron).
 *
 * Web app ko file:// par nahi chalata: ek chhota localhost static server
 * (zero-dependency) app/ folder serve karta hai — isse fetch, service
 * worker aur saare relative paths bilkul website jaise chalte hain.
 * Data browser profile (IndexedDB) me rehta hai, bilkul PWA ki tarah.
 *
 * Auto-update: electron-updater GitHub Releases (jackbhai/swiftpos-pro)
 * se check karta hai — naya release ho to download karke user ko
 * "Restart karke update karo" puchta hai.
 */
const { app, BrowserWindow, dialog, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const http = require('http');
const fs = require('fs');
const path = require('path');

const APP_DIR = path.join(__dirname, 'app');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp',
  '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
      let file = path.normalize(path.join(APP_DIR, rel));
      if (!file.startsWith(APP_DIR)) { res.writeHead(403); return res.end(); }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        if (/\.[a-z0-9]{2,5}$/i.test(rel)) { res.writeHead(404); return res.end('not found'); }
        file = path.join(APP_DIR, 'index.html');
      }
      const base = path.basename(file);
      const headers = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' };
      if (base === 'sw.js' || base === 'index.html' || base === 'manifest.webmanifest') headers['Cache-Control'] = 'no-cache';
      else if (file.includes(`${path.sep}assets${path.sep}`)) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
      res.writeHead(200, headers);
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

let win;
async function createWindow() {
  const port = await startStaticServer();
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 1024, minHeight: 640,
    title: 'SwiftPOS Pro', autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  // Bahar ke links (WhatsApp, payment…) default browser me khulein
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\/(?!127\.0\.0\.1)/.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
    return { action: 'allow' };
  });
  win.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(() => {
  createWindow();
  if (app.isPackaged) {
    autoUpdater.autoDownload = true;
    autoUpdater.on('update-downloaded', async () => {
      const { response } = await dialog.showMessageBox(win, {
        type: 'info', buttons: ['Abhi restart karke update', 'Baad me'],
        title: 'SwiftPOS Pro Update', message: 'Naya version download ho gaya hai. Abhi lagana hai?',
      });
      if (response === 0) autoUpdater.quitAndInstall();
    });
    autoUpdater.checkForUpdates().catch(() => { /* offline — koi baat nahi */ });
  }
});
app.on('window-all-closed', () => app.quit());
