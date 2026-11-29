# SwiftPOS Pro — Windows Desktop App (Electron)

**Choice, one line:** Electron isiliye chuna — Tauri ko Rust toolchain
chahiye aur is repo ke CI/VM me wo bojh hai; electron-builder +
electron-updater GitHub Releases ke saath tried-and-tested hai.
(Keemat: installer bada hota hai, ~90–110 MB.)

Ye sirf ek **lifafa** hai: andar wahi production web build chalta hai
(ek localhost static server par, taaki fetch/service-worker website
jaise hi chalein). **Web app ke source ko ye pack haath nahi lagata.**

## Chalana / banana

```bash
# repo root me pehle:
npm run build
cd packaging/desktop
npm install
npm run prepare-app   # dist/ → app/, icon taiyaar
npm start             # local test (Electron window)
npm run dist          # Windows NSIS installer → release/
```

CI me ye kaam `release` workflow khud karta hai (windows runner par).

## Auto-update

- electron-updater, provider = GitHub Releases (`jackbhai/swiftpos-pro`).
- App start par check → naya version download → user se poochh kar
  restart + install. Offline ho to chup rehta hai, kaam nahi rokta.
- **Signing ki sachhai:** hamare paas Windows code-signing certificate
  nahi hai — isliye pehli baar install par Windows **SmartScreen**
  "unknown publisher" dikhayega ("More info → Run anyway" se aage
  badhna hoga). Certificate aane par `package.json > build.win` me
  `certificateFile` jodna hoga, updater waisa hi chalega.

## Data

Data Electron ke browser profile (IndexedDB) me rehta hai — PC par
offline-first, bilkul PWA jaisa. Cloud sync chahiye to app ke andar
Settings → Cloud se koi bhi provider jodo (website wala hi tareeka).
