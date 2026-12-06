import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import pkg from './package.json';

const commit = (() => {
  try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'local'; }
})();

/* Build ki pehchan — date-based stamp, jaise "2026-12-02-1905"
 * (saal-mahina-din + us samay ke ghante-minute). Har naye build par
 * badalta hai, taaki owner phone par Settings me dekh kar pakka kar
 * sake ki naya version chal raha hai ya purana cache atka hai. */
const _now = new Date();
const _p2 = (n: number) => String(n).padStart(2, '0');
const buildId = `${_now.getFullYear()}-${_p2(_now.getMonth() + 1)}-${_p2(_now.getDate())}-${_p2(_now.getHours())}${_p2(_now.getMinutes())}`;

/* Service worker ke andar bhi yahi stamp ghusana zaroori hai: browser
 * naya SW tabhi pehchanta hai jab sw.js ki bytes badli hon. Har build
 * par VERSION badlegi → naya worker install hokar "waiting" me rukega
 * → app banner dikhayegi → owner ke "Abhi update karo" par hi laagu
 * hoga. Data (IndexedDB/localStorage) ko ye kabhi nahi chhoota. */
const stampServiceWorker: Plugin = {
  name: 'stamp-sw-build-id',
  closeBundle() {
    const swPath = path.resolve(process.cwd(), 'dist/sw.js');
    if (fs.existsSync(swPath)) {
      let src = fs.readFileSync(swPath, 'utf8');
      if (src.includes('__SW_VERSION__')) src = src.replaceAll('__SW_VERSION__', buildId);
      /* Precache suchi: dist ki saari program files (JS/CSS chunks,
       * HTML, icons, chhoti data files) — taaki pehli baar offline
       * khulne par bhi HAR page chale, sirf khule hue nahi.
       * 2MB se badi files (bada catalogue aadi) chhod do — wo
       * pehle istemal par runtime-cache ho jati hain. */
      if (src.includes('/*__PRECACHE__*/')) {
        const distDir = path.resolve(process.cwd(), 'dist');
        const files: string[] = [];
        const walk = (dir: string) => {
          for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) { walk(full); continue; }
            const rel = './' + path.relative(distDir, full).split(path.sep).join('/');
            if (rel === './sw.js' || rel === './landing.html' || rel.startsWith('./data/catalog-')) continue;
            if (!/\.(js|css|html|png|webp|webmanifest|json|svg|woff2?)$/i.test(rel)) continue;
            try { if (fs.statSync(full).size > 2_000_000) continue; } catch { continue; }
            files.push(rel);
          }
        };
        try { walk(distDir); } catch { /* dist na mile to khaali suchi */ }
        src = src.replace('/*__PRECACHE__*/[]', `/*__PRECACHE__*/${JSON.stringify(files.sort())}`);
      }
      fs.writeFileSync(swPath, src);
    }
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [react(), stampServiceWorker],
  base: './',
  resolve: { alias: { '@': path.resolve(process.cwd(), 'src') } },
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true, cors: true },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __BUILD_ID__: JSON.stringify(buildId),
    __COMMIT__: JSON.stringify(commit),
  },
  esbuild: mode === 'production' ? { drop: ['debugger'], pure: ['console.debug', 'console.trace'] } : {},
  build: {
    chunkSizeWarningLimit: 1200,
    sourcemap: false,
    cssCodeSplit: true,
    reportCompressedSize: false,
    rollupOptions: {
      /* Do entry: POS app (index.html) aur standalone guest menu
       * (menu.html). Guest entry sirf QrOrder ko kheenchti hai —
       * POS ke pages is bundle me aate hi nahi. */
      input: {
        main: path.resolve(__dirname, 'index.html'),
        menu: path.resolve(__dirname, 'menu.html'),
      },
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          data: ['dexie', 'dexie-react-hooks', 'zustand'],
          qr: ['qrcode'],
          media: ['html-to-image'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    coverage: { reporter: ['text'] },
  },
}));
