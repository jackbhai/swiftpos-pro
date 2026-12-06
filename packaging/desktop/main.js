'use strict';
/**
 * SwiftPOS Pro — Full Desktop Software (Windows / macOS / Linux Electron).
 *
 * Key guarantees:
 * - Deterministic local port (47890..47899) so IndexedDB/localStorage origin NEVER changes across restarts.
 * - Single-instance lock, System Tray, Multi-Monitor Customer Display (/#/display),
 *   Silent Native Thermal Printing, and local Documents/SwiftPOS-Backups export.
 */
const { app, BrowserWindow, dialog, shell, ipcMain, Tray, Menu, screen, nativeImage } = require('electron');
const { autoUpdater } = require('electron-updater');
const http = require('http');
const fs = require('fs');
const path = require('path');

const APP_DIR = path.join(__dirname, 'app');
const BASE_PORT = 47890;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp',
  '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};

let serverPort = BASE_PORT;
let win = null;
let displayWin = null;
let tray = null;

function startStaticServer(port = BASE_PORT) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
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
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && port < BASE_PORT + 9) {
        resolve(startStaticServer(port + 1));
      } else {
        reject(err);
      }
    });
    server.listen(port, '127.0.0.1', () => {
      serverPort = port;
      resolve(port);
    });
  });
}

function openCustomerDisplay() {
  if (displayWin && !displayWin.isDestroyed()) {
    displayWin.focus();
    return;
  }
  const displays = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  const ext = displays.find((d) => d.id !== primary.id);
  displayWin = new BrowserWindow({
    x: ext ? ext.bounds.x + 20 : undefined,
    y: ext ? ext.bounds.y + 20 : undefined,
    width: ext ? Math.min(1024, ext.bounds.width) : 960,
    height: ext ? Math.min(720, ext.bounds.height) : 640,
    fullscreen: !!ext,
    title: 'SwiftPOS Pro — Customer Display',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  displayWin.loadURL(`http://127.0.0.1:${serverPort}/#/display`);
  displayWin.on('closed', () => { displayWin = null; });
}

function setupTray() {
  try {
    const iconPath = path.join(__dirname, 'build', 'icon.png');
    const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip('SwiftPOS Pro');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open SwiftPOS Pro', click: () => { if (win) { win.show(); win.focus(); } } },
      { label: 'Customer Display (2nd Screen)', click: () => openCustomerDisplay() },
      { type: 'separator' },
      { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } },
    ]));
    tray.on('double-click', () => { if (win) { win.show(); win.focus(); } });
  } catch { /* tray optional on headless/unsupported DEs */ }
}

function registerIpc() {
  ipcMain.handle('swiftpos:open-display', () => {
    openCustomerDisplay();
    return { ok: true };
  });

  ipcMain.handle('swiftpos:get-printers', async () => {
    if (!win || win.isDestroyed()) return [];
    return await win.webContents.getPrintersAsync();
  });

  ipcMain.handle('swiftpos:save-backup', async (_ev, { filename, json }) => {
    try {
      const dir = path.join(app.getPath('documents'), 'SwiftPOS-Backups');
      fs.mkdirSync(dir, { recursive: true });
      const safeName = path.basename(filename || `swiftpos-backup-${Date.now()}.json`);
      const fullPath = path.join(dir, safeName);
      fs.writeFileSync(fullPath, String(json), 'utf8');
      return { ok: true, path: fullPath };
    } catch (e) {
      return { ok: false, error: String(e?.message || e) };
    }
  });

  ipcMain.handle('swiftpos:print-html', async (_ev, { html, silent }) => {
    const pWin = new BrowserWindow({
      show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false },
    });
    try {
      await pWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(String(html || '')));
      return await new Promise((resolve) => {
        pWin.webContents.print({ silent: !!silent, printBackground: true }, (success, failureReason) => {
          pWin.close();
          resolve(success ? { ok: true } : { ok: false, error: failureReason || 'Print failed' });
        });
      });
    } catch (e) {
      if (!pWin.isDestroyed()) pWin.close();
      return { ok: false, error: String(e?.message || e) };
    }
  });
}

async function createWindow() {
  const port = await startStaticServer();
  win = new BrowserWindow({
    width: 1320, height: 840, minWidth: 1024, minHeight: 640,
    title: 'SwiftPOS Pro', autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\/(?!127\.0\.0\.1)/.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
    return { action: 'allow' };
  });
  win.loadURL(`http://127.0.0.1:${port}/`);
  win.on('closed', () => {
    win = null;
    if (displayWin && !displayWin.isDestroyed()) displayWin.close();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    registerIpc();
    createWindow();
    setupTray();
    if (app.isPackaged) {
      autoUpdater.autoDownload = true;
      autoUpdater.on('update-downloaded', async () => {
        const { response } = await dialog.showMessageBox(win, {
          type: 'info', buttons: ['Restart & Update', 'Later'],
          title: 'SwiftPOS Pro Update', message: 'A new version is ready. Restart now to apply?',
        });
        if (response === 0) autoUpdater.quitAndInstall();
      });
      autoUpdater.checkForUpdates().catch(() => { /* offline */ });
    }
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' || app.isQuitting) app.quit();
  });
}
