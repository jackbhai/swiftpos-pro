import { L, type LText } from './guideLang';

/**
 * TUTORIAL CENTRE ka data — har module/feature ka apna topic:
 * kya hota hai (what), kaise karte hain (steps, numbered), ek kaam ki tip.
 * Teeno bhashaon me (हिंदी / Hinglish / English) — Help ke toggle se badalta hai.
 * NIYAM: jo feature asal me app me hai, sirf wahi yahan likha hai.
 */
export interface TutorialTopic {
  id: string;
  icon: string;
  title: LText;
  what: LText;
  steps: LText[];
  tip: LText;
}

export const TUTORIAL_TOPICS: TutorialTopic[] = [
  {
    id: 'welcome-setup', icon: 'rocket',
    title: L('Shuruaat — dukaan setup', 'Shuruaat — dukaan setup', 'Getting started — shop setup'),
    what: L('Pehli baar app khulne par 5 steps ka wizard dukaan ka naam, system aur payment setup kar deta hai. Dukaan hamesha bilkul 0 se shuru hoti hai — koi nakli data nahi ghusta.',
      'Pehli baar app khulne par 5 steps ka wizard dukaan ka naam, system aur payment setup kar deta hai. Dukaan hamesha bilkul 0 se shuru hoti hai — koi nakli data nahi ghusta.',
      'On first launch, a 5-step wizard sets up your shop name, business system and payments. Your shop always starts completely empty — no fake data is ever added.'),
    steps: [
      L('Wizard me dukaan ka naam, phone aur address likho — yehi bill par chhapega.', 'Wizard me dukaan ka naam, phone aur address likho — yehi bill par chhapega.', 'In the wizard, enter your shop name, phone and address — this is what prints on bills.'),
      L('Apni dukaan ki kism (system) chuno — kirana, pharmacy, salon, restaurant aadi. Screen aur shabd usi hisaab se badal jate hain.', 'Apni dukaan ki kism (system) chuno — kirana, pharmacy, salon, restaurant aadi. Screen aur shabd usi hisaab se badal jate hain.', 'Pick your business system — kirana, pharmacy, salon, restaurant and more. Screens and wording adapt to your trade.'),
      L('Data step par chaaho to apni purani JSON/CSV file import kar lo — na ho to aage badho, dukaan khaali shuru hogi.', 'Data step par chaaho to apni purani JSON/CSV file import kar lo — na ho to aage badho, dukaan khaali shuru hogi.', 'On the Data step you may import your old JSON/CSV file — or just continue; the shop starts empty.'),
      L('Payment step par apna UPI ID dalo taaki har bill par QR apne aap aaye.', 'Payment step par apna UPI ID dalo taaki har bill par QR apne aap aaye.', 'On the Payment step, add your UPI ID so a QR appears on every bill automatically.'),
      L('Security step par chaaho to app-lock PIN rakho, phir Finish dabao.', 'Security step par chaaho to app-lock PIN rakho, phir Finish dabao.', 'Optionally set an app-lock PIN on the Security step, then press Finish.'),
    ],
    tip: L('Setup baad me kabhi bhi Settings se badla ja sakta hai — wizard dobara chalane ki zaroorat nahi.', 'Setup baad me kabhi bhi Settings se badla ja sakta hai — wizard dobara chalane ki zaroorat nahi.', 'Everything can be changed later in Settings — you never need to run the wizard again.'),
  },
  {
    id: 'pos-billing', icon: 'receipt',
    title: L('Billing (POS) — bill banana', 'Billing (POS) — bill banana', 'Billing (POS) — making a bill'),
    what: L('Billing screen par item jodkar, paisa lekar bill taiyaar hota hai. Barcode scan, search ya tap — teeno chalte hain. Internet band ho tab bhi billing chalti hai.',
      'Billing screen par item jodkar, paisa lekar bill taiyaar hota hai. Barcode scan, search ya tap — teeno chalte hain. Internet band ho tab bhi billing chalti hai.',
      'The billing screen builds a bill by adding items and taking payment. Barcode scan, search or tap all work — and billing keeps working with no internet.'),
    steps: [
      L('Item jodo: barcode scan karo, naam search karo, ya grid me item par tap karo. Judte hi "jud gaya" ka message aayega.', 'Item jodo: barcode scan karo, naam search karo, ya grid me item par tap karo. Judte hi "jud gaya" ka message aayega.', 'Add an item: scan its barcode, search by name, or tap it in the grid. A confirmation message appears as it is added.'),
      L('Matra (qty) +/− se badlo; zaroorat ho to line par discount ya rate badlo.', 'Matra (qty) +/− se badlo; zaroorat ho to line par discount ya rate badlo.', 'Change quantity with +/−; adjust a line discount or rate if needed.'),
      L('Customer jodna ho to customer wala button dabakar naam chuno — khata aur points usi ke naam jayenge.', 'Customer jodna ho to customer wala button dabakar naam chuno — khata aur points usi ke naam jayenge.', 'To attach a customer, tap the customer button and pick a name — khata and points go to that customer.'),
      L('Bill rokna ho to Hold dabao — bill sambhal jayega, baad me Held bills se wapas khul jayega.', 'Bill rokna ho to Hold dabao — bill sambhal jayega, baad me Held bills se wapas khul jayega.', 'Press Hold to park a bill — reopen it later from Held bills.'),
      L('Paisa lo: Cash, UPI, Card ya Credit (udhaar) chuno. UPI par QR dikhega. Cash me diye gaye note dalne par khulla (change) khud hisaab ho jata hai.', 'Paisa lo: Cash, UPI, Card ya Credit (udhaar) chuno. UPI par QR dikhega. Cash me diye gaye note dalne par khulla (change) khud hisaab ho jata hai.', 'Take payment: Cash, UPI, Card or Credit. UPI shows a QR. For cash, enter the note given and change is calculated for you.'),
      L('Charge/Complete dabate hi sale pakki, stock kam, aur receipt print/share ke liye taiyaar.', 'Charge/Complete dabate hi sale pakki, stock kam, aur receipt print/share ke liye taiyaar.', 'Pressing Charge/Complete confirms the sale, reduces stock, and readies the receipt to print or share.'),
    ],
    tip: L('Keyboard par "/" dabane se search turant khulta hai aur Ctrl+Enter se bill charge ho jata hai.', 'Keyboard par "/" dabane se search turant khulta hai aur Ctrl+Enter se bill charge ho jata hai.', 'On a keyboard, "/" jumps to search and Ctrl+Enter charges the bill.'),
  },
  {
    id: 'out-of-stock', icon: 'ban',
    title: L('Out of Stock ka niyam', 'Out of Stock ka niyam', 'The Out of Stock rule'),
    what: L('Jis item ka stock khatm, wo bill me jud hi nahi sakta — "Out of Stock" saaf dikhta hai. Ye jaan-bujh kar pakka niyam hai taaki kabhi ghate me ya bina maal ke bikri na ho.',
      'Jis item ka stock khatm, wo bill me jud hi nahi sakta — "Out of Stock" saaf dikhta hai. Ye jaan-bujh kar pakka niyam hai taaki kabhi ghate me ya bina maal ke bikri na ho.',
      'An item whose stock is finished simply cannot be added to a bill — it clearly shows "Out of Stock". This is a deliberate hard rule so you never sell stock you do not have.'),
    steps: [
      L('Stock khatm wale item par badge "Out of Stock" dikhega aur tap karne par wo cart me nahi judega.', 'Stock khatm wale item par badge "Out of Stock" dikhega aur tap karne par wo cart me nahi judega.', 'A finished item shows an "Out of Stock" badge and tapping it will not add it to the cart.'),
      L('Cart me pehle se pada item bhi stock se zyada nahi badh sakta — matra stock par ruk jati hai.', 'Cart me pehle se pada item bhi stock se zyada nahi badh sakta — matra stock par ruk jati hai.', 'An item already in the cart cannot be raised beyond its stock — quantity stops at the stock level.'),
      L('Maal aa jaye to Inventory me stock badhao — item turant phir bikne lagega.', 'Maal aa jaye to Inventory me stock badhao — item turant phir bikne lagega.', 'When stock arrives, raise it in Inventory — the item becomes sellable again instantly.'),
      L('Service wale items (haircut, repair jaise) par ye niyam nahi lagta — unka koi stock hota hi nahi.', 'Service wale items (haircut, repair jaise) par ye niyam nahi lagta — unka koi stock hota hi nahi.', 'Services (like a haircut or repair) are exempt — they never have stock.'),
    ],
    tip: L('Item par stock ginati band karni ho to Inventory me item kholkar "stock track" band kar do — phir wo hamesha bikega.', 'Item par stock ginati band karni ho to Inventory me item kholkar "stock track" band kar do — phir wo hamesha bikega.', 'To stop counting stock for an item, open it in Inventory and turn off stock tracking — it will always sell.'),
  },
  {
    id: 'inventory', icon: 'package',
    title: L('Inventory — items aur stock', 'Inventory — items aur stock', 'Inventory — items and stock'),
    what: L('Dukaan ka saara saaman yahan rehta hai: naam, rate, stock, GST. Naya item banana, purana badalna, stock ginana — sab yahin se.',
      'Dukaan ka saara saaman yahan rehta hai: naam, rate, stock, GST. Naya item banana, purana badalna, stock ginana — sab yahin se.',
      'All your goods live here: name, rate, stock, GST. Create items, edit them and manage stock from this one place.'),
    steps: [
      L('Naya item: "+ Item" dabao, naam, khareed rate (cost), bikri rate (price), stock aur GST bharo, Save karo.', 'Naya item: "+ Item" dabao, naam, khareed rate (cost), bikri rate (price), stock aur GST bharo, Save karo.', 'New item: tap "+ Item", fill name, cost, selling price, stock and GST, then Save.'),
      L('Service item (baal katna, marammat) ke liye item type "Service" chuno — uska stock kabhi kam nahi hota.', 'Service item (baal katna, marammat) ke liye item type "Service" chuno — uska stock kabhi kam nahi hota.', 'For a service (haircut, repair), choose item type "Service" — its stock never decreases.'),
      L('Stock badlana: item kholo, stock wale hisse me naya stock ya "+/− adjust" se ginati theek karo.', 'Stock badlana: item kholo, stock wale hisse me naya stock ya "+/− adjust" se ginati theek karo.', 'To change stock: open the item and set the new stock, or use the +/− adjust to correct the count.'),
      L('Duplicate ka niyam: bilkul same naam + same rate wala item 2 baar tak ban sakta hai; teesri baar screen pehle poochegi.', 'Duplicate ka niyam: bilkul same naam + same rate wala item 2 baar tak ban sakta hai; teesri baar screen pehle poochegi.', 'Duplicate rule: an item with the exact same name and rate can be created twice; the third time the app asks for confirmation first.'),
      L('Item mitana: item kholkar Delete dabao — pehle confirmation aayega.', 'Item mitana: item kholkar Delete dabao — pehle confirmation aayega.', 'To delete: open the item and tap Delete — a confirmation appears first.'),
    ],
    tip: L('Kam stock wale items Dashboard par apne aap dikhte hain — roz subah ek nazar dal lena kaafi hai.', 'Kam stock wale items Dashboard par apne aap dikhte hain — roz subah ek nazar dal lena kaafi hai.', 'Low-stock items surface on the Dashboard automatically — one look every morning is enough.'),
  },
  {
    id: 'customers', icon: 'users',
    title: L('Customers — grahak', 'Customers — grahak', 'Customers'),
    what: L('Grahakon ki list, unka khata bakaya, kul khareed aur loyalty points — sab ek jagah. Bill par customer jodne se uska hisaab khud banta rehta hai.',
      'Grahakon ki list, unka khata bakaya, kul khareed aur loyalty points — sab ek jagah. Bill par customer jodne se uska hisaab khud banta rehta hai.',
      'Your customer list with khata balance, total purchases and loyalty points in one place. Attaching a customer to a bill keeps their record updated automatically.'),
    steps: [
      L('Naya customer: "+ Customer" dabao, naam aur phone bharo, Save karo.', 'Naya customer: "+ Customer" dabao, naam aur phone bharo, Save karo.', 'New customer: tap "+ Customer", enter name and phone, then Save.'),
      L('Same naam + same phone wala customer bhi duplicate niyam se bachta hai — 2 ke baad screen poochegi.', 'Same naam + same phone wala customer bhi duplicate niyam se bachta hai — 2 ke baad screen poochegi.', 'The duplicate rule protects customers too — same name and phone asks for confirmation after two.'),
      L('Customer kholne par uski saari purani bikri, bakaya aur points dikhte hain.', 'Customer kholne par uski saari purani bikri, bakaya aur points dikhte hain.', 'Opening a customer shows all their past sales, balance and points.'),
      L('Bakaya yaad dilana ho to customer ke page se WhatsApp reminder bheja ja sakta hai.', 'Bakaya yaad dilana ho to customer ke page se WhatsApp reminder bheja ja sakta hai.', 'Use the customer page to send a WhatsApp reminder for a pending balance.'),
    ],
    tip: L('Bill banate samay customer jodna aadat bana lo — khata aur points dono bina mehnat ke bante rahenge.', 'Bill banate samay customer jodna aadat bana lo — khata aur points dono bina mehnat ke bante rahenge.', 'Make attaching the customer a habit while billing — khata and points then maintain themselves.'),
  },
  {
    id: 'khata-ledger', icon: 'book',
    title: L('Khata / Ledger — udhaar hisaab', 'Khata / Ledger — udhaar hisaab', 'Khata / Ledger — credit book'),
    what: L('Udhaar ka poora hisaab: kisne kitna liya, kitna wapas aaya, kitna bacha. Credit wali sale khud entry bana deti hai; paisa aane par payment entry dalti hai.',
      'Udhaar ka poora hisaab: kisne kitna liya, kitna wapas aaya, kitna bacha. Credit wali sale khud entry bana deti hai; paisa aane par payment entry dalti hai.',
      'The complete credit book: who took how much, what came back, what remains. A credit sale creates its entry automatically; a payment entry records money received.'),
    steps: [
      L('Ledger kholo — har party (customer/vendor) ka bakaya ek nazar me dikhta hai.', 'Ledger kholo — har party (customer/vendor) ka bakaya ek nazar me dikhta hai.', 'Open Ledger — every party\'s (customer/vendor) balance is visible at a glance.'),
      L('Haath se entry: party chuno, "udhaar diya" ya "paisa aaya" chuno, rakam likho, Save karo.', 'Haath se entry: party chuno, "udhaar diya" ya "paisa aaya" chuno, rakam likho, Save karo.', 'Manual entry: pick the party, choose "gave credit" or "received payment", enter the amount and Save.'),
      L('Galat entry mitani ho to entry par Delete dabao — balance khud ulta theek ho jayega, aur galti ho to Undo bhi milta hai.', 'Galat entry mitani ho to entry par Delete dabao — balance khud ulta theek ho jayega, aur galti ho to Undo bhi milta hai.', 'To remove a wrong entry, tap Delete on it — the balance reverses itself, and Undo is offered if you tapped by mistake.'),
      L('Party ki poori statement dekhne ya bhejne ke liye party ka naam kholo.', 'Party ki poori statement dekhne ya bhejne ke liye party ka naam kholo.', 'Open a party\'s name to see or share their full statement.'),
    ],
    tip: L('Roz shaam Day Close se pehle Ledger ke bade bakaye ek baar dekh lo — vasuli aasan rehti hai.', 'Roz shaam Day Close se pehle Ledger ke bade bakaye ek baar dekh lo — vasuli aasan rehti hai.', 'Glance at the biggest balances in Ledger before Day Close each evening — recovery stays easy.'),
  },
  {
    id: 'sales-refund-void', icon: 'undo',
    title: L('Sales — refund aur void', 'Sales — refund aur void', 'Sales — refunds and void'),
    what: L('Saari bikri ka record yahan milta hai. Galat bill ko Void karne se stock aur khata dono ka asar ulta ho jata hai; wapas aaye saaman ke liye Refund/Return hai.',
      'Saari bikri ka record yahan milta hai. Galat bill ko Void karne se stock aur khata dono ka asar ulta ho jata hai; wapas aaye saaman ke liye Refund/Return hai.',
      'Every sale is recorded here. Voiding a wrong bill reverses both stock and khata effects; Refund/Return handles goods that come back.'),
    steps: [
      L('Sales kholo, bill khojo (invoice number ya customer ke naam se) aur bill kholo.', 'Sales kholo, bill khojo (invoice number ya customer ke naam se) aur bill kholo.', 'Open Sales, find the bill (by invoice number or customer name) and open it.'),
      L('Refund: bill par Refund/Return dabao, wapas aaye items chuno — stock wapas badh jayega aur paisa hisaab me ulta ho jayega.', 'Refund: bill par Refund/Return dabao, wapas aaye items chuno — stock wapas badh jayega aur paisa hisaab me ulta ho jayega.', 'Refund: tap Refund/Return on the bill and pick the returned items — stock goes back up and the money reverses in the accounts.'),
      L('Void: poora bill hi galat ho to Void dabao aur wajah ke saath pakka karo. Bill delete nahi hota — VOID ka nishan lagta hai, stock wapas aata hai, khata ulta hota hai, aur bill Reports me nahi ginta.', 'Void: poora bill hi galat ho to Void dabao aur wajah ke saath pakka karo. Bill delete nahi hota — VOID ka nishan lagta hai, stock wapas aata hai, khata ulta hota hai, aur bill Reports me nahi ginta.', 'Void: if the whole bill is wrong, tap Void and confirm with a reason. The bill is not deleted — it is marked VOID, stock returns, khata reverses, and it stops counting in Reports.'),
      L('Dhyaan: jo bill pehle refund ho chuka hai wo void nahi hota — uska hisaab pehle hi ulta ho chuka hai.', 'Dhyaan: jo bill pehle refund ho chuka hai wo void nahi hota — uska hisaab pehle hi ulta ho chuka hai.', 'Note: a bill that was already refunded cannot be voided — its accounts were already reversed.'),
    ],
    tip: L('Receipt dobara print karne par void bill par bada laal "VOID" nishan khud chhap jata hai — koi bhram nahi rehta.', 'Receipt dobara print karne par void bill par bada laal "VOID" nishan khud chhap jata hai — koi bhram nahi rehta.', 'Reprinting a void bill stamps a big red "VOID" on the receipt automatically — no confusion later.'),
  },
  {
    id: 'reports-munafa', icon: 'chart',
    title: L('Reports aur Aaj ka Munafa', 'Reports aur Aaj ka Munafa', 'Reports and today\'s profit'),
    what: L('"Aaj ka Munafa" kharcha nikaal ke asli kamai dikhata hai. Reports me din/hafte/mahine ki bikri, munafa, sabse zyada bikne wale items aur revenue-vs-profit graph milta hai.',
      '"Aaj ka Munafa" kharcha nikaal ke asli kamai dikhata hai. Reports me din/hafte/mahine ki bikri, munafa, sabse zyada bikne wale items aur revenue-vs-profit graph milta hai.',
      '"Aaj ka Munafa" shows real earnings after costs. Reports give daily/weekly/monthly sales, profit, best-selling items and a revenue-vs-profit graph.'),
    steps: [
      L('Reports kholo aur samay chuno — aaj, kal, hafta ya mahina.', 'Reports kholo aur samay chuno — aaj, kal, hafta ya mahina.', 'Open Reports and pick a period — today, yesterday, week or month.'),
      L('Upar bikri (revenue) aur munafa (profit) alag-alag dikhte hain — munafa item ke cost se hisaab hota hai.', 'Upar bikri (revenue) aur munafa (profit) alag-alag dikhte hain — munafa item ke cost se hisaab hota hai.', 'Revenue and profit show separately at the top — profit is calculated from each item\'s cost.'),
      L('Graph me har din ka trend dekho — kaunsa din kamzor raha, kaunsa tez.', 'Graph me har din ka trend dekho — kaunsa din kamzor raha, kaunsa tez.', 'Use the graph to see the daily trend — which days were slow and which were strong.'),
      L('Void hue bill Reports me kabhi nahi ginte — ginati hamesha saaf rehti hai.', 'Void hue bill Reports me kabhi nahi ginte — ginati hamesha saaf rehti hai.', 'Voided bills never count in Reports — the numbers always stay clean.'),
    ],
    tip: L('Munafa sahi chahiye to item banate samay cost (khareed rate) lazmi bharo — bina cost ke munafa andaza ban jata hai.', 'Munafa sahi chahiye to item banate samay cost (khareed rate) lazmi bharo — bina cost ke munafa andaza ban jata hai.', 'For accurate profit, always fill the cost when creating an item — without cost, profit becomes a guess.'),
  },
  {
    id: 'dashboard', icon: 'home',
    title: L('Dashboard — dukaan ek nazar me', 'Dashboard — dukaan ek nazar me', 'Dashboard — your shop at a glance'),
    what: L('App khulte hi pehli screen: aaj ki bikri, Aaj ka Munafa, kam stock ki chetaavni, bakaya aur haal ki bikri — dukaan ki nabz ek nazar me.',
      'App khulte hi pehli screen: aaj ki bikri, Aaj ka Munafa, kam stock ki chetaavni, bakaya aur haal ki bikri — dukaan ki nabz ek nazar me.',
      'The first screen on opening the app: today\'s sales, today\'s profit, low-stock alerts, dues and recent sales — the pulse of your shop at a glance.'),
    steps: [
      L('Upar ke cards me aaj ki bikri aur munafa dekho.', 'Upar ke cards me aaj ki bikri aur munafa dekho.', 'See today\'s sales and profit in the top cards.'),
      L('Kam stock ya expiry wali chetaavni aaye to uspar tap karke seedha us list par pahuncho.', 'Kam stock ya expiry wali chetaavni aaye to uspar tap karke seedha us list par pahuncho.', 'Tap a low-stock or expiry alert to jump straight to that list.'),
      L('Neeche haal ki bikri aur tez kaam ke shortcuts milte hain.', 'Neeche haal ki bikri aur tez kaam ke shortcuts milte hain.', 'Below are recent sales and quick-action shortcuts.'),
    ],
    tip: L('Dashboard ke number sirf asal bikri se bante hain — koi sample data inhe bigaad nahi sakta, kyunki dukaan 0 se shuru hoti hai.', 'Dashboard ke number sirf asal bikri se bante hain — koi sample data inhe bigaad nahi sakta, kyunki dukaan 0 se shuru hoti hai.', 'Dashboard numbers come only from real sales — sample data can never pollute them, because your shop starts from zero.'),
  },
  {
    id: 'day-close', icon: 'moon',
    title: L('Day Close — din ka hisaab band', 'Day Close — din ka hisaab band', 'Day Close — closing the day'),
    what: L('Din ke ant me galla milane ka kaam: kul bikri, cash/UPI/card ki alag ginati, kharcha aur bakaya — ek saaf summary ke saath din band hota hai.',
      'Din ke ant me galla milane ka kaam: kul bikri, cash/UPI/card ki alag ginati, kharcha aur bakaya — ek saaf summary ke saath din band hota hai.',
      'The end-of-day till check: total sales, separate cash/UPI/card counts, expenses and dues — the day closes with one clean summary.'),
    steps: [
      L('Day Close kholo — aaj ki saari bikri payment ki kism ke hisaab se alag-alag dikhegi.', 'Day Close kholo — aaj ki saari bikri payment ki kism ke hisaab se alag-alag dikhegi.', 'Open Day Close — today\'s sales appear split by payment type.'),
      L('Galle ka asal cash gin kar dalo — farak (difference) khud dikh jayega.', 'Galle ka asal cash gin kar dalo — farak (difference) khud dikh jayega.', 'Count the actual cash in the till and enter it — any difference shows itself.'),
      L('Summary theek ho to din band (close) kar do — record sambhal jata hai.', 'Summary theek ho to din band (close) kar do — record sambhal jata hai.', 'If the summary looks right, close the day — the record is saved.'),
    ],
    tip: L('Roz day close karne ki aadat hisaab ki galtiyon ko usi din pakad leti hai — mahine ke ant me pareshaani nahi hoti.', 'Roz day close karne ki aadat hisaab ki galtiyon ko usi din pakad leti hai — mahine ke ant me pareshaani nahi hoti.', 'Closing daily catches accounting mistakes the same day — no month-end surprises.'),
  },
  {
    id: 'gst-reports', icon: 'calculator',
    title: L('GST reports', 'GST reports', 'GST reports'),
    what: L('GST ka hisaab apne aap banta hai: bikri par kitna tax bana, khareed par kitna credit (ITC) mila, aur GSTR ke liye taiyaar summary/exports.',
      'GST ka hisaab apne aap banta hai: bikri par kitna tax bana, khareed par kitna credit (ITC) mila, aur GSTR ke liye taiyaar summary/exports.',
      'GST is calculated automatically: tax collected on sales, input credit (ITC) on purchases, and ready summaries/exports for GSTR filing.'),
    steps: [
      L('Tax Centre (GST) kholo — samay chunne par kul tax aur ITC ki summary dikhti hai.', 'Tax Centre (GST) kholo — samay chunne par kul tax aur ITC ki summary dikhti hai.', 'Open the Tax Centre and pick a period — total tax and ITC summary appears.'),
      L('Rate ke hisaab se alag-alag (5%, 12%, 18%…) bikri ki ginati bhi yahin milti hai.', 'Rate ke hisaab se alag-alag (5%, 12%, 18%…) bikri ki ginati bhi yahin milti hai.', 'Sales split by tax rate (5%, 12%, 18%…) is also available here.'),
      L('CA ko bhejne ke liye export dabao — file (CSV/JSON) taiyaar milti hai; Tally ke liye bhi export hai.', 'CA ko bhejne ke liye export dabao — file (CSV/JSON) taiyaar milti hai; Tally ke liye bhi export hai.', 'Tap export to get a file (CSV/JSON) for your CA; a Tally export is available too.'),
    ],
    tip: L('Har item par sahi GST % bharna hi sahi report ki neev hai — item banate samay ek pal is par de do.', 'Har item par sahi GST % bharna hi sahi report ki neev hai — item banate samay ek pal is par de do.', 'The right GST % on each item is the foundation of a correct report — give it a second when creating items.'),
  },
  {
    id: 'offers-coupons', icon: 'gift',
    title: L('Offers aur Coupons', 'Offers aur Coupons', 'Offers and coupons'),
    what: L('Discount wale code banao — jaise WELCOME10 (10% off). Grahak code bataye to bill par lag jata hai aur discount khud hisaab ho jata hai.',
      'Discount wale code banao — jaise WELCOME10 (10% off). Grahak code bataye to bill par lag jata hai aur discount khud hisaab ho jata hai.',
      'Create discount codes — like WELCOME10 (10% off). When a customer gives the code, it applies to the bill and the discount calculates itself.'),
    steps: [
      L('Offers kholo aur naya coupon banao: code, discount ki kism (% ya seedha ₹), kam-se-kam bill rakam.', 'Offers kholo aur naya coupon banao: code, discount ki kism (% ya seedha ₹), kam-se-kam bill rakam.', 'Open Offers and create a coupon: code, discount type (% or flat ₹), and minimum bill amount.'),
      L('Billing ke samay coupon wala khana me code likho — shartein puri hon to discount lag jayega.', 'Billing ke samay coupon wala khana me code likho — shartein puri hon to discount lag jayega.', 'While billing, type the code in the coupon field — if conditions are met, the discount applies.'),
      L('Coupon kitni baar chala, ye Offers me hi dikhta hai; band karna ho to use off kar do.', 'Coupon kitni baar chala, ye Offers me hi dikhta hai; band karna ho to use off kar do.', 'Offers shows how many times a coupon was used; switch it off to stop it.'),
    ],
    tip: L('Har coupon par zyada-se-zyada discount ki hadd (max discount) zaroor rakho — bade bill par nuksan nahi hoga.', 'Har coupon par zyada-se-zyada discount ki hadd (max discount) zaroor rakho — bade bill par nuksan nahi hoga.', 'Always set a maximum discount cap on coupons — big bills cannot hurt you then.'),
  },
  {
    id: 'loyalty', icon: 'star',
    title: L('Loyalty points', 'Loyalty points', 'Loyalty points'),
    what: L('Grahak ki har khareed par points bante hain jo agle bill me chhutt ban sakte hain. Isse grahak baar-baar wapas aata hai.',
      'Grahak ki har khareed par points bante hain jo agle bill me chhutt ban sakte hain. Isse grahak baar-baar wapas aata hai.',
      'Customers earn points on every purchase, redeemable as a discount on the next bill. It keeps customers coming back.'),
    steps: [
      L('Settings → Loyalty me tay karo: ₹100 ki khareed par kitne points, aur 1 point ki keemat kitni.', 'Settings → Loyalty me tay karo: ₹100 ki khareed par kitne points, aur 1 point ki keemat kitni.', 'In Settings → Loyalty, decide points per ₹100 spent and the value of 1 point.'),
      L('Bill par customer jodo — points khud uske khate me jud jayenge.', 'Bill par customer jodo — points khud uske khate me jud jayenge.', 'Attach the customer to the bill — points are added to their account automatically.'),
      L('Agle bill par points istemal karne ko kaho to redeem wala vikalp chuno — kam-se-kam points ki shart lagu hoti hai.', 'Agle bill par points istemal karne ko kaho to redeem wala vikalp chuno — kam-se-kam points ki shart lagu hoti hai.', 'On the next bill, choose the redeem option to use points — the minimum-points condition applies.'),
    ],
    tip: L('Janamdin bonus points Settings se chalu kar sakte ho — grahak ko khaas mehsoos hota hai.', 'Janamdin bonus points Settings se chalu kar sakte ho — grahak ko khaas mehsoos hota hai.', 'You can enable birthday bonus points in Settings — customers feel special.'),
  },
];

TUTORIAL_TOPICS.push(
  {
    id: 'staff-workers', icon: 'staff',
    title: L('Staff / Workers aur commission', 'Staff / Workers aur commission', 'Staff / Workers and commission'),
    what: L('Kaam karne walon ka record: hazri (attendance), tankhwah (payroll), advance aur har worker ki service par commission ka hisaab apne aap.',
      'Kaam karne walon ka record: hazri (attendance), tankhwah (payroll), advance aur har worker ki service par commission ka hisaab apne aap.',
      'Records for your team: attendance, payroll, advances, and automatic commission on each worker\'s services.'),
    steps: [
      L('Staff kholo aur worker jodo: naam, kaam (role), tankhwah aur PIN.', 'Staff kholo aur worker jodo: naam, kaam (role), tankhwah aur PIN.', 'Open Staff and add a worker: name, role, salary and PIN.'),
      L('Service item par us worker ka commission % rakho — bill bante hi uski kamai uske khate me jud jayegi.', 'Service item par us worker ka commission % rakho — bill bante hi uski kamai uske khate me jud jayegi.', 'Set the worker\'s commission % on service items — when billed, earnings land in their ledger automatically.'),
      L('Roz ki hazri Attendance se lagao; advance dena ho to worker ke khate me entry karo, tankhwah se khud kat jayega.', 'Roz ki hazri Attendance se lagao; advance dena ho to worker ke khate me entry karo, tankhwah se khud kat jayega.', 'Mark daily attendance from Attendance; record advances in the worker\'s ledger — they adjust against salary automatically.'),
      L('Mahine ke ant me worker ka poora hisaab (commission + tankhwah − advance) ek jagah dikhta hai.', 'Mahine ke ant me worker ka poora hisaab (commission + tankhwah − advance) ek jagah dikhta hai.', 'At month end, each worker\'s full account (commission + salary − advances) is visible in one place.'),
    ],
    tip: L('Sale void hone par us sale ka commission bhi khud ulta ho jata hai — hisaab kabhi bigadta nahi.', 'Sale void hone par us sale ka commission bhi khud ulta ho jata hai — hisaab kabhi bigadta nahi.', 'Voiding a sale also reverses that sale\'s commission automatically — the books never go wrong.'),
  },
  {
    id: 'packages-salon', icon: 'care',
    title: L('Packages (salon)', 'Packages (salon)', 'Packages (salon)'),
    what: L('Salon/spa ke liye: grahak ek baar package khareede (jaise 10 baithak/visits), phir har aane par ek visit kat-ti jaye — hisaab app rakhta hai.',
      'Salon/spa ke liye: grahak ek baar package khareede (jaise 10 baithak/visits), phir har aane par ek visit kat-ti jaye — hisaab app rakhta hai.',
      'For salons/spas: a customer buys a package once (say 10 visits), then each visit is redeemed from it — the app keeps count.'),
    steps: [
      L('Inventory me service item par "package visits" rakho — kitni baithak is package me milengi.', 'Inventory me service item par "package visits" rakho — kitni baithak is package me milengi.', 'In Inventory, set "package visits" on the service item — how many sittings the package includes.'),
      L('Package wala item bill karo — grahak ke naam package khata khul jayega, visits jud jayengi.', 'Package wala item bill karo — grahak ke naam package khata khul jayega, visits jud jayengi.', 'Bill the package item — a package account opens in the customer\'s name with the visits credited.'),
      L('Grahak dobara aaye to billing par uska package chuno — ek visit kat jayegi, paisa nahi lagega.', 'Grahak dobara aaye to billing par uska package chuno — ek visit kat jayegi, paisa nahi lagega.', 'When the customer returns, choose their package while billing — one visit is used, no charge.'),
      L('Bachi hui visits customer ke page aur package record me kabhi bhi dikhti hain.', 'Bachi hui visits customer ke page aur package record me kabhi bhi dikhti hain.', 'Remaining visits are visible any time on the customer page and package record.'),
    ],
    tip: L('Package ki sale void karne par usse bane package khate bhi khud hat jate hain — aadha hisaab nahi bachta.', 'Package ki sale void karne par usse bane package khate bhi khud hat jate hain — aadha hisaab nahi bachta.', 'Voiding a package sale also removes the package accounts it created — no half-finished records remain.'),
  },
  {
    id: 'appointments', icon: 'calendar',
    title: L('Appointments (salon)', 'Appointments (salon)', 'Appointments (salon)'),
    what: L('Booking ki diary: kaun kab aayega, kis chair/room me, kis worker ke paas. Ek hi samay par do booking takrane par chetaavni mil sakti hai.',
      'Booking ki diary: kaun kab aayega, kis chair/room me, kis worker ke paas. Ek hi samay par do booking takrane par chetaavni mil sakti hai.',
      'A booking diary: who is coming when, in which chair/room, with which worker. Overlapping bookings can raise a warning.'),
    steps: [
      L('Appointments kholo aur nayi booking banao: grahak, service, tareekh-samay, worker.', 'Appointments kholo aur nayi booking banao: grahak, service, tareekh-samay, worker.', 'Open Appointments and create a booking: customer, service, date-time, worker.'),
      L('Chair/room (resource) bhi chun sakte ho taaki ek hi chair do ko na mile.', 'Chair/room (resource) bhi chun sakte ho taaki ek hi chair do ko na mile.', 'You can also pick the chair/room (resource) so one chair is never given to two people.'),
      L('Grahak aa jaye to booking se seedha bill banana shuru kar sakte ho.', 'Grahak aa jaye to booking se seedha bill banana shuru kar sakte ho.', 'When the customer arrives, you can start billing straight from the booking.'),
      L('Booking badalni ya radd karni ho to use kholkar badlo — purani diary saaf rehti hai.', 'Booking badalni ya radd karni ho to use kholkar badlo — purani diary saaf rehti hai.', 'Open a booking to reschedule or cancel it — the diary stays clean.'),
    ],
    tip: L('Din ki saari bookings subah ek nazar dekh lo — kis samay bheed hai, pehle se pata chal jata hai.', 'Din ki saari bookings subah ek nazar dekh lo — kis samay bheed hai, pehle se pata chal jata hai.', 'Glance at the day\'s bookings each morning — you will know the rush hours in advance.'),
  },
  {
    id: 'tables-kitchen', icon: 'food',
    title: L('Tables aur Kitchen (restaurant)', 'Tables aur Kitchen (restaurant)', 'Tables and Kitchen (restaurant)'),
    what: L('Restaurant ke liye: table par order, kitchen ko token/KOT, aur order ki halat (ban raha hai → taiyaar). Table-wise bill ant me ek saath.',
      'Restaurant ke liye: table par order, kitchen ko token/KOT, aur order ki halat (ban raha hai → taiyaar). Table-wise bill ant me ek saath.',
      'For restaurants: orders per table, KOT tokens to the kitchen, and live order status (preparing → ready). One combined bill per table at the end.'),
    steps: [
      L('Tables screen par table chuno aur uspar order jodna shuru karo.', 'Tables screen par table chuno aur uspar order jodna shuru karo.', 'On the Tables screen, pick a table and start adding its order.'),
      L('Items jodkar kitchen bhejo — KOT print/token ban jata hai, kitchen order banana shuru karti hai.', 'Items jodkar kitchen bhejo — KOT print/token ban jata hai, kitchen order banana shuru karti hai.', 'Add items and send to kitchen — a KOT prints/token is created and the kitchen starts preparing.'),
      L('Beech me aur items jode ja sakte hain — sab usi table ke khate me judte rahte hain.', 'Beech me aur items jode ja sakte hain — sab usi table ke khate me judte rahte hain.', 'More items can be added midway — everything keeps accumulating on that table.'),
      L('Ant me table ka bill banao — saare order ek bill me, paisa lekar table khali.', 'Ant me table ka bill banao — saare order ek bill me, paisa lekar table khali.', 'Finally bill the table — all orders in one bill; take payment and free the table.'),
    ],
    tip: L('Item par kitchen note (kam teekha, bina pyaaz) line ke saath jod sakte ho — kitchen ko saaf samajh aata hai.', 'Item par kitchen note (kam teekha, bina pyaaz) line ke saath jod sakte ho — kitchen ko saaf samajh aata hai.', 'Attach a kitchen note to a line (less spicy, no onion) — the kitchen understands clearly.'),
  },
  {
    id: 'live-screens', icon: 'tv',
    title: L('Live screens', 'Live screens', 'Live screens'),
    what: L('Database judne par doosri screens zinda ho jati hain: kitchen screen, counter screen, badi TV par order board — bill bante hi har jagah usi pal dikhta hai.',
      'Database judne par doosri screens zinda ho jati hain: kitchen screen, counter screen, badi TV par order board — bill bante hi har jagah usi pal dikhta hai.',
      'Once a database is connected, extra screens come alive: kitchen screen, counter screen, and a big TV order board — a new bill appears everywhere instantly.'),
    steps: [
      L('Pehle Cloud page se apna database jodo (agle topic me poora tareeka hai) — bina database ke ye screens imaandaari se band (locked) dikhti hain.', 'Pehle Cloud page se apna database jodo (agle topic me poora tareeka hai) — bina database ke ye screens imaandaari se band (locked) dikhti hain.', 'First connect your database from the Cloud page (full method in the next topic) — without one, these screens honestly show as locked.'),
      L('Har device par Cloud → Live Screens me apna role chuno: Kitchen, Counter, Board (TV), Worker ya Queue.', 'Har device par Cloud → Live Screens me apna role chuno: Kitchen, Counter, Board (TV), Worker ya Queue.', 'On each device, choose its role in Cloud → Live Screens: Kitchen, Counter, Board (TV), Worker or Queue.'),
      L('Product par station likho (Kitchen/Tandoor/Counter) — order ki har line apne station ki screen par jayegi.', 'Product par station likho (Kitchen/Tandoor/Counter) — order ki har line apne station ki screen par jayegi.', 'Set a station on products (Kitchen/Tandoor/Counter) — each order line goes to its station\'s screen.'),
      L('Kitchen wala "Shuru → Taiyaar → Pack" dabata hai aur TV board par number khud aage badhta hai.', 'Kitchen wala "Shuru → Taiyaar → Pack" dabata hai aur TV board par number khud aage badhta hai.', 'The kitchen taps "Start → Ready → Packed" and the TV board advances the number automatically.'),
    ],
    tip: L('Sirf Supabase par ye pal-bhar (realtime) me hota hai; baaki providers par screens har 3 second me khud taaza ho jati hain.', 'Sirf Supabase par ye pal-bhar (realtime) me hota hai; baaki providers par screens har 3 second me khud taaza ho jati hain.', 'Only Supabase is instant (realtime); on other providers the screens refresh themselves every 3 seconds.'),
  },
  {
    id: 'database', icon: 'database',
    title: L('Apna database jodna', 'Apna database jodna', 'Connecting your own database'),
    what: L('Bina database ke app ek device par poora chalta hai aur data device me hi rehta hai. Database jodne se saare devices ek ho jate hain aur Live screens khulti hain. Database hamesha AAPKA hota hai — dukaan ka data kahin aur nahi jata.',
      'Bina database ke app ek device par poora chalta hai aur data device me hi rehta hai. Database jodne se saare devices ek ho jate hain aur Live screens khulti hain. Database hamesha AAPKA hota hai — dukaan ka data kahin aur nahi jata.',
      'Without a database the app runs fully on one device and data stays on it. Connecting a database unites all your devices and unlocks Live screens. The database is always YOURS — shop data goes nowhere else.'),
    steps: [
      L('Cloud page kholo aur Setup Wizard chuno.', 'Cloud page kholo aur Setup Wizard chuno.', 'Open the Cloud page and choose the Setup Wizard.'),
      L('Provider chuno — Supabase, Firebase, apna REST server, MongoDB ya Airtable. Har provider ke poore steps Help ke "Database" hisse me teeno bhashaon me diye hain.', 'Provider chuno — Supabase, Firebase, apna REST server, MongoDB ya Airtable. Har provider ke poore steps Help ke "Database" hisse me teeno bhashaon me diye hain.', 'Pick a provider — Supabase, Firebase, your own REST server, MongoDB or Airtable. Full steps for each are in the Help "Database" section in all three languages.'),
      L('Provider ki keys dalo aur "Test Connection" dabao — pass hone par hi aage badho.', 'Provider ki keys dalo aur "Test Connection" dabao — pass hone par hi aage badho.', 'Enter the provider keys and press "Test Connection" — proceed only when it passes.'),
      L('Jod (connect) karte hi sync shuru ho jata hai aur Live screens khul jati hain.', 'Jod (connect) karte hi sync shuru ho jata hai aur Live screens khul jati hain.', 'Once connected, sync starts and Live screens unlock.'),
    ],
    tip: L('Test fail ho to ghabrao mat — screen par wajah teeno bhashaon me saaf likhi aati hai (key galat, net band, aadi).', 'Test fail ho to ghabrao mat — screen par wajah teeno bhashaon me saaf likhi aati hai (key galat, net band, aadi).', 'If a test fails, do not worry — the reason is shown clearly in all three languages (wrong key, no network, etc.).'),
  },
  {
    id: 'integrations', icon: 'plug',
    title: L('Integrations — bahari services', 'Integrations — bahari services', 'Integrations — external services'),
    what: L('WhatsApp, Razorpay, Tally jaise 37 services OPTIONAL hain: jab tak aap apni keys jodkar test pass nahi karte, wo app me kahin dikhte hi nahi. Koi bandish nahi — bina inke app poora chalta hai.',
      'WhatsApp, Razorpay, Tally jaise 37 services OPTIONAL hain: jab tak aap apni keys jodkar test pass nahi karte, wo app me kahin dikhte hi nahi. Koi bandish nahi — bina inke app poora chalta hai.',
      'All 37 services like WhatsApp, Razorpay and Tally are OPTIONAL: until you add your own keys and pass the test, they do not appear anywhere in the app. The app is complete without them.'),
    steps: [
      L('Settings → Integrations kholo — saari services ki list dikhegi.', 'Settings → Integrations kholo — saari services ki list dikhegi.', 'Open Settings → Integrations — the full service list appears.'),
      L('Jo service chahiye use kholo, uski apni keys bharo (har card me samjhaya hai keys kahan se milengi).', 'Jo service chahiye use kholo, uski apni keys bharo (har card me samjhaya hai keys kahan se milengi).', 'Open the service you want and fill in your own keys (each card explains where to get them).'),
      L('"Test Connection" dabao — pass hote hi wo feature app me khul jata hai.', '"Test Connection" dabao — pass hote hi wo feature app me khul jata hai.', 'Press "Test Connection" — when it passes, that feature unlocks in the app.'),
      L('Band karna ho to wahin se disconnect kar do — feature gayab, data salamat.', 'Band karna ho to wahin se disconnect kar do — feature gayab, data salamat.', 'To stop, disconnect from the same place — the feature disappears, your data stays safe.'),
    ],
    tip: L('Keys sirf is device par rehti hain aur backup file me bhi nahi jati (jab tak aap khud wo khatarnaak vikalp chalu na karo).', 'Keys sirf is device par rehti hain aur backup file me bhi nahi jati (jab tak aap khud wo khatarnaak vikalp chalu na karo).', 'Keys stay only on this device and are excluded from backups too (unless you deliberately enable that risky option).'),
  },
  {
    id: 'themes', icon: 'palette',
    title: L('Themes — 4 rang-roop', 'Themes — 4 rang-roop', 'Themes — 4 looks'),
    what: L('App ke 4 themes hain: AMOLED Black (bilkul kaala), Midnight (gehra neela), Day Light (saaf safed) aur Warm (halki cream). Har cheez — screen, button, chart — theme ke rang se chalti hai, kahin zabardasti ka kaala-safed nahi.',
      'App ke 4 themes hain: AMOLED Black (bilkul kaala), Midnight (gehra neela), Day Light (saaf safed) aur Warm (halki cream). Har cheez — screen, button, chart — theme ke rang se chalti hai, kahin zabardasti ka kaala-safed nahi.',
      'The app has 4 themes: AMOLED Black (true black), Midnight (deep blue), Day Light (clean white) and Warm (soft cream). Everything — screens, buttons, charts — follows the theme; nothing is forced black or white.'),
    steps: [
      L('Settings → Appearance kholo — 4 theme cards apne asal rangon ke chhote namoone (preview) ke saath dikhte hain.', 'Settings → Appearance kholo — 4 theme cards apne asal rangon ke chhote namoone (preview) ke saath dikhte hain.', 'Open Settings → Appearance — the 4 theme cards show live mini-previews in their real colours.'),
      L('Pasandida card dabao — poori screen ke rang 450ms me naram badlav (animation) ke saath badal jate hain, jhatka nahi lagta.', 'Pasandida card dabao — poori screen ke rang 450ms me naram badlav (animation) ke saath badal jate hain, jhatka nahi lagta.', 'Tap a card — the whole screen\'s colours morph smoothly over 450ms with an animated transition, no jarring cut.'),
      L('Upar wale theme button se bhi 4 themes ek-ek karke badle ja sakte hain.', 'Upar wale theme button se bhi 4 themes ek-ek karke badle ja sakte hain.', 'The header theme button also cycles through all 4 themes one by one.'),
      L('Chuni hui theme yaad rehti hai — app dobara kholne par wahi theme milti hai.', 'Chuni hui theme yaad rehti hai — app dobara kholne par wahi theme milti hai.', 'Your choice is remembered — reopening the app shows the same theme.'),
    ],
    tip: L('Print hone wali receipt hamesha safed kagaz par hi rahegi — wo theme se nahi badalti, yahi sahi hai. Screen wala preview theme ke hisaab se dikhta hai.', 'Print hone wali receipt hamesha safed kagaz par hi rahegi — wo theme se nahi badalti, yahi sahi hai. Screen wala preview theme ke hisaab se dikhta hai.', 'A printed receipt always stays on white paper — it does not change with the theme, and that is correct. The on-screen preview does follow the theme.'),
  },
  {
    id: 'language', icon: 'language',
    title: L('Bhasha — Hindi / Hinglish / English', 'Bhasha — Hindi / Hinglish / English', 'Language — Hindi / Hinglish / English'),
    what: L('Poori app ki default bhasha English hai. Sirf seekhne wale hisse (tutorial, wizard ki salah, Help) teeno bhashaon me milte hain — Hindi ya Hinglish tabhi aati hai jab aap khud chuno.',
      'Poori app ki default bhasha English hai. Sirf seekhne wale hisse (tutorial, wizard ki salah, Help) teeno bhashaon me milte hain — Hindi ya Hinglish tabhi aati hai jab aap khud chuno.',
      'The app\'s default language is English. Only the guidance parts (tutorial, wizard help, Help) come in all three languages — Hindi or Hinglish appears only when you choose it yourself.'),
    steps: [
      L('Kisi bhi tutorial/Help hisse ke upar bhasha wala switch (English / Hinglish / हिंदी) dabao.', 'Kisi bhi tutorial/Help hisse ke upar bhasha wala switch (English / Hinglish / हिंदी) dabao.', 'Use the language switch (English / Hinglish / हिंदी) at the top of any tutorial/Help section.'),
      L('Saari salah aur steps turant usi bhasha me badal jate hain — page dobara load nahi hota.', 'Saari salah aur steps turant usi bhasha me badal jate hain — page dobara load nahi hota.', 'All guidance and steps switch instantly — the page does not reload.'),
      L('Hamesha ke liye rakhna ho to Settings → Appearance me guide ki bhasha tay kar do.', 'Hamesha ke liye rakhna ho to Settings → Appearance me guide ki bhasha tay kar do.', 'To keep it permanently, set the guide language in Settings → Appearance.'),
    ],
    tip: L('Bhasha badalne se aapka data, bills ya settings par koi asar nahi padta — sirf seekhne wala text badalta hai.', 'Bhasha badalne se aapka data, bills ya settings par koi asar nahi padta — sirf seekhne wala text badalta hai.', 'Changing language never affects your data, bills or settings — only the guidance text changes.'),
  },
  {
    id: 'backup', icon: 'backup',
    title: L('Backup — Export / Import', 'Backup — Export / Import', 'Backup — export / import'),
    what: L('Poori dukaan ek file me: saare items, customers, sales, khata — sab. Phone badle ya kharab ho, file se dukaan wapas khadi ho jati hai.',
      'Poori dukaan ek file me: saare items, customers, sales, khata — sab. Phone badle ya kharab ho, file se dukaan wapas khadi ho jati hai.',
      'Your whole shop in one file: all items, customers, sales and khata. Change or lose the phone, and the file rebuilds your shop.'),
    steps: [
      L('Settings → Backup kholo aur "Export full backup" dabao — ek JSON file download hogi, use surakshit rakho.', 'Settings → Backup kholo aur "Export full backup" dabao — ek JSON file download hogi, use surakshit rakho.', 'Open Settings → Backup and tap "Export full backup" — a JSON file downloads; keep it safe.'),
      L('Chhoti file chahiye to compressed (.gz) export bhi hai.', 'Chhoti file chahiye to compressed (.gz) export bhi hai.', 'For a smaller file, a compressed (.gz) export is also available.'),
      L('Wapas lane ke liye "Restore backup" se wahi file chuno — poori dukaan pehle jaisi ho jayegi.', 'Wapas lane ke liye "Restore backup" se wahi file chuno — poori dukaan pehle jaisi ho jayegi.', 'To restore, choose the same file under "Restore backup" — the whole shop returns as it was.'),
      L('Auto backup bhi rakh sakte ho — roz ya har hafte, samay aane par backup khud ban jata hai.', 'Auto backup bhi rakh sakte ho — roz ya har hafte, samay aane par backup khud ban jata hai.', 'You can also enable auto backup — daily or weekly, it creates itself when due.'),
    ],
    tip: L('Backup file me aapki integration keys NAHI jati — restore ke baad keys phir bharni padti hain. Ye jaan-bujh kar suraksha ke liye hai.', 'Backup file me aapki integration keys NAHI jati — restore ke baad keys phir bharni padti hain. Ye jaan-bujh kar suraksha ke liye hai.', 'Integration keys are NOT included in the backup file — you re-enter them after a restore. This is deliberate, for security.'),
  },
  {
    id: 'testing-100', icon: 'flask',
    title: L('Testing ke 100 items (Settings)', 'Testing ke 100 items (Settings)', 'The 100 testing items (Settings)'),
    what: L('Billing parkhne ke liye Settings me ek halka option hai: chini, atta, maida, chawal, dalen, tel, sabun jaise 100 aam items ek saath jud jate hain. Ye SIRF items hain — koi nakli customer ya sale nahi banti.',
      'Billing parkhne ke liye Settings me ek halka option hai: chini, atta, maida, chawal, dalen, tel, sabun jaise 100 aam items ek saath jud jate hain. Ye SIRF items hain — koi nakli customer ya sale nahi banti.',
      'To try billing out, Settings has a light option: 100 everyday items — sugar, atta, maida, rice, dals, oil, soap — added together. These are ONLY items — no fake customers or sales are created.'),
    steps: [
      L('Settings → Backup wale hisse me "Testing & demo data" card kholo.', 'Settings → Backup wale hisse me "Testing & demo data" card kholo.', 'In Settings → Backup, find the "Testing & demo data" card.'),
      L('"Testing: 100 main items jodo" dabao aur aaye hue sawaal par "Haan" karo.', '"Testing: 100 main items jodo" dabao aur aaye hue sawaal par "Haan" karo.', 'Tap "Testing: 100 main items jodo" and confirm the prompt.'),
      L('Jo item naam se pehle se maujood hai wo skip ho jata hai — ant me message batata hai kitne jude, kitne pehle se the.', 'Jo item naam se pehle se maujood hai wo skip ho jata hai — ant me message batata hai kitne jude, kitne pehle se the.', 'Items already present by name are skipped — the final message tells you how many were added and how many already existed.'),
      L('Kaam ho jaye to wahin "Seed wale items hatao" dabao — sirf yehi 100 items hateinge, aapke apne items salamat rahenge.', 'Kaam ho jaye to wahin "Seed wale items hatao" dabao — sirf yehi 100 items hateinge, aapke apne items salamat rahenge.', 'When done, tap "Seed wale items hatao" there — only these 100 items are removed; your own items stay untouched.'),
    ],
    tip: L('Poora nakli demo store (customers/sales ke saath) isse alag hai — wo usi card me "Poora demo store load karo (purana wala)" button se aata hai.', 'Poora nakli demo store (customers/sales ke saath) isse alag hai — wo usi card me "Poora demo store load karo (purana wala)" button se aata hai.', 'The full fake demo store (with customers/sales) is separate — it comes from the "Poora demo store load karo (purana wala)" button in the same card.'),
  },
  {
    id: 'pin-roles', icon: 'lock',
    title: L('PIN aur Roles — suraksha', 'PIN aur Roles — suraksha', 'PIN and roles — security'),
    what: L('App lock PIN se app band rehta hai. Roles (Owner/Manager/Cashier) se tay hota hai kaun kya kar sakta hai — lekin ye pabandi sirf tab lagu hoti hai jab malik khud Settings se chalu kare (default band).',
      'App lock PIN se app band rehta hai. Roles (Owner/Manager/Cashier) se tay hota hai kaun kya kar sakta hai — lekin ye pabandi sirf tab lagu hoti hai jab malik khud Settings se chalu kare (default band).',
      'An app-lock PIN keeps the app closed to others. Roles (Owner/Manager/Cashier) decide who can do what — but restrictions apply only when the owner switches them on in Settings (off by default).'),
    steps: [
      L('PIN rakhna: Settings → Security me app lock chalu karke 4–6 digit ka PIN rakho.', 'PIN rakhna: Settings → Security me app lock chalu karke 4–6 digit ka PIN rakho.', 'To set a PIN: in Settings → Security, enable app lock and choose a 4–6 digit PIN.'),
      L('Pehle se rakhe mashhoor default PIN (1234 jaise) pehli baar khulne par badalne ko kaha jayega — use turant badlo.', 'Pehle se rakhe mashhoor default PIN (1234 jaise) pehli baar khulne par badalne ko kaha jayega — use turant badlo.', 'Well-known default PINs (like 1234) must be changed at first unlock — change yours immediately.'),
      L('5 baar galat PIN dalne par 30 second ka intezaar (cooldown) lagta hai — andaza lagana mushkil ho jata hai.', '5 baar galat PIN dalne par 30 second ka intezaar (cooldown) lagta hai — andaza lagana mushkil ho jata hai.', 'After 5 wrong PIN attempts there is a 30-second cooldown — guessing becomes impractical.'),
      L('Roles ki pabandi chahiye to Settings me "enforce roles" chalu karo; band rakho to sab kuch sabke liye khula (dukaan-daar ki azadi).', 'Roles ki pabandi chahiye to Settings me "enforce roles" chalu karo; band rakho to sab kuch sabke liye khula (dukaan-daar ki azadi).', 'For role restrictions, enable "enforce roles" in Settings; leave it off and everything stays open to everyone (the shopkeeper\'s freedom).'),
    ],
    tip: L('PIN hamesha salted-hash bankar rehta hai — asal PIN device par kahin saaf nahi likha jata.', 'PIN hamesha salted-hash bankar rehta hai — asal PIN device par kahin saaf nahi likha jata.', 'PINs are always stored as a salted hash — the real PIN is never written in plain text on the device.'),
  },
  {
    id: 'printing', icon: 'printer',
    title: L('Printing — bill chhapna', 'Printing — bill chhapna', 'Printing — receipts'),
    what: L('Bill thermal printer (58mm/80mm) par chhap sakta hai, ya WhatsApp par photo/PDF bankar bheja ja sakta hai. Printer Bluetooth/USB se judta hai.',
      'Bill thermal printer (58mm/80mm) par chhap sakta hai, ya WhatsApp par photo/PDF bankar bheja ja sakta hai. Printer Bluetooth/USB se judta hai.',
      'Bills can print on a thermal printer (58mm/80mm) or be shared on WhatsApp as an image/PDF. Printers connect over Bluetooth/USB.'),
    steps: [
      L('Settings → Printing me kagaz ka size (58mm/80mm/A4) aur copies ki ginati tay karo.', 'Settings → Printing me kagaz ka size (58mm/80mm/A4) aur copies ki ginati tay karo.', 'In Settings → Printing, set paper size (58mm/80mm/A4) and number of copies.'),
      L('Printer jodo — Hardware hisse me printer khojo aur test print nikalo.', 'Printer jodo — Hardware hisse me printer khojo aur test print nikalo.', 'Connect the printer — find it in the Hardware section and take a test print.'),
      L('Bill banne ke baad receipt screen se Print dabao — ya auto-print chalu ho to khud chhap jata hai.', 'Bill banne ke baad receipt screen se Print dabao — ya auto-print chalu ho to khud chhap jata hai.', 'After billing, press Print on the receipt screen — or enable auto-print and it prints by itself.'),
      L('Printer na ho to receipt WhatsApp par bhejo — grahak ke paas bill phir bhi pahunchta hai.', 'Printer na ho to receipt WhatsApp par bhejo — grahak ke paas bill phir bhi pahunchta hai.', 'No printer? Share the receipt on WhatsApp — the customer still gets their bill.'),
    ],
    tip: L('Void bill ki receipt par "VOID" ka laal nishan khud aa jata hai, aur kagaz hamesha safed rehta hai — theme chahe koi bhi ho.', 'Void bill ki receipt par "VOID" ka laal nishan khud aa jata hai, aur kagaz hamesha safed rehta hai — theme chahe koi bhi ho.', 'A void bill\'s receipt gets a red "VOID" stamp automatically, and paper always stays white — whatever the theme.'),
  },
);

/** Kul topics ki ginati (report/tests ke liye). */
export const TUTORIAL_COUNT = TUTORIAL_TOPICS.length;
