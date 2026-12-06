# SwiftPOS Pro v15.0 — Desktop, Mobile & Local Server Guide

SwiftPOS Pro v15.0 runs identically as:
1. **Offline-First Web / PWA** (`dist/`)
2. **Windows / macOS / Linux Desktop Software** (`packaging/desktop/`)
3. **Android APK Mobile App** (`packaging/android/`)
4. **Shop Wi-Fi Local LAN Server** (`packaging/server/`)

---

## 1. Desktop Software (Windows, macOS, Linux — Electron)

### Key Desktop Capabilities
- **Persistent Origin Port (`47890`):** IndexedDB & localStorage data remains intact across every restart.
- **Silent Native Thermal Printing:** Automatically prints receipts via `swiftposNative.printHTML(..., true)` without browser dialogs.
- **Multi-Monitor Customer Display:** Launches `/#/display` fullscreen on a secondary monitor from the System Tray or Print Queue card.
- **Local Disk Auto-Backups:** Every `exportBackup()` writes a copy to `~/Documents/SwiftPOS-Backups/`.
- **System Tray & Single-Instance Lock:** Quick access to POS & 2nd Display.

### Build Desktop Installers
```bash
npm run build
cd packaging/desktop
npm install
npm run prepare-app
npm run dist       # Windows NSIS + Portable
npm run dist:all   # Windows + macOS DMG + Linux AppImage/DEB
```

---

## 2. Mobile Software (Android APK — Capacitor)

### Key Mobile Capabilities
- Hardware USB/Bluetooth barcode scanner `captureInput` enabled
- Mixed-content LAN access enabled for local shop servers and thermal bridges
- Continuous batch camera scanning, top-docked non-blocking toasts, and `40px+` touch targets

### Build Android APK
```bash
npm run build
cd packaging/android
npm install
npm run sync
cd android && ./gradlew assembleRelease
```

---

## 3. Shop Wi-Fi Local LAN Server

```bash
cd packaging/server
bash build-pack.sh
```
Run `start.bat` (Windows) or `./start.sh` (Linux/macOS) to serve SwiftPOS Pro offline across all phones, tablets, and counters on the same shop Wi-Fi.
