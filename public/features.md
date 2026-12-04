# SwiftPOS Pro — Feature List

**Counting rule (binding for this file):** one real capability = one feature.
Buttons, toggles, tabs and settings switches are NOT features — the capability
they switch on is. Related micro-actions are not split artificially (a Cash
button and a UPI button are one payment capability), and big areas are not
lumped into one line either (split payment, khata sale, exchange, weight
billing and service billing are separate features). Internal engineering
(caches, schema versions, CI, bundle splits) is not counted. Every entry
below maps to something the software actually does for the shop today.

## Business systems & shop setup
1. 11 complete business systems in one app — restaurant, pharmacy, kirana/supermarket, retail/fashion, electronics/mobile, salon/spa/clinic, hardware/building material, bakery/sweets, cafe/QSR, auto garage, general retail
2. Switching a system re-wires screens, wording, modules, POS capture fields and billing defaults without touching your data
3. Preview any system before activating: its features, day workflow, extra fields, screens and defaults
4. Per-system screen pruning — each trade sees only its own screens (a salon has no tables/menu; a kirana has no appointments)
5. 30 capability modules that can be forced on or off on top of any system
6. Shop vocabulary follows the trade (Product becomes Medicine/Dish/Service, Customer becomes Patient/Guest/Client)
7. Per-system accent colour, POS layout, default GST rate, paper size and receipt template
8. Each system ships a documented day-workflow so staff know the exact steps
9. First-run 5-step setup wizard: shop details, system pick, data import, UPI setup, app-lock PIN
10. Onboarding is remembered — the wizard never nags again, and demo data seeds only into an empty catalogue

11. Per-system bill captures: restaurant bills record table/token, guest count (pax) and steward
12. Pharmacy bills capture doctor name, prescription number and patient, printed on the bill
13. Kirana bills capture delivery choice and delivery area; lines capture weight
14. Fashion bills capture the salesman; lines capture size and colour
15. Electronics lines capture IMEI/serial and warranty months; the bill captures the payment plan (EMI)
16. Salon service lines record the stylist, duration and membership/package used
17. Hardware bills capture site/project and vehicle number, printed on the challan
18. Bakery bills capture the order-for date, delivery slot, advance paid and cake message; lines capture weight
19. Cafe bills capture the token number; lines capture size and add-ons
20. Garage bills require the vehicle number and capture odometer, make/model and labour per line
21. Captured system fields are stored on the sale and printed on the receipt automatically

## Billing & POS
22. Product grid and list layouts with fuzzy search across name, SKU, barcode and brand
23. Category browsing with favourites and recently-used products surfacing first
24. Camera barcode scanning with manual fallback, plus USB/Bluetooth scanner support via keyboard input
25. Stock-aware add to cart — stock-tracked items show Out of Stock at zero stock and can never be added or billed beyond available stock; services and untracked items always sell
26. Quantity steppers, direct quantity entry and decimal quantities for weighed goods
27. Weight quick keys and PLU weigh-barcode support for loose goods
28. Per-line price override and per-line discount (flat or %)
29. Per-line notes (kitchen instructions, remarks) that flow to the KOT/receipt
30. Bill-level discount (flat or %) with quick presets
31. Coupon engine: flat/percent, minimum bill, maximum cap, usage limit, expiry
32. Loyalty points redemption at billing with a max-redeem helper
33. Customer attach with instant create, straight from the bill
34. Sales channels on the bill: counter, takeaway, delivery, online
35. Dine-in table assignment from the floor plan
36. Hold and recall unlimited parked bills
37. Live bill totals: subtotal, discounts, taxable value, GST, round-off and profit
38. Service billing — services sell without decrementing stock, ever
39. Dual catalogue: products and services in one POS with separate tabs
40. Variant picker at billing (size/colour variants resolved to the right SKU)
41. Pharmacy batch and expiry shown and picked per POS line (FEFO order)
42. Exchange/buyback as a cart line that nets against the bill
43. Package/membership redemption at billing draws down the customer's visit balance
44. Worker/stylist picker per service line for commission attribution
45. Invoice numbering with custom prefix, padding and next-number control
46. Keyboard shortcuts for the whole billing flow
47. Scan beep, success chime and error buzz with haptic feedback

## Payments, UPI & charges
48. Payment modes: cash, UPI, card, wallet, credit (khata) and gift card/wallet codes
49. Split payment across multiple modes with live balance validation
50. Cash tendered with automatic change calculation and smart quick-cash denominations
51. Credit sale posts to the customer's khata automatically
52. Per-bill extra charges: service charge %, packaging, delivery, tip — each taxable-aware
53. Charges flow into totals, receipts, profit maths and reports
54. Unlimited UPI IDs with labels, a default UPI, and live QR preview per ID
55. NPCI-compliant UPI deep links and a dynamic QR for the exact bill amount on the payment screen
56. One-tap payment-app buttons (GPay, PhonePe, Paytm, any UPI app)
57. Download any UPI QR as a PNG for counter display
58. Split payments can include a UPI leg with its own QR
59. Bank account block (bank, holder, account no., IFSC) printed on invoices
60. Gift card / wallet payment at POS with live code validation and balance check
61. Partial gift-card cover tells you exactly how much to collect separately

## Receipts, templates & printing
62. 58mm and 80mm thermal receipts and A4 GST invoices
63. 21 built-in receipt designs, including Classic Thermal, Compact 58mm, Detailed Tax Thermal, Minimal Mono, Bold Header
64. Restaurant Bill template with table, channel, service charge and tip lines
65. Pharmacy Rx Bill template with drug licence, patient and pharmacist signature
66. Mithai/Halwai 80mm template with FSSAI header, 3-decimal kg quantities and rate-wise GST summary
67. Token/Queue Slip template with a giant order number
68. Gift Receipt template (items without prices)
69. Duplicate Copy template with CUSTOMER/MERCHANT watermark strip
70. UPI Pay-First template with a large scan-to-pay QR at the top
71. Loyalty Focus template with points-earned and savings panel
72. A4 GST Tax Invoice, A4 Modern Accent and A4 Minimal templates
73. A4 Quotation/Estimate and A4 Delivery Challan templates
74. Kitchen KOT template with big item names, notes and no prices
75. Shelf/Price Label strip template printed straight from a bill
76. Day Close (Z-Report) template
77. Template gallery with live thumbnail previews and full-screen preview on sample data
78. One-click test print for any template
79. Separate default templates for receipt, A4 invoice and KOT
80. Duplicate any built-in template as a starting point
81. Upload your own HTML template; built-in editor with live preview
82. Mustache-style token engine with 40+ documented tokens and click-to-copy chips
83. Print up to 4 copies with page breaks and a configurable duplicate label
84. Invoice barcode (Code128) printed on receipts
85. Amount-in-words in Indian crore/lakh format on invoices
86. Configurable shop header, GSTIN, footer note, print margin and font scale
87. Bluetooth thermal printing and USB printing via the browser
88. Cash drawer kick pulse from the hardware test bench
89. Thermal Hardware Studio: simulated 58/80mm roll rendering and 1-tap test prints

## Bill sharing
90. WhatsApp bill share as formatted text
91. WhatsApp bill share as a rendered PNG image from any template
92. Download the bill as a PNG image
93. Native Web Share on mobile sends the image straight into the chat
94. Share sheet on every past invoice in Sales history (text, image, save, preview, SMS, any app)
95. Share sheet from Customers purchase history and from the Returns desk
96. Image preview before sending, template picker inside the share sheet
97. Receipt downloaded as HTML
98. Customer-facing display mirrors the billing cart live on a second screen
99. Display shows a giant last-scanned item, running totals and a live UPI QR for the exact amount
100. Display shows an "aapne itna bachaya" savings banner when discounts apply

## Inventory & catalogue
101. Full product record: cost, price, MRP, margin %, stock, low-stock level, unit, GST, HSN
102. Batch number and expiry date per product
103. Rack/shelf location, brand and icon per product
104. Services as first-class catalogue items with duration and per-service commission %
105. Service consumables list — materials auto-deduct when the service is sold
106. Product variants (size/colour) with their own SKUs and stock
107. Salt/composition field on medicines for substitute search
108. Schedule tags (H, H1, X, OTC) on medicines
109. Filters for low stock, out of stock, expiring, favourites and inactive items
110. Category filter with 5 sort keys, table and card views
111. Stock adjustment with reasons (purchase, correction, damage, return) and quick amounts
112. Complete stock movement log with before/after values on every change
113. Stock valuation at cost and at retail
114. Dead-stock report with locked capital
115. Multi-select bulk editing: price ±%, set price, price from cost+margin, cost ±%, GST, low-stock level, stock add/set, category change, activate, deactivate, favourite
116. Bulk delete with snapshot-and-undo
117. Paginated, virtualised catalogue that stays smooth at 27,000+ products

## Labels & barcodes
118. Barcode and price label printing page with a Code128 generator
119. 3 label sizes, 1–6 columns, quantity per item and a live sheet preview
120. PLU weigh-barcode labels (EAN-13 with embedded weight) for loose kirana goods
121. Print labels straight from a bill via the label-strip template

## Customers & CRM
122. Customer record with GSTIN, birthday, address and notes
123. Automatic tiers (New/Silver/Gold/Platinum) from lifetime spend
124. Lifetime spend, visits, average ticket and last-visit tracking
125. Loyalty point balance with manual adjustment
126. Credit (khata) limit per customer with a warn-first guard — over-limit bills warn, and block only if the owner enables the block
127. One-tap dues settle from the customer record
128. Segments: VIP, credit due, has points, lapsed
129. Full purchase history per customer
130. WhatsApp outreach per customer
131. Colour/formula and profile note history on the client record (formula text, date, worker)
132. Package accounts per customer with remaining-visit balances
133. Package freeze — pause validity and push the expiry by the frozen days
134. Package share/transfer to another customer, moving the remaining visits
135. Package dunning list — holders with visits left who have not visited in 30+ days, with a WhatsApp reminder
136. Customer blocked flag honoured by campaign segments

## Loyalty, gift cards & wallets
137. Issue gift cards with face value and an auto-generated human-readable code, or your own printed code
138. Issue prepaid wallets customers can top up and spend down
139. Issue fixed-value discount vouchers
140. Assign a card to a customer or keep it bearer
141. Expiry date per card with expired cards flagged automatically
142. Redeem any amount against a card with live balance validation; balance never goes negative
143. Top up an existing wallet without issuing a new card
144. Full transaction history per card (issue, top-up, redeem) with timestamps
145. Activate/deactivate a card instantly (lost or stolen)
146. Printable gift-card design carrying a QR of the card code; scanning the QR fills the code at redemption
147. WhatsApp the balance and code to the customer in one tap
148. Search cards by code, customer or type; filter by type and active state
149. Liability dashboard: total outstanding prepaid balance owed to customers
150. Issued value, redeemed value and redemption-rate statistics
151. Points rules shown live: earning rate, point value, minimum redemption, expiry, birthday bonus
152. Top loyalty members leaderboard and total points liability converted to rupees
153. CSV export of every card with balances and status

## Price lists & rate cards
154. Price lists for wholesale, retail, staff and distributor pricing
155. Percent-off price lists computed from MRP
156. Cost-plus-margin price lists
157. Manual per-item price lists for negotiated rates, with per-item override and reset to formula
158. Unlimited price lists, each independently active or paused
159. Tag a price list to a customer tag so the right rate reaches the right buyer
160. Live preview of computed prices before saving, side-by-side with MRP and margin
161. Warning when a computed price falls below cost
162. Printable A4 rate card and full CSV export
163. Margin-band analysis: items grouped by profitability band, with per-band CSV export
164. Negative-margin detector across the whole catalogue
165. Rounding rules so list prices come out in clean numbers
166. Duplicate a price list as a starting point

## Vendors & purchasing
167. Vendor record with GSTIN, payables and drug licence number + validity (pharmacy)
168. Licence state shown per vendor: ok, expiring soon, expired
169. Purchase order builder with product search and auto-suggested reorder quantities
170. PO statuses: draft, ordered, partial, received, cancelled
171. Receive a PO to auto stock-in, update cost and write the stock log
172. Receiving from an expired-licence vendor warns clearly — and never blocks (Freedom First)
173. Distributor order export: send a PO as CSV, as JSON, or as a WhatsApp order message
174. Supplier-bill photo entry: photograph a bill and AI drafts the purchase lines for you to edit before saving (needs the Gemini integration)
175. Vendor call and WhatsApp shortcuts
176. Supplier rate memory — the last purchase rate is remembered per supplier and product
177. Monthly ration indent list for kirana staples
178. Smart auto-reorder: sales-velocity analysis with days-of-cover and suggested quantities per product
179. Auto-reorder groups suggestions by vendor with editable quantities and a live plan value
180. One-click Create PO per vendor, or Create-all POs, from the reorder plan
181. WhatsApp the reorder list to the vendor and export the plan as CSV

## Khata & ledger
182. Customer receivables and vendor payables in one khata view
183. Record payment in/out with mode, note and cheque reference
184. Running balance-after on every ledger entry
185. Quick-amount chips (full balance, half, ₹500, ₹1,000, ₹5,000)
186. Over-credit-limit warning badge per customer
187. Customer advance tracking (negative balances)
188. Printable account statement per party
189. One-tap WhatsApp payment reminder from the khata
190. Full payment history with CSV export and a collected-today KPI

## Orders, kitchen & delivery
191. Order board with new → preparing → ready → dispatched → delivered flow
192. Kitchen Display System with tap-to-bump tiles that colour by age
193. Order ageing timer and late-order detection against the promised time
194. Channels: dine-in, takeaway, delivery, online/aggregator, pickup
195. Rider/staff assignment and delivery address capture
196. KOT printing per order with item notes
197. Call-customer button and cancel with undo
198. Convert an order into a bill in the POS cart
199. Average prep-time KPI from real ready timestamps
200. Order history with status and channel

## Tables & QR ordering
201. Restaurant floor plan with areas, seats and occupancy states
202. Tap a table to start its order; long-press to free it
203. Per-table printable QR code carrying that table's order link
204. Publish the shop menu snapshot to the shared database for QR ordering
205. Customer QR order page (no login): pick items, add name/phone, submit
206. QR orders land on the live order feed/KDS with channel "qr" and the table label
207. Honest locked message on the order page when the shop has not enabled QR ordering
208. Digital menu builder from your stock: category sections, 1–3 column layouts, search and category filters
209. Hide out-of-stock items or show favourites only on the menu
210. Print-ready A4 menu, downloadable standalone HTML menu file, WhatsApp menu text
211. QR generator for any link with PNG download and a printable table-tent card

## Live screens & multi-device (needs own database)
212. Finalized sales publish a live order to the shared database automatically
213. Per-line station routing (kitchen, counter, bakery…) from the product category
214. Live order statuses flow new → preparing → ready → packed across devices
215. Kitchen live screen, counter live screen, customer board, worker screen and queue board
216. Supabase connections update in true realtime over a websocket; other providers poll every 3 seconds
217. Customer display mirrors the billing cart from the shared database when connected
218. Without a database the live screens show a locked state and the app behaves exactly as before
219. Per-trade live configurations (station names and flows per business system)

## Own database, sync & error doctor
220. Connect your own database: Supabase, Firebase, generic REST, MongoDB Atlas Data API and Airtable adapters on one interface
221. Database presets for PocketBase, Appwrite, Turso, Upstash, NocoDB and Baserow
222. Setup wizard with copy-paste SQL (including realtime publication), Firebase rules and a Test Connection step
223. Ready bridge code for MySQL/Postgres/SQLite via a small Node or PHP bridge
224. Two-way, upload-only or download-only sync with newest-wins / cloud-wins / local-wins conflict rules
225. Delta sync with per-table cursors — only changed rows travel
226. Background auto-sync, instant sync when the internet returns, full re-upload and full re-download
227. Live sync view: per-table progress bars, pending/synced/failed counters, last-sync in plain language
228. Multi-device registry: device list with name, platform, last-seen and per-device counters
229. Auto error doctor classifies sync failures into 11 kinds with a plain-Hinglish explanation
230. Automatic recovery: network queue-and-retry, 429 backoff with halved batches, 413 payload splitting, missing-table auto-create with SQL shown
231. Local IndexedDB self-repair with a one-tap Repair button and a report of what was fixed
232. Full sync log with info/warn/error/fix levels; every fix is logged with table, code and attempt

## Integrations (unlock with your own keys)
233. Integrations stay hidden until you add keys and a Test Connection passes — nothing half-on
234. Razorpay payment links generated from a bill
235. Stripe payment links
236. Cashfree payment links
237. PayPal payment links
238. PayU, PhonePe and Paytm in honest bridge mode (deep-link/QR handoff, clearly labelled)
239. WhatsApp Cloud API: automatic bill and message sending from your own number
240. MSG91 SMS sending
241. Email sending for bills and reports
242. Telegram and ntfy alerts to the owner (new sale, day summary)
243. Google Drive automatic backup
244. Google Sheets export through an Apps Script bridge
245. Gemini AI features (bill-photo purchase drafts, AI assist) on your own key
246. OpenAI AI features on your own key
247. GSP e-invoice adapter for GST e-invoicing
248. Generic webhook out (Zapier/Make/your own server)
249. Discord and Slack notifications
250. PrintNode cloud printing
251. Google Calendar sync for appointments
252. Shiprocket shipping integration
253. Tally export of sales and ledgers
254. GSTR-3B summary export
255. Owner daily report assembled and delivered automatically
256. Automatic local backup on a schedule
257. Bluetooth printer and serial weighing-scale hardware bridges
258. Every integration setup is at most 3 steps — key lao, paste karo, test karo — with plain-Hinglish errors

## Reports & analytics
259. Sales report with period selectors (today/7d/30d/90d/month/year/all)
260. Product performance report and top-products leaderboard
261. GST slab report in GSTR-1 style
262. Profit & loss statement with gross and net margins
263. Customer report and staff report
264. Stock health report
265. Doctor-wise sales report for pharmacy
266. Channel profitability with delivery/online platform commission deducted
267. Food-cost % per dish with an over-threshold flag
268. Variance report: theoretical consumption (recipes × dishes sold) vs actual (production + wastage), per ingredient, with variance % and cost impact
269. Schedule H/H1 register: every scheduled-drug sale with doctor, patient, Rx number and batch — printable for the legal file
270. Distributor expiry-return list grouped by vendor
271. ABC/Pareto classification of every product by revenue contribution
272. Demand mix: revenue by weekday, product mix, hour-of-day demand
273. Basket affinity: frequently-bought-together pairs
274. Forecast: 7-day moving average, week-on-week growth, 30-day projection
275. Reorder plan from the analytics engine: velocity, days-of-cover, suggested quantity
276. Expense breakdown and reports CSV exports across screens
277. Analytics computed in a Web Worker so big catalogues never freeze the screen

## Dashboard, insights & simulator
278. Dashboard: revenue, profit, orders, expenses and growth vs the previous period
279. Revenue and profit charts, payment-mix donut, hourly sales heatmap
280. Aaj ka Munafa hero — today's profit front and centre
281. Live alert cards: out of stock, low stock, expiring, credit dues
282. Aaj ka focus panel: monthly target progress with pace marker, tasks due today
283. Business health score (0–100) with an animated ring
284. 18 rule-based insights ranked critical → warning → win → idea, each with a direct action link
285. Below-cost pricing, dead-stock capital, discount-leakage and credit-ratio alerts
286. Month-on-month growth detection and refund-rate anomaly detection
287. Lapsed-customer and repeat-rate coaching insights
288. Quick facts: peak hour, best weekday, average bill, catalogue size
289. What-if simulator on your real last-30-days numbers: price, volume and purchase-cost sliders
290. Margin calculator with reverse price-for-target-margin calculation
291. Breakeven calculator: monthly, daily and per-bill figures with a plain verdict
292. Discount-impact calculator: extra sales needed to fund a discount, with a loss warning

## Targets & goals
293. Monthly targets for the whole shop, per staff member or per category
294. Five target metrics: revenue, profit, bill count, items sold, unique customers
295. Live achievement computed from real sales, with a pace marker for where you should be today
296. Run-rate projection for month-end and a "roz kitna chahiye" required-daily figure
297. Auto-target suggestion: last month's revenue + 10%
298. Multiple targets can run at the same time for the same month

## Activity & audit
299. Activity/audit log records sales, purchases, transfers, production, write-offs, attendance and fixes across every module
300. Audit log is searchable and exportable, and feeds the Diagnostics error view

## GST & tax centre
301. GSTR-1 style monthly summary computed from real invoices
302. Rate-wise outward supplies with CGST/SGST split
303. B2B and B2C invoice registers with CSV export
304. HSN-wise summary (Table 12 style) with quantity, taxable value and tax
305. GSTR-1 JSON export ready to hand to your accountant
306. Printable GST summary sheet
307. Missing-HSN warning with count
308. Handles tax-inclusive and tax-exclusive pricing modes
309. Filing checklist showing your GSTIN, tax mode and state code

## Money: expenses & day close
310. Expense tracking with categories, recurring flag and pay mode
311. Expense breakdown bar chart
312. Full end-of-day Z-report: bills, items, gross, refunds, discounts, tax, net, profit, expenses
313. Denomination-wise cash counter (₹500 → ₹1) with live totals
314. Expected vs counted drawer with short/excess variance
315. Payment-mode mix with share bars, splits decomposed correctly
316. Hourly sales sparkline with peak-hour callout, staff performance and top sellers for the day
317. Printable Z-report with signature lines and CSV export

## Returns, write-offs & stock take
318. Returns desk: search any bill by invoice number, customer or amount
319. Line-level returns — choose exactly which items and quantities come back
320. Live refund total while selecting
321. Optional restock with a full stock-log audit trail
322. Refund via cash, UPI, credit note or exchange
323. Return reason codes (damaged, wrong item, expired, price dispute…)
324. Automatic partial-refund vs full-refund bill status
325. Credit notes reduce customer dues automatically; the credit-note document is saved for reprint
326. Return-rate and refund-value KPIs
327. Fashion exchange flow at the returns desk
328. Write-off register with 7 reasons: damage, expiry, theft, wastage, sample, own use, other
329. Write-off valued at cost automatically, with before → after stock preview
330. Batch captured automatically on write-off; reverse any write-off with stock restored
331. Monthly write-off register with loss split by reason and CSV export
332. Expiring/expired tab with expired stock value totalled, sorted by nearest date
333. Stock take: count sheet over the whole catalogue with search, category filter and counted-only view
334. Live difference and shrink value while counting, adjustment preview, bulk posting with one audit reference
335. Printable count sheet (CSV); the count sheet survives a refresh

## Quotes & estimates
336. Build quotations with live product search
337. Editable quantity and rate per line, running total, amount in words
338. Validity date, customer link, terms and notes
339. Printable A4 estimate/proforma document
340. One-tap WhatsApp share of the full quote
341. Convert a quote to a bill — it loads straight into the POS cart
342. Open / converted / expired pipeline with a win-rate KPI
343. Hardware delivery challan generated from a quote

## Branches, transfers, commissary & royalty
344. Unlimited branches/outlets with code, address, phone and GSTIN; mark a main branch
345. Stock transfer between branches with item-wise quantities
346. Dispatch deducts source stock; receiving adds destination stock, both stock-logged
347. Printable transfer challan with signature lines
348. Transfer pipeline: draft → sent → received → cancelled, with a value-in-transit KPI
349. Commissary view: central-kitchen (main branch) production and transfers out, with branch-wise consumption
350. Per-device branch picker — every sale is stamped with the branch that device belongs to
351. Franchise royalty report: per-branch sales × royalty % = royalty due, with CSV export

## Appointments, packages & salon depth
352. Day view with hourly slots; free slots are clickable to book
353. Booking states: booked, confirmed, arrived, done, no-show, cancelled
354. Staff assignment, duration and price per booking
355. Resource-aware booking: chairs/rooms/bays are resources, and a booking can hold one
356. Staff and resource conflict detection — warns on double-booking, blocks only if the owner enables the conflict block
357. Per-service advance/deposit captured at booking, with deposit state tracked
358. No-show marks a taken deposit as forfeited
359. Waitlist with customer, service, preferred staff and date
360. A cancelled slot offers itself to the waitlist with 1-tap WhatsApp
361. WhatsApp appointment confirmation in one tap
362. No-show rate and expected-revenue KPIs; upcoming list across all future days
363. One-tap billing pushes the appointment's service into the cart
364. Google Calendar push for appointments when connected
365. Style history on the client: past services with worker and date
366. Review funnel: after a completed appointment, a "Review mango" WhatsApp with your Google review link (owner-enabled)

## Pharmacy depth
367. Batch and expiry on every medicine line, printed on the bill
368. FEFO selling: the earliest-expiry sibling batch is suggested first
369. Same-salt substitute finder — swap a line for an equivalent-salt product
370. Prescription capture on the bill: doctor, patient, Rx number
371. Schedule H/H1 badge on cart lines
372. Schedule-H1 register report (see Reports)
373. Rx enforcement exists only as an owner opt-in: with it ON, H/H1 lines need doctor + patient before the bill finalizes; OFF means a gentle badge only
374. Refill reminders for chronic medicines
375. Doctor-wise sales reporting
376. Distributor expiry-return list and return memo printing
377. Vendor drug-licence tracking with expiry warnings at receiving time

## Restaurant depth: recipes & production
378. Recipe/BOM for any finished product with ingredient quantities and units
379. Labour/overhead cost per batch; automatic cost-per-unit and live margin %
380. "Can make now" calculation from current ingredient stock
381. Production run consumes ingredients, creates finished stock and updates cost — all stock-logged with a run reference
382. Food-cost % flagging against your threshold
383. Channel profit report with platform commissions
384. Variance report (see Reports) closes the loop between recipe theory and actual usage

## Service & repair jobs
385. Job cards for mobile, electronics, appliance, tailoring — any repair work
386. 7-stage pipeline: received → diagnosing → awaiting-parts → repairing → ready → delivered → returned
387. Item, brand, serial/IMEI, reported issue and accessories received
388. Estimate, advance, final amount and a live balance due
389. Technician assignment from the staff list
390. Parts used list with quantity and cost per part
391. Promised date with automatic overdue flagging; service-due reminders after the job
392. Auto WhatsApp "your item is ready" when a job hits ready; status WhatsApp at any stage
393. Printable job card with terms and signature lines; service warranty days recorded per job
394. IMEI/serial warranty register for electronics
395. One-tap bill-the-job pushes the balance into the POS cart
396. Pipeline-value KPI and searchable job history with CSV export

## Staff, attendance, payroll & HR
397. Staff accounts with roles (owner/manager/cashier) and PIN sign-in
398. Per-staff sales attribution and commission %
399. Shift open/close with cash reconciliation and variance
400. Punch in/out per staff member with live hours; auto half-day under 4 hours
401. Selfie attendance (owner opt-in): punch captures a camera photo stored on the attendance record
402. Geo-fence (owner opt-in): punch distance from the shop is noted; outside the radius is flagged — blocked only if the owner enables the block
403. Month sheet with per-day in/out, hours and status
404. Leave requests with date range and type; owner approve/reject writes leave into attendance and payroll LOP
405. Payroll rules per staff: monthly salary, hourly rate, commission %
406. Salary pro-rated by attendance; commission auto-calculated from the staff member's sales
407. Advance/loan with an EMI schedule: the monthly EMI auto-deducts in the payroll run until the loan clears
408. Payslip shows the EMI deduction line
409. Printable payslip per employee; payroll and attendance CSV exports
410. PF ECR file in the standard text format from payroll data
411. ESI challan summary CSV with employee/employer shares
412. Bank disbursement file: account number, IFSC, name, amount CSV for salary upload
413. Missing statutory IDs (UAN/ESI/bank) produce a warning list on export — never a block
414. Staff statutory profile fields: UAN, ESI number, bank account and IFSC
415. Full & Final settlement: salary due + commission due − advances outstanding, a printable statement, and the staff member is marked inactive
416. Roles & permissions enforcement exists only as an owner opt-in (default OFF): role page restrictions, cashier refund block and discount caps apply only when switched on

## Worker services & commissions
417. Per-line worker attribution on service sales
418. Commission engine: per-service % override beats the payroll rule, which beats the staff default
419. Worker ledger records every commission, advance and payout
420. Workers report per period: services done, commission earned, advances, payouts, due
421. Mark-paid settles a worker's commission due with a ledger entry
422. Per-worker detail view with service history (customer, service, amount, %)
423. Advances given to workers are recorded against their ledger

## Campaigns, reminders & subscriptions
424. WhatsApp campaign segments: VIP, lapsed, birthday-today, dues, points-to-redeem, new (30d), everyone
425. Win-back segments at 30/60/90 days of inactivity with ready WhatsApp offer text per bucket
426. Six pre-written Hinglish templates with personalisation variables (name, shop, phone, due, points, spend)
427. Live message preview rendered for a real customer, character counter, copy to clipboard
428. Bulk send opens WhatsApp for up to 20 customers, staggered; sent markers per customer
429. Segment statistics: size, average spend, lifetime revenue; segment CSV export including each personalised message
430. Bulk WhatsApp reminders for dues, birthdays (7-day look-ahead) and win-back
431. Subscriptions and repeat orders: daily/weekly/monthly plans per customer
432. Due-today queue with overdue highlighting; one-tap Bill-now loads the plan and rolls the next due date
433. WhatsApp confirmation per plan; pause/resume plans
434. Monthly recurring revenue (MRR) KPI normalised across cycles
435. Shop tasks and reminders: quick-add, priorities, due dates, repeating tasks that spawn the next occurrence
436. Task assignment to a staff member, with open/due-today/completed views and counters

## Feedback & reviews
437. Feedback capture with a 0–10 NPS picker and a separate 1–5 star rating
438. Live NPS score, average stars, promoter percentage and open-complaint counters
439. Eight feedback tags with a top-tags summary
440. Link feedback to a customer and to a recent bill; source tracking (counter, WhatsApp, QR, phone)
441. Needs-follow-up list of unresolved detractors; mark complaints resolved
442. One-tap WhatsApp reply with a tone-appropriate pre-written message
443. Google review QR generator and a printable counter card
444. Review funnel after a completed sale: "Review mango" WhatsApp button on the receipt (owner-enabled)
445. Feedback CSV export

## Data: import, backup & cleanup
446. Universal JSON importer with automatic schema detection
447. CSV importer with a quoted-field parser
448. Automatic field-alias mapping for names, prices, stock, barcodes, brand, HSN, batch, expiry, rack, GST and low-stock
449. Assumed-margin setting derives cost when only a price exists
450. Merge (upsert by barcode/name) or Replace import modes
451. Chunked writes with a live progress bar — handles 27,000+ rows
452. Detect-and-preview panel before import (kind, row count, sample row)
453. Paste-JSON editor with live analysis; import from file or from any public URL
454. Three bundled demo catalogues (lite, pharmacy, full 27,555-item)
455. Downloadable JSON templates for products, customers, vendors and backup; copy-to-clipboard samples for every format
456. Customers importer and vendors importer; Vyapar/Busy CSV import with preview
457. One-file JSON backup export and restore, with backup validation before restore
458. Gzip-compressed backups (.json.gz), typically 8–12× smaller; restore accepts both formats
459. Quick in-browser snapshot backup that survives a refresh
460. Backups cover all data tables; integration secrets are excluded from backups by default
461. CSV export on every list screen
462. Storage usage estimate in Settings and Diagnostics
463. Data doctor: 12 automatic catalogue quality checks (duplicates, below-cost, zero price, negative stock, missing cost/HSN/barcode/category…)
464. Data health score out of 100 with one-click auto-fixes, smart duplicate merge and undo on every fix
465. Full issue export to CSV for offline cleanup

## Platform: offline, PWA, themes & hardware
466. 100% offline-first: everything runs on-device in IndexedDB; no server required
467. Installable PWA with a full multi-resolution icon set and maskable icons
468. In-app install prompts for Android/Chrome/Edge and a visual iOS Add-to-Home-Screen guide
469. Service worker with offline-first caching and a one-tap "update available" activation
470. Persisted cart, settings and session across reloads
471. AMOLED true-black theme by default, light theme, 6 accent colours, 3 densities
472. Responsive shell: sidebar on desktop, drawer and bottom nav on mobile; safe-area padding for notched phones
473. Command palette (Ctrl/Cmd+K) across pages, products and customers
474. Global quick calculator and an online/offline indicator
475. Header alert badge for stock/expiry alerts using an indexed count query
476. App lock screen with PIN keypad, haptics and idle auto-lock
477. Error boundary: a crash screen with Reload and Download-backup instead of a white page
478. Undo toasts across destructive actions (products, bulk edits, quotes, recipes, subscriptions, orders, branches, jobs, appointments, cleanup fixes)
479. Hardware barcode-scanner detection from keystroke bursts — any USB/BT scanner, no drivers
480. Synthetic Web Audio sounds: scanner chirp, payment success chime, UI clicks — zero audio assets
481. Multi-pattern haptic vibration engine

## Help, tutorials, diagnostics & onboarding
482. Help centre with step-by-step tutorials in English, Hindi and Hinglish (language toggle lives inside Help and wizards; the app itself stays in your chosen language)
483. "Apna Database Jodo" tutorial with the full database setup walkthrough
484. Diagnostics screen: app version, commit, build time, storage vs quota, install state, service-worker status
485. Live row counts for every major table on the Diagnostics screen
486. Copy-report button producing a complete text diagnostic for support
487. Persistent-storage request so the browser cannot evict shop data
488. In-app Legal centre: privacy policy, terms of use and licence
489. In-app Feature Index: this list, searchable by words or feature number, exportable as CSV

## Freedom First — no rok-tok
490. Soft checks never block a sale by default: missing optional captures and over-limit credit complete with a warning — stock is the one physical limit (an out-of-stock tracked item cannot be added)
491. Every other enforcement in the app is an owner opt-in setting, OFF by default: Rx rule for Schedule-H, credit-limit block, resource-conflict block, geo-fence block, role restrictions
492. Licence expiries, missing statutory IDs and missing optional fields warn — they never stop a sale, a receive or an export
493. Data-integrity guards stay (they protect your own records): a record needs its identity (a product needs a name), and backup restore is validated before it can overwrite your data
494. Table session timer — every table shows how long the party has been seated, live on the floor plan
495. Table merge & split — join two tables into one (names and seats combine), split them back any time
496. Table-to-table order transfer — a running KOT moves to another table with its session time and waiter
497. Waiter assignment per table and per order — the waiter follows the KOT, the bill and the reports
498. KOT numbers — a running daily KOT number on every kitchen order, printed on the KOT slip
499. KOT board — every held bill is a live KOT: per-item kitchen status pending → cooking → ready → served, advanced from billing itself
500. KOT late warning — a KOT older than its dishes' prep time (+ grace) is flagged Late on the board
501. KOT item void with reason — void a single kitchen item with a recorded reason (customer cancelled, wrong item, out of stock…)
502. Course-wise KOT — lines carry a course (starters / main / dessert / drinks); the printed KOT slip is grouped in course order
503. Item-wise bill split — selected KOT items split into their own KOT/bill; same-table KOTs merge into one
504. Menu add-ons & modifiers with prices — extra cheese, extra butter, extra paneer… charged on the POS bill and on guest QR orders alike
505. Veg / Non-veg / Egg food marks — the standard Indian mark drawn as SVG on the menu, the live preview, the export and the guest QR menu
506. Spice level per dish — 1–3 spice stars on the menu, preview and guest menu
507. Dish prep time — shown on menus and used by the kitchen late-warning logic
508. Chef special mark — flagged dishes stand out on every menu surface
509. Sold-out toggle — mark a dish sold out for today: POS blocks it, menus badge it, guest QR cannot order it
510. Category menu hours — breakfast/lunch/dinner sections open and close by time; a closed category is badged and unorderable on the guest QR menu
511. Combo / meal-deal note per dish — shown on the menu, preview, export and guest menu
512. Order-type stamp — dine-in / takeaway / delivery printed on KOT and bill; delivery captures address and rider name
513. Complimentary bill with reason — a full free bill that demands a reason and records it on the bill for reports
514. Table reservations — booking with guest, time and party size reserves the table on the floor; seat the guest straight into billing
515. Restaurant waitlist — queue with party size and estimated wait; allot a freed table in one tap into billing
516. Recipe → stock on every sale — selling a dish auto-consumes its recipe ingredients from stock (void and refund put them back)
517. Table turnover report — bills, revenue and average bill per table
518. Dish mix & category mix report — top dishes and category share of revenue
519. Waiter performance report — bills and revenue per waiter
520. Average KOT time & void/cancel reasons report — kitchen speed and every void reason counted in one place
521. Order progress tracker — one status source (received → KOT → cooking → ready → served → billed) shown identically on kitchen, counter, floor and the guest's own phone
522. Guest QR ordering with variants, add-ons and photos — the full menu engineering reaches the guest's phone
523. Guest order tracking — after ordering, the guest watches only their own order move through the kitchen, live on the same page
524. Guest payment choices — the guest sees only what the owner actually connected (UPI with a real pay link, connected gateways) plus Pay-at-counter, always
525. Guest rating & feedback — after the bill, the guest rates the meal on the same page; the owner reads it in Feedback
526. Per-station full-screen kiosk screens — Tandoor, Juice Counter, Packing… every station gets its own locked full-screen display with big type, showing only its items
527. Served status on live screens — kitchen flow completes packed → served, so the floor and the guest see the true final state
528. Menu Publish Centre — one big "Menu Live karo" action publishes the fresh menu to the shop's own database, with live status: when it went live, how many items are live, and the menu version number
529. Menu change detection — after publishing, any item/price/sold-out change is flagged "Menu badla hai — naya version live karna baki hai" with one-tap re-publish
530. Auto-publish toggle — menu changes (like marking a dish sold out) can go live on their own when the owner turns it on; off by default
531. Shop code (slug) — every shop gets its own short memorable code in its guest link (one app URL for everyone; the shop's identity rides inside the link and its own database), auto-made from the shop name and changeable with an availability check in the shop's own database
532. QR Studio — the shop QR and every table's QR in one place with branded table tents, one-by-one or all-at-once print/download, link copy and WhatsApp share
533. View-only menu link — a small menu fits inside a single link, so even a shop without a database can share a see-only menu; a big menu honestly says a database is required at that size
534. Always-fresh guest menu — an old printed QR keeps showing the latest menu: the guest page re-checks the published version and swaps in the new menu by itself
535. Guest header with shop identity — name, tagline, opening hours, address and a call button on the guest menu, exactly as the shop filled them
536. QR analytics — how many menus were opened and how many orders came through QR today, counted in the shop's own database and shown in the Publish Centre
537. Screen Pairing — a second device joins once by scanning a join-QR (or opening the share link) from the main POS: pick its role (Kitchen / any Station / Counter / Customer Display / TV) and it is paired forever — no URL or key ever typed on that device
538. Paired-screen management — the main device sees every paired screen (name, role, last seen), can change a screen's role or remove it; a removed screen unpairs itself, and a paired device opens straight into its screen every time
539. Standalone guest menu page — the QR opens a separate light page (menu.html) whose bundle contains only the guest menu and ordering; the POS is not in that page at all, so no edited URL can ever reach the shop's app from a menu QR. Old #/order QRs keep working
540. PIN lock at app start — when an app lock PIN is set, the POS opens locked and asks for the PIN (and again after the app has been hidden a while); kiosk screens and the guest menu are never PIN-gated, and the Publish Centre suggests setting the PIN while the menu is live
541. Guest menu dish search — on the published QR menu, guests can search by dish or category name; matching sections stay, the rest fold away, with a one-tap clear when nothing matches
542. Guest menu Veg / Non-veg / Egg filter — one-tap filter chips with the standard Indian food marks narrow the whole menu to just veg, just non-veg or just egg dishes
543. Guest menu category chips with scroll-spy — a sticky category bar on the QR menu: tap a chip to jump straight to that section, and scrolling highlights the section you are currently reading
544. Guest sticky cart bar and cart sheet — a cart strip stays at the bottom of the guest menu at all times (item count and total, or an honest empty state); one tap opens a bottom sheet with the items, quantity steppers, variant/addon summary, name, phone and payment, so ordering never needs scrolling to the end of the menu
545. Guest dish detail sheet — tapping a dish photo or name opens a sheet with the big photo, the veg/non-veg/egg mark, price, spice, prep time, variants and addons, and add-to-cart from the same sheet
546. Chef's Special rail — the guest menu opens with a horizontal rail of the shop's chef-special dishes with photos and one-tap add
547. Guest "available only" toggle — guests can hide sold-out dishes from the QR menu with one chip; food-type filter chips always show all four choices (All / Veg / Non-veg / Egg) with live counts from the actual dish data
548. Publish Centre untyped-dish warning — dishes whose veg/non-veg/egg type is not set are counted and called out in the Publish Centre, because they honestly get no food mark and no filter on the guest menu until the owner fills the type in the menu editor
549. Verified guest ordering — "Order received" is shown only after the order is read back from the shop's own database; if the write cannot be confirmed the guest gets an honest error and a retry with the same order (no duplicates, never a fake success)
550. Guest-order health line — the Orders page and Publish Centre show how many guest (QR) orders actually sit in the shop's database, when the last one arrived and when it was last checked, so a broken guest-order path is visible instead of silent
551. Guest UPI payment QR — after ordering, a guest paying by UPI sees a scannable QR carrying the shop's UPI ID, payee name and the exact order amount, plus a UPI-app pay button; an honest note says payment is confirmed by the shop at the counter (no gateway, no fake auto-verification). A Publish Centre toggle controls whether UPI shows on the guest page at all
552. Live board "New order" column — the order board now has its own column for just-received orders, and the live feed reconciles itself in the background (and when the app returns to the foreground), so an order missed by a realtime event still reaches the board and kitchen screens on its own
553. Full live-order card — the POS order board and the Orders page show the complete order on one card (every item with quantity, veg/non-veg/egg mark, variant and addons, the line amount, customer name and phone, table, order type, order total, a live age timer with a late warning, the payment badge and the 6-step progress strip) instead of just an order number
554. Counter payment confirmation — one tap on the order card marks a guest order's payment confirmed, recorded on the order itself with who confirmed it and when; until then the card honestly shows "payment due" or "UPI — confirmation pending", and the guest's chosen payment method travels with the order
555. Send-to-chef KOT gate — a guest (QR) order first waits at the counter and appears on kitchen and station screens only after the counter taps "Chef ko bhejo" (the KOT moment); sending is never blocked by payment, so a shop can start cooking first if it wants
556. Chef order checkpoint button — kitchen and station screens carry one big per-order checkpoint button that moves all of that station's lines to the next checkpoint in one tap (Start cooking, then Ready), alongside the existing per-item buttons, with the order's age and a late warning on the card
557. Reject with a reason the guest sees — the counter can reject an order with a reason (presets or free text); the guest's own tracking page shows the rejection and the reason instead of a stuck progress strip, and the day's rejected guest orders are listed on the Orders page
558. Serve checkpoint and linked billing — the counter marks an order served (the guest sees the Served step), then "Bill banao" loads that exact order into the POS cart; when the bill is completed the sale links back to the live order, so the guest sees "Billed", the payment closes as confirmed, and a served order leaves the board
559. Guest menu on its own separate platform site — the guest menu now lives on a completely separate site (different origin, its own repo and deployment) that contains no POS code at all; every shop's QR points at the one common platform site with the shop's slug in the link, so the owner never creates a site, repo, hosting account or domain — one click on "Menu live karo" is the whole job
560. Full bill on the guest's phone — items with quantities and amounts, subtotal, GST broken down rate-wise (CGST + SGST split) computed by the same totals engine the POS bill uses, the shop's GSTIN when set, and the grand total
561. Bill split between friends — the guest picks how many people are sharing and sees each person's exact share; the shares always add back up to the bill total to the paisa
562. Automatic bill on payment confirmation — the moment the counter confirms payment (or the linked bill is made), the guest page drops the payment QR on its own and shows the paid bill with a PAID stamp, the payment method and the full order detail; the guest taps nothing
563. Waiter-call buttons on the guest page — "Paani lao", "Bill lao" and "Waiter bulao" send a call through the locked guest-only channel (guests can only send, never read); calls appear live on the POS Orders page with table and order number and are closed with one tap; a 60-second cooldown per kind stops call floods
564. Animated order-stage scenes — the guest's order progress pairs the six-step strip with a living motion-graphics scene per stage (steaming pot while cooking, ringing cloche when ready, thali on serve, stamp on billed), all CSS transform/opacity so cheap phones stay smooth
565. Animated dish props — every dish without a photo carries its recognisable prop with live detail: steam rising off hot dishes and sparkles/snow off cold ones, guessed honestly from the dish name (unknown dishes get no fake effect)
566. Guest motion controls — animations respect prefers-reduced-motion, switch off automatically on low-core/low-memory phones, and the guest can turn them off (or back on) with a toggle that the page remembers
567. Table token expiry after billing — a guest's order link keeps working while the order runs and for two hours after the bill is made (enough to see the bill and leave feedback), then it closes; the record itself always stays with the shop
568. Three waiting-time mini games — Momo Catch (tap the falling dishes, 30 seconds, best score remembered), Dish Pairs memory match and Thali Spin (a spinning suggestion wheel); all offline, all completely separate from ordering and payment

**Total: 568 documented features.**
