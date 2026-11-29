# SwiftPOS Pro — Android APK (sideload, Play Store NAHI)

Capacitor lifafa: andar wahi production web build chalti hai.
**Web app ke source ko ye pack haath nahi lagata** — `scripts/prepare-web.sh`
`dist/` ki ek COPY banata hai (`web/`, gitignored), aur update-check wala
chhota script sirf usi copy me jodta hai.

- App ID: `in.jackbhai.swiftpos` · Naam: **SwiftPOS Pro**
- Icon/splash: app ke apne PWA icons se bane hain.

## ⚠️ KEYSTORE — SABSE ZAROORI BAAT

Release APK `keystore/swiftpos-release.jks` se sign hoti hai
(passwords `keystore/keystore.properties` me; dono **gitignored** hain,
repo me kabhi nahi jayenge).

> **Is keystore file ka backup rakho — Google Drive / pen-drive, do jagah.**
> Android ka niyam hai: **update hamesha USI keystore se sign hona
> chahiye** jis se pehli APK sign hui thi. Keystore kho gaya to purani
> app par update install NAHI hoga — app uninstall karke data khona
> padega. Naya keystore = nayi app.

Local keystore banana (ek baar):
```bash
mkdir -p keystore
keytool -genkeypair -v -keystore keystore/swiftpos-release.jks \
  -alias swiftpos -keyalg RSA -keysize 2048 -validity 10000
cat > keystore/keystore.properties <<EOF
storeFile=swiftpos-release.jks
storePassword=<jo password rakha>
keyAlias=swiftpos
keyPassword=<wahi password>
EOF
```

## CI (GitHub Actions) ke secrets

Release workflow ko ye repo secrets chahiye (Settings → Secrets →
Actions). Na ho to workflow **debug-signed APK** banayegi (sirf testing
ke liye theek; asli baantne/updates ke liye release keystore zaroori):

| Secret | Kya hai |
|---|---|
| `SWIFTPOS_KEYSTORE_B64` | `base64 -w0 keystore/swiftpos-release.jks` ka output |
| `SWIFTPOS_KEYSTORE_PASSWORD` | keystore ka password |
| `SWIFTPOS_KEY_ALIAS` | `swiftpos` |
| `SWIFTPOS_KEY_PASSWORD` | key ka password (aksar wahi) |

## Local build

```bash
# repo root: npm run build
npm install
npm run prepare-web     # dist → web/ (packaged copy)
npx cap sync android
cd android && ./gradlew assembleRelease   # Android SDK + JDK 17 chahiye
# APK: android/app/build/outputs/apk/release/app-release.apk
```

## Update kaise hota hai

Packaged copy me `update-check.js` hai (sirf is copy me): app khulne par
GitHub Release ka `latest.json` dekhta hai — naya version ho to neeche
banner: **"Naya version uplabdh hai — Update karo"** → nayi APK download
→ install (purani ke upar, data safe — jab tak keystore wahi hai).
