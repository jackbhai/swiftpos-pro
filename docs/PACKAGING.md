# SwiftPOS Pro — Packaging: har roop, update ki poori kahani

Ek hi web app, **chaar roop**. Teeno packaged roop sirf *lifafe* hain —
wo production build (`npm run build` → `dist/`) ko **copy** karke
lapette hain. **Live website ka code, build aur deploy inse kabhi nahi
badalta** (packaging ka saara kaam `packaging/` folders + ek alag
`release.yml` workflow me hai; site `deploy.yml` se pehle ki tarah
chalti hai).

| Roop | Kya hai | Kiske liye | Update kaise |
|---|---|---|---|
| **Website / PWA** | https://jackbhai.github.io/swiftpos-pro/ — browser me kholo, "Install" karke icon bana lo | Sabse aasan; phone/PC dono | **Apne aap** — service worker naya version khud le aata hai (kuch karna nahi) |
| **Android APK** | `packaging/android/` (Capacitor) — file bhejo, tap karke install | Dukaan-daar ke Android phone; bina net hamesha khulta hai | App khulne par `latest.json` check → banner "Update karo" → nayi APK purani par install (data safe) |
| **Windows app** | `packaging/desktop/` (Electron) — Setup `.exe` installer | Billing counter ke PC | electron-updater: start par check, download, poochh kar restart-install |
| **Local Server pack** | `packaging/server/` — ek PC par Node server, baaki devices WiFi par | Badi dukaan/restaurant: billing + kitchen + TV, **internet zero** par bhi live | Server `/__status` page par update notice (net ho tab check); naya pack replace karo — **data pack ke bahar (`swiftpos-data/`) rehta hai, safe rehta hai** |

## Ek release = sab roop ek saath

Tag lagao (`v14.1.0`) ya Actions se **Release** workflow haath se chalao:

1. `android` job — signed APK (keystore secret ho to release-sign,
   warna debug-signed fallback, warning ke saath)
2. `windows` job — NSIS installer `.exe` + `latest.yml`
3. `serverpack` job — server pack `.zip`
4. `release` job — teeno + **`latest.json`** GitHub Release par attach

`latest.json` hi wo kagaz hai jise packaged copies padhti hain:
```json
{ "version": "14.1.0",
  "assets": { "apk": "https://…/SwiftPOS-Pro-14.1.0.apk",
              "windows": "https://…/SwiftPOS-Pro-Setup-14.1.0.exe",
              "server": "https://…/SwiftPOS-Server-14.1.0.zip" } }
```

## Secrets / keys ki list (repo Settings → Secrets → Actions)

| Secret | Kaam |
|---|---|
| `SWIFTPOS_KEYSTORE_B64` | Android release keystore (base64) |
| `SWIFTPOS_KEYSTORE_PASSWORD` | keystore password |
| `SWIFTPOS_KEY_ALIAS` | `swiftpos` |
| `SWIFTPOS_KEY_PASSWORD` | key password |

- **Keystore ka backup** = sabse zaroori kaam. Kho gaya to APK updates
  band (poora prakaran: `packaging/android/README.md`).
- Windows ke liye koi secret nahi chahiye (electron-updater GitHub
  Releases se padhta hai). **Code-signing certificate nahi hai** —
  pehli install par SmartScreen chetaavni aayegi, ye sach
  `packaging/desktop/README.md` me likha hai.
- Tauri isiliye nahi chuna: uske updater keypair + Rust toolchain ka
  alag bojh; Electron ka updater seedha GitHub Releases par chalta hai.

## Dukaan-daar ke liye kaun sa roop kab

- **Ek phone, ek dukaan** → APK (ya seedha PWA).
- **Counter par PC** → Windows app (printer/tarazu ke saath behtar).
- **Restaurant / badi dukaan, kai screens, net bharosemand nahi** →
  Local Server pack: ek PC server, kitchen/TV/phone sab local WiFi par,
  sync + live screens bina internet.
- **Sab kuch, hamesha latest** → website/PWA apne aap update hoti hai;
  baaki roop har GitHub Release ke saath naye bante hain.

## Data ka sach (har roop me)

Har roop me dukaan ka data **usi device/PC par** rehta hai
(IndexedDB / server pack ka `swiftpos-data/`). Ek roop se dusre roop me
jaana ho to app ke **Backup → Restore** se data le jao, ya Settings →
Cloud me koi provider jod kar sync karo — roop badalne se data ka
format nahi badalta.
