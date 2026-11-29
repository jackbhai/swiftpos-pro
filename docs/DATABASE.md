# SwiftPOS Pro — Apna Database Jodo (Full Tutorial)

SwiftPOS Pro pehle se **offline-first** hai: bina database ke ek device par sab kuch chalta hai.
Database jodne se do cheezein unlock hoti hain:

1. **Multi-device sync** — saara data (products, sales, stock, khata…) cloud par, har device ek.
2. **LIVE screens** — billing counter par kata order usi pal kitchen screen, mithai/packing counter
   aur badi TV status board par: *Ban raha hai → Taiyaar hai → Pack ho gaya.*

> In-app version: **Help → "Apna Database Jodo"** aur **Cloud page → Setup Wizard** — steps wahi hain jo yahan likhe hain.

---

## Kaun sa provider chunoon?

| Provider | Kharcha | Setup | Live screens | Kiske liye best |
|---|---|---|---|---|
| **Supabase** | Free 500MB | 5 min | ✅ **True realtime** (pal-bhar me) | Sabse best — khaas kar restaurant/cafe/bakery jahan live screens chahiye |
| Firebase | Free (Spark) | 7 min | 3-sec polling | Jo pehle se Google/Firebase use karta ho |
| MongoDB Atlas | Free 512MB | 8 min | 3-sec polling | Mongo pasand karne walon ke liye |
| Airtable | Free 1,000 records | 6 min | 3-sec polling | Bahut chhoti dukaan, spreadsheet jaisa data dekhna ho |
| Custom REST (apna server) | Apna server | Developer ke saath | 3-sec polling | Jinke paas pehle se MySQL/PostgreSQL/server hai |

---

## 1) Supabase (recommended)

1. [supabase.com](https://supabase.com) → **Start your project** → free account (GitHub/email).
2. **New Project** → naam (jaise `meri-dukaan`) → mazboot database password (note kar lo) →
   Region **Singapore** → Create. Project banne me 1–2 minute lagte hain.
3. Left menu → **SQL Editor** → neeche wala SQL pura paste karke **Run**:

```sql
create table if not exists swiftpos_sync (
  id text primary key,
  table_name text not null,
  row_id text not null,
  data jsonb not null,
  updated_at bigint not null default 0,
  device_id text,
  deleted boolean default false
);
create index if not exists swiftpos_sync_tbl on swiftpos_sync (table_name, updated_at);
alter table swiftpos_sync enable row level security;
create policy "swiftpos all" on swiftpos_sync for all using (true) with check (true);
-- Live screens (kitchen / TV board) ke liye realtime on:
alter publication supabase_realtime add table swiftpos_sync;
```

4. Left menu → **Settings → API** → **Project URL** aur **anon public** key copy karo.
5. SwiftPOS → **Cloud & Devices** → Supabase chuno → URL + anon key paste → **Test Connection**.
   `Supabase table mil gaya ✅` aaye to **Sync ON karo**.
6. Doosre devices par wahi URL + key daalo — ho gaya.

**Security note:** upar wali policy test/small-shop setup ke liye open hai (anon key jiske paas ho, wo
data padh/likh sakta hai). Badi dukaan ke liye Supabase Auth ke saath apne users par policy seemit karo.

## 2) Firebase (Firestore)

1. [console.firebase.google.com](https://console.firebase.google.com) → project banao.
2. **Build → Firestore Database → Create database → Start in test mode → Enable.**
   ⚠️ Test mode **30 din** me band ho jata hai — isiliye step 4 zaroori hai.
3. ⚙️ **Project settings → General → Your apps → web `</>`** → app register karo →
   `firebaseConfig` me se **projectId** aur **apiKey** note karo.
4. **Firestore → Rules** me ye paste karke Publish karo:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /swiftpos_{table}/{doc} {
      allow read, write: if true; // TEST setup — production me Auth-based rules lagayein
    }
  }
}
```

(Collection prefix badla ho to `swiftpos_` ki jagah apna prefix likho.)

5. SwiftPOS → Cloud → Firebase → Project ID + Web API key → Test → Sync ON.

**Production salah:** asli dukaan par Firebase Authentication on karke rules ko
`allow read, write: if request.auth != null;` jaisa seemit karo, aur app me apna
login flow jodo. Open rules sirf apne bharose ke setup ke liye hain.

## 3) MongoDB Atlas (Data API)

1. [mongodb.com/atlas](https://www.mongodb.com/atlas) → free account → **M0 FREE** cluster →
   region **Mumbai (ap-south-1)** → Create.
2. Database user banao (password note kar lo). **Network Access → Allow access from anywhere
   (0.0.0.0/0)** — app browser se chalti hai, isiliye zaroori hai.
3. Left menu → **Data API → Enable** → Data Source = apna cluster → **API Key** banao, copy karo.
   Usi page par **App ID** (`data-xxxxx`) dikhega.
4. SwiftPOS → Cloud → MongoDB Atlas → App ID, API key, Cluster name (jaise `Cluster0`),
   Database name (jaise `swiftpos`) → Test → Sync ON.
   Pehla sync `swiftpos_sync` collection khud bana dega.

## 4) Airtable

1. [airtable.com](https://airtable.com) → free account → **Create a base** (naam: SwiftPOS).
2. Ek table banao — naam bilkul: **`swiftpos_sync`**. Columns:
   `id` (Single line text, primary), `table_name` (Single line text), `row_id` (Single line text),
   `data` (Long text), `updated_at` (Number), `device_id` (Single line text).
3. Base ke URL se **Base ID** lo: `airtable.com/appXXXXXXXX/…` — `app…` wala hissa.
4. Profile → **Developer hub → Personal access tokens → Create token** →
   scopes `data.records:read` + `data.records:write`, Access = apna base → token copy karo.
5. SwiftPOS → Cloud → Airtable → Base ID + token → Test → Sync ON.
   ⚠️ Free plan: 1,000 records/base — badi dukaan ke liye Supabase/Firebase lo.

## 5) Apna server — Custom REST bridge (MySQL / PostgreSQL / SQLite)

**Sach baat:** koi bhi browser app MySQL/PostgreSQL se *seedha* baat nahi kar sakti —
beech me ek chhota bridge program chahiye jo HTTPS REST ko DB tak le jaye.
Ready-made bridge is repo me hai:

- [`docs/bridge/bridge.js`](bridge/bridge.js) — Node.js, koi npm package nahi chahiye.
  SQLite built-in jaisi file-DB default hai; MySQL/Postgres ke liye apni query layer jodo (comments me jagah di hai).
- [`docs/bridge/bridge.php`](bridge/bridge.php) — PHP + PDO (MySQL/PostgreSQL/SQLite teeno),
  shared hosting par seedha chalega.

### Bridge spec (apna bridge kisi bhi bhasha me banao)

Base URL = tumhara endpoint, jaise `https://api.meridukaan.com/sync`.
Har request par header: `Authorization: Bearer <token>` (token bridge ke env me set hota hai).
CORS header zaroori: `Access-Control-Allow-Origin: *`.

| Endpoint | Kaam | Format |
|---|---|---|
| `GET /ping` | Connection test | `200 {"ok":true}` |
| `POST /:table` | Rows upsert karo | Body: `{"rows": [ {...}, ... ], "device": "dev_x"}` → `200 {"ok":true,"count":n}` |
| `GET /:table?since=<ms>` | `updated_at > since` wali rows do (ek baar me max 500) | `200 {"rows":[{row}, ...], "cursor":<ms>, "hasMore":true/false}` |

**Pagination contract (zaroori):** ek pull me 500 se zyada rows kabhi mat do.
Response me `cursor` = aakhri row ka `updated_at` aur `hasMore` = aur rows
bachi hain ya nahi — app isi cursor ko save karke `hasMore` khatm hone tak
aage pull karti rahti hai, isliye bade catalogue (27,000+ products) bhi poori
tarah dusri device par pahunchte hain. Cursor hamesha **server ke
`updated_at`** se banta hai, device ki ghadi se kabhi nahi. Purane bridge jo
sirf array (`[ {row}, ... ]`) lautate hain, unse bhi app kaam karti hai —
lekin tab sirf pehle 500 rows aayenge; poori sync ke liye envelope wala
format lagao. Delete bhi isi raste se sync hota hai: deleted row
`{"id": ..., "_deleted": true, "updatedAt": ...}` bankar aati hai aur dusri
devices use apne yahan se hata deti hain.

Har row ke andar `id` (string) aur `updatedAt`/`ts` (ms epoch) hota hai — bridge inhe
ek `swiftpos_sync`-jaisi table me `id` primary key ke saath upsert kare:
`id = "<table>:<rowId>"`, `table_name`, `data` (poora row JSON), `updated_at`.

Bridge chala kar SwiftPOS → Cloud → **Custom REST API** → endpoint + token → Test → Sync ON.

---

## LIVE screens kaise setup karein

1. Har device par wahi database config daalo aur Sync ON karo.
2. **Cloud → Live Screens tab** me har device ka **role** chuno:
   Billing / Kitchen / Counter / TV Board / Packing / Worker — aur counter device par apna **station**.
3. **Stations:** har item kis station banta hai —
   product par seedha station (Inventory → product → *Live station*), ya
   **Category → Station mapping** (Cloud → Live Screens). Dono na ho to system ka default station.
   Har trade ke ready stations: Restaurant/Cafe — Kitchen, Tandoor, Juice/Coffee Counter, Packing ·
   Sweets — Mithai Counter, Packing · Bakery — Kitchen, Counter, Packing ·
   Pharmacy/Kirana — Counter, Packing · Garage — Workshop · Electronics — Repair Counter.
4. Bill bante hi order saari screens par. Station screen par har line:
   **Shuru karo → Taiyaar ✓ → Pack ✓**. Saari lines pack = TV par **Pack ho gaya**.
   Billing screen par upar live status chips wapas dikhte hain.
5. **Customer Display** dusri device par kholo — DB on ho to billing cart cloud se live mirror hoga.

Niche ke khaas screens (sab ek hi engine par):
Restaurant/Cafe — kitchen + station counters + TV board ·
Bakery/Sweets — mithai/packing counter (delivery slot ke hisaab se sorted) + TV ·
Salon — stylist screen (aaj ke appointments + running services) + waiting token board ·
Garage — mechanic screen (assigned job cards, stage buttons) + gaadi status board ·
Pharmacy — packing counter + "Dawai Taiyaar" token board ·
Electronics — repair status board · Kirana — phone/online orders ki packing queue.

## Troubleshooting

| Dikkat | Ilaaj |
|---|---|
| Supabase: "Table swiftpos_sync nahi mila" | SQL Editor me upar wala SQL chalao (realtime wali line ke saath) |
| Airtable: table nahi mila / 422 | Table ka naam `swiftpos_sync`, `updated_at` = Number, `data` = Long text |
| Firebase: permissions error | Rules publish karo — test mode 30 din me band ho jata hai |
| Firebase: API key invalid | Sahi project ki Web API key dobara copy karo |
| Supabase: 401 | `anon public` key lo (service_role nahi); URL ke aakhir me `/` na ho |
| MongoDB: Data API 404 | Data API Enable karo; App ID `data-xxxxx` wala lo; Network Access me 0.0.0.0/0 |
| Test pass, sync nahi | "Sync ON" toggle dekho; Live sync tab me pending ghatna hi saboot hai |
| Live screen der se update | Sirf Supabase true-realtime hai; baaki par 3-sec polling aam hai. Supabase par der ho to `alter publication` wali line check karo |
| Dusre device par purana data | Dono par EK HI project/keys; dusre par Full download dabao |
| Custom REST: CORS error | Bridge par `Access-Control-Allow-Origin: *` header jodo (ready bridge me hai) |

## Data model (developers ke liye)

Saare providers ke peeche ek hi table hai — **`swiftpos_sync`**:
`id = "<table>:<rowId>"`, `table_name`, `row_id`, `data` (poora row JSON), `updated_at` (ms),
`device_id`, `deleted`. Isi par sync tables (products, sales, orders, serviceJobs, appointments…)
ke saath do khaas tables chalti hain: **`liveOrders`** (LiveOrder JSON — station lines + status)
aur **`liveCart`** (customer display mirror, ek row `cart_main`). Conflict rule: last-write-wins
(settings me badal sakte ho: newest / cloud / local).
