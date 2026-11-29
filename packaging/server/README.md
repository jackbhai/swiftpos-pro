# SwiftPOS Pro — Local Server Pack

Dukaan ke **ek PC par ye server chalao**, phir dukaan ki **saari devices
(billing PC, kitchen screen, TV, phone) sirf usi WiFi par** SwiftPOS
chala sakti hain — **internet bilkul zero**, phir bhi sync + live screens
sab chalega, kyunki "database" dukaan ke andar hi hai.

Run ONE PC as the server; every other device on the same WiFi opens the
printed URL in a browser. No internet needed.

## Setup (5 minute)

1. **Node.js 18+** us PC par install karo — https://nodejs.org (ek baar,
   install ke liye internet lagega; uske baad kabhi nahi).
2. Ye poora `SwiftPOS-Server` folder PC par kahin rakh do
   (jaise `C:\SwiftPOS-Server` ya Desktop par).
3. Start karo:
   - **Windows:** `start.bat` par double-click
   - **Linux/Mac:** terminal me `./start.sh`
4. Screen par address print hoga, jaise `http://192.168.1.5:8787` —
   **wahi address** baaki devices ke browser me kholo. Bas, app chal gaya.
5. Pehli baar har device par browser menu se **"Install / Add to Home
   screen"** kar lo — phir icon se khulega, bilkul app ki tarah.

## Devices ko aapas me sync / live screens ke liye

Server PC par app kholo → **Settings → Cloud**:
- Provider: **Custom REST**
- Endpoint: `http://192.168.1.5:8787/api` (apna wala address + `/api`)
- Test Connection → Sync ON

Baaki devices par bhi yahi endpoint bharo. Ab billing par kata bill
kitchen/TV screen par live dikhega — sab dukaan ke WiFi ke andar.

## Data kahan rehta hai (zaroori)

Data is pack folder ke **bahar** rehta hai — pack folder ke saath wale
`swiftpos-data` folder me (`swiftpos-data.json`). Isliye:

- **Update karna ho** to naya pack download karke purana `SwiftPOS-Server`
  folder replace kar do — **data apne aap safe rahega**, kuch setup dobara
  nahi karna.
- Backup ke liye bas `swiftpos-data` folder ki copy rakh lo.
- Server chalte samay screen par / `http://localhost:8787/__status`
  kholne par version, data folder aur **naya update uplabdh hai ya nahi**
  — sab dikhta hai (update check sirf tab, jab PC par internet ho).

## Dhyaan do

- Server wala PC dukaan khule samay **chalta rehna chahiye** (sleep band
  kar do us PC par). Baaki devices apna kaam offline bhi kar sakti hain —
  server wapas aate hi sync ho jayega.
- WiFi router wahi purana wala chalega; internet connection ki zaroorat
  nahi, sirf ek hi network par saari devices honi chahiye.
- Chaaho to API par token laga sakte ho: start se pehle env
  `SWIFTPOS_TOKEN=<apna-secret>` set karo aur app ke Cloud config me wahi
  token bharo.

## Developers

- Pack banana: repo root se `bash packaging/server/build-pack.sh`
  (web build karke `dist-pack/` me assemble karta hai).
- Port badalna: env `PORT` (default 8787). Data folder: env
  `SWIFTPOS_DATA_DIR`.
