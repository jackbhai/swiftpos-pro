# SwiftPOS Pro — Integrations (Phase G)

Har integration **optional** hai aur **gated** hai: jab tak user Settings →
Integrations me keys daal kar **Test Connection pass** nahi karta, uske
features app me kahin nahi dikhte. Keys sirf user ke apne device par
(localStorage/settings) rehti hain; backup export me secrets **by default
nahi** jate (opt-in toggle + warning ke saath hi jate hain).

## Connector list — mode ke saath (sach, bina sajawat)

### Payments
| Connector | Mode | Kaise kaam karta hai |
|---|---|---|
| Razorpay | **Full** (browser) | Payment Links API — link banao, status check, sale paid mark |
| Stripe | **Full** (browser) | Payment Links API (secret key, dashboard restricted key salah) |
| Cashfree | **Full** (browser) | Payment Links API (x-client-id/secret) |
| PayPal | **Full** (browser) | OAuth + Orders API → approve link; capture par paid |
| PayU | **Bridge** | Hash server par banta hai — neeche spec |
| PhonePe | **Bridge** | X-VERIFY checksum server par — neeche spec |
| Paytm | **Bridge** | Checksum server par — neeche spec |
| Custom Payment REST | **Full** (generic) | User ka apna link-create/status endpoint (JSON paths configurable) |

### Messaging & Alerts
| Connector | Mode | Unlock |
|---|---|---|
| WhatsApp Cloud API (Meta) | **Full** | Bill/khata/refill auto-send (text pehle, template fallback) |
| MSG91 SMS | **Full** | Bill/khata/refill SMS |
| Resend Email | **Full** | Bill email + owner report email |
| Telegram Bot | **Full** | Owner alerts (badi sale, day-close, low-stock) |
| ntfy | **Full** | Wahi alerts, bina key |
| Discord webhook | **Webhook-only** | Owner alerts |
| Slack webhook | **Webhook-only** | Owner alerts |
| Generic Webhook | **Webhook-only** | Events: sale.created, day.close, stock.low, sale.big → Zapier/Make/Pabbly |

### Data, AI, Print, Delivery
| Connector | Mode | Unlock |
|---|---|---|
| Google Drive | **Full** (GIS token flow) | Auto/manual backup, list, 1-tap restore. Token ~1 ghante ka hota hai — dobara connect ek tap ka hai (wizard me saaf likha hai) |
| Google Sheets | **Full** (Apps Script webhook) | Products/Sales/Day-close "Sheets par bhejo" (script app me ready milta hai) |
| Google Calendar | **Full** (Apps Script webhook) | Appointment bante hi calendar event |
| Gemini AI | **Full** | Photo-se-product, AI reorder salah, bill narration |
| OpenAI | **Full** | Wahi AI features (dusra provider) |
| PrintNode | **Full** | Cloud printer par receipt |
| Shiprocket | **Full** (token login) | Delivery order push. CORS block ho to wizard me bata diya jata hai — bridge par bhi chal sakta hai |
| GSP (e-invoice) | **Bridge/generic** | IRN banana — GSP subscription user ka apna; app generic REST adapter deta hai |

### Databases (Phase F layer par presets — sab `swiftpos_sync` model)
| Provider | Mode | Note |
|---|---|---|
| Supabase | **Full** | True realtime (LIVE screens asal live) |
| Firebase | **Full** | 3-sec polling |
| Custom REST | **Full** | docs/bridge bridge.js/.php ready |
| MongoDB Atlas | **Full** | Data API |
| Airtable | **Full** | 1,000 record free limit |
| PocketBase | **Full** | Apna server; collection `swiftpos_sync` |
| Turso (libSQL) | **Full** | HTTP API; table DDL app khud bhejta hai |
| Upstash Redis | **Full** | REST; ek key ke andar JSON map |
| Appwrite | **Full** | Databases API; database+collection ID chahiye |
| NocoDB | **Full** | Table records API |
| Baserow | **Full** | Database rows API |
| Neon (Postgres) | **Bridge** | Browser se seedha nahi — REST bridge par `provider: rest` |
| PlanetScale (MySQL) | **Bridge** | Wahi — bridge mode |

### Bina key — hamesha uplabdh (G5)
- **Roles & Permissions** — Owner/Manager/Cashier (PIN login), route gating,
  refund ijazat, discount seema (cashier 10%, manager 50%).
- **Tally export** — Sales/Purchase voucher XML (Tax Centre → Tally tab).
- **GSTR-3B summary** + **e-invoice JSON** (IRN-ready) — Tax Centre.
- **Auto local backup** — daily/weekly auto-download + Dashboard chetaavni.
- **Hardware** — Web Bluetooth thermal printer, Web Serial tarazu
  (Chrome/Android; unsupported browser par saaf sandesh, koi dead button nahi).

## Bridge spec — payment signing endpoints

PayU/PhonePe/Paytm ke secret se browser me hash/checksum banana surakshit
nahi hai (secret sabko dikh jayega). Isiliye ye teenon **bridge mode** me
hain: user apna chhota server (wahi REST bridge chal sakta hai) khada karta
hai, app sirf ye endpoints call karti hai:

```
GET  /ping                                  → { ok: true }
POST /pay/:provider/link                    → link banao
     body: { amount, refId, phone?, name?, note? }
     resp: { ok: true, id, url }
GET  /pay/:provider/status/:id              → { ok: true, status: "paid"|"pending"|"failed", txnId? }
```

`:provider` = `payu` | `phonepe` | `paytm`. Bridge ke andar:

- **PayU** — hash = SHA512(key|txnid|amount|productinfo|firstname|email|udf1..10|salt),
  POST `https://secure.payu.in/_payment`; status: `verify_payment` API (hash ulta kram).
- **PhonePe** — X-VERIFY = SHA256(base64payload + "/pg/v1/pay" + saltKey) + "###" + saltIndex,
  POST `https://api.phonepe.com/apis/hermes/pg/v1/pay`; status GET par wahi checksum.
- **Paytm** — checksum `paytmchecksum` library se (merchant key server par),
  `initiateTransaction` → txnToken → checkout URL; status `order/status` API.

Bridge ka URL + token app me Integrations → (PayU/PhonePe/Paytm) card me
bharna hai. **App kabhi merchant salt/secret nahi maangti** — wo sirf bridge
server par rehte hain. Yahi surakshit tareeka hai.

Neon/PlanetScale bhi isi bridge par chalte hain: bridge unke SQL ko
`swiftpos_sync` table par chalata hai, app ke liye wo sirf ek Custom REST
provider hai (docs/DATABASE.md ka bridge spec).
