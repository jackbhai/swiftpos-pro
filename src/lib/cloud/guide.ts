/** Step-by-step setup guides — wizard, Help page aur docs/DATABASE.md
 *  teeno yahi data use karte hain. Har guide 3 bhaashaon me hai:
 *  hi (देवनागरी), hinglish (Roman), en (English). Default = English
 *  (guideLang.ts ka niyam). */
import type { ProviderId } from './providers';
import type { GuideLang, LText } from '../guideLang';
import { L } from '../guideLang';

export interface ProviderGuide {
  id: ProviderId;
  title: LText;
  time: string;
  cost: string;
  realtime: LText;
  steps: LText[];
  after: LText;
}

const G = (hi: string, hinglish: string, en: string): LText => L(hi, hinglish, en);

export const PROVIDER_GUIDES: ProviderGuide[] = [
  {
    id: 'supabase',
    title: G('Supabase — सबसे तेज़, LIVE स्क्रीन के लिए सबसे अच्छा', 'Supabase — sabse tez, LIVE screens ke liye best', 'Supabase — fastest, best for LIVE screens'),
    time: '5 minute', cost: 'Free (500MB tak)',
    realtime: G('✅ असली realtime — ऑर्डर बनते ही दूसरी स्क्रीन पर खुद दिखता है', '✅ True realtime — order bante hi dusri screen par khud dikhta hai', '✅ True realtime — a new order appears on other screens instantly'),
    steps: [
      G('supabase.com खोलो → "Start your project" → GitHub या ईमेल से मुफ़्त खाता बनाओ।', 'supabase.com kholo → "Start your project" → GitHub ya email se free account banao.', 'Open supabase.com → "Start your project" → create a free account with GitHub or email.'),
      G('New Project दबाओ → नाम दो (जैसे मेरी-दुकान) → एक मज़बूत डेटाबेस पासवर्ड रखो (कहीं लिख लो) → Region: Singapore चुनो (भारत के सबसे पास) → Create.', 'New Project dabao → naam do (jaise meri-dukaan) → ek mazboot database password set karo (kahin note kar lo) → Region: Singapore chuno (India ke sabse paas) → Create.', 'Click New Project → give a name (e.g. my-shop) → set a strong database password (note it down) → Region: Singapore (closest to India) → Create.'),
      G('प्रोजेक्ट बनते ही बाएँ मेनू में SQL Editor खोलो → इस ऐप के नीचे दिया SQL पूरा कॉपी-पेस्ट करके Run दबाओ। (एक टेबल `swiftpos_sync` बनेगी + LIVE स्क्रीन के लिए realtime चालू होगा।)', 'Project bante hi left menu me SQL Editor kholo → is app ke neeche diye SQL ko pura copy-paste karke Run dabao. (Ek table `swiftpos_sync` banegi + live screens ke liye realtime on hoga.)', 'Once the project is ready, open SQL Editor in the left menu → paste the full SQL given below in this app → Run. (This creates the `swiftpos_sync` table and turns on realtime for LIVE screens.)'),
      G('बायाँ मेनू → Settings → API खोलो। वहाँ "Project URL" और "anon public" key दिखेगी।', 'Left menu → Settings → API kholo. Wahan "Project URL" aur "anon public" key dikhegi.', 'Left menu → Settings → API. You will see the "Project URL" and the "anon public" key.'),
      G('इस ऐप में: Cloud पेज → Supabase चुनो → Project URL और anon key पेस्ट करो।', 'Is app me: Cloud page → Supabase chuno → Project URL aur anon key paste karo.', 'In this app: Cloud page → choose Supabase → paste the Project URL and anon key.'),
      G('"Test Connection" दबाओ — हरा "Supabase table mil gaya ✅" आए तो समझो हो गया।', '"Test Connection" dabao — green "Supabase table mil gaya ✅" aaye to samajho ho gaya.', 'Press "Test Connection" — a green "Supabase table found ✅" means you are done.'),
      G('"Sync ON karo" दबाओ — अब हर बिल, स्टॉक और ऑर्डर क्लाउड पर जाएगा और LIVE स्क्रीन खुल जाएँगी।', '"Sync ON karo" dabao — ab har bill, stock aur order cloud par jayega aur LIVE screens khul jayengi.', 'Press "Turn Sync ON" — now every bill, stock change and order goes to the cloud and LIVE screens unlock.'),
    ],
    after: G('दूसरे फ़ोन/टैबलेट पर वही Supabase URL + key डालो — दोनों डिवाइस एक हो जाएँगे।', 'Doosre phone/tablet par wahi Supabase URL + key daalo — dono devices ek ho jayenge.', 'Enter the same Supabase URL + key on a second phone/tablet — both devices become one.'),
  },
  {
    id: 'firebase',
    title: G('Firebase — Google का डेटाबेस', 'Firebase — Google ka database', 'Firebase — Google\'s database'),
    time: '7 minute', cost: 'Free (Spark plan)',
    realtime: G('⏱ LIVE स्क्रीन हर 3 सेकंड में refresh होंगी (ब्राउज़र REST से realtime चैनल नहीं बनता)', '⏱ Live screens 3-second polling se refresh hongi (realtime channel browser REST se nahi banta)', '⏱ LIVE screens refresh every 3 seconds (a realtime channel cannot be built from browser REST)'),
    steps: [
      G('console.firebase.google.com खोलो → Google खाते से लॉगिन → "Create a project" → नाम दो → Continue (Analytics बंद रख सकते हो)।', 'console.firebase.google.com kholo → Google account se login → "Create a project" → naam do → Continue (Analytics band rakh sakte ho).', 'Open console.firebase.google.com → sign in with Google → "Create a project" → name it → Continue (Analytics can stay off).'),
      G('बायाँ मेनू → Build → Firestore Database → "Create database" → "Start in test mode" → Enable.', 'Left menu → Build → Firestore Database → "Create database" → "Start in test mode" → Enable.', 'Left menu → Build → Firestore Database → "Create database" → "Start in test mode" → Enable.'),
      G('ऊपर गियर ⚙️ → Project settings → General tab। नीचे "Your apps" में web आइकन </> दबाओ → ऐप का कोई नाम दो → Register app.', 'Upar gear ⚙️ → Project settings → General tab. Neeche "Your apps" me web icon </> dabao → app ka koi naam do → Register app.', 'Top gear ⚙️ → Project settings → General tab. Under "Your apps" click the web icon </> → give any app name → Register app.'),
      G('वहाँ firebaseConfig दिखेगा — उसमें से "projectId" और "apiKey" नोट करो।', 'Wahan firebaseConfig dikhega — usme se "projectId" aur "apiKey" note karo.', 'You will see a firebaseConfig — note the "projectId" and "apiKey" from it.'),
      G('Firestore → Rules tab खोलो → इस ऐप में दिया rules स्निपेट पेस्ट करके Publish करो (test mode 30 दिन में बंद हो जाता है, rules इसीलिए ज़रूरी हैं)।', 'Firestore → Rules tab kholo → is app me diya rules snippet paste karke Publish karo (test mode 30 din me band ho jata hai, rules isiliye zaroori hain).', 'Open Firestore → Rules tab → paste the rules snippet given in this app → Publish (test mode expires in 30 days, so rules are required).'),
      G('इस ऐप में: Cloud पेज → Firebase चुनो → Project ID + Web API key पेस्ट करो।', 'Is app me: Cloud page → Firebase chuno → Project ID + Web API key paste karo.', 'In this app: Cloud page → choose Firebase → paste the Project ID + Web API key.'),
      G('"Test Connection" → ✅ आए तो "Sync ON karo" दबाओ।', '"Test Connection" → ✅ aaye to "Sync ON karo" dabao.', '"Test Connection" → on ✅ press "Turn Sync ON".'),
    ],
    after: G('असली दुकान पर rules को सिर्फ़ अपने लॉगिन वाले users तक सीमित करना — पूरी बात docs/DATABASE.md में है।', 'Production (asli dukaan) par rules ko sirf apne login wale users tak seemit karna — poori baat docs/DATABASE.md me hai.', 'For a real shop, restrict the rules to your own signed-in users — full details in docs/DATABASE.md.'),
  },
  {
    id: 'mongodb',
    title: G('MongoDB Atlas — मुफ़्त क्लस्टर', 'MongoDB Atlas — free cluster', 'MongoDB Atlas — free cluster'),
    time: '8 minute', cost: 'Free (512MB cluster)',
    realtime: G('⏱ LIVE स्क्रीन हर 3 सेकंड में refresh होंगी', '⏱ Live screens 3-second polling se refresh hongi', '⏱ LIVE screens refresh every 3 seconds'),
    steps: [
      G('mongodb.com/atlas खोलो → मुफ़्त खाता बनाओ → "Build a Database" → M0 FREE क्लस्टर चुनो → region Mumbai (ap-south-1) → Create.', 'mongodb.com/atlas kholo → free account banao → "Build a Database" → M0 FREE cluster chuno → region Mumbai (ap-south-1) → Create.', 'Open mongodb.com/atlas → create a free account → "Build a Database" → choose the M0 FREE cluster → region Mumbai (ap-south-1) → Create.'),
      G('एक डेटाबेस user बनाओ (username + password नोट कर लो) और Network Access में "Allow access from anywhere" (0.0.0.0/0) जोड़ो — ऐप ब्राउज़र से चलती है इसलिए यह चाहिए।', 'Ek database user banao (username + password note kar lo) aur Network Access me "Allow access from anywhere" (0.0.0.0/0) add karo — app browser se chalti hai isiliye ye chahiye.', 'Create a database user (note the username + password) and in Network Access add "Allow access from anywhere" (0.0.0.0/0) — needed because the app runs in a browser.'),
      G('बायाँ मेनू → Data API → "Enable the Data API" दबाओ → Data Source: अपना क्लस्टर → एक API Key बनाओ और कॉपी कर लो।', 'Left menu → Data API → "Enable the Data API" dabao → Data Source: apna cluster → ek API Key banao aur copy kar lo.', 'Left menu → Data API → press "Enable the Data API" → Data Source: your cluster → create an API Key and copy it.'),
      G('Data API पेज पर "App ID" दिखेगा (data-xxxxx जैसा) — नोट करो।', 'Data API page par "App ID" dikhega (data-xxxxx jaisa) — note karo.', 'The Data API page shows an "App ID" (like data-xxxxx) — note it.'),
      G('इस ऐप में: Cloud पेज → MongoDB Atlas चुनो → App ID, Data API key, Cluster name (जैसे Cluster0) और Database name (जैसे swiftpos) भरो।', 'Is app me: Cloud page → MongoDB Atlas chuno → App ID, Data API key, Cluster name (jaise Cluster0) aur Database name (jaise swiftpos) bharo.', 'In this app: Cloud page → choose MongoDB Atlas → fill App ID, Data API key, Cluster name (e.g. Cluster0) and Database name (e.g. swiftpos).'),
      G('"Test Connection" → ✅ आए तो "Sync ON karo" दबाओ। पहला sync `swiftpos_sync` collection खुद बना देगा।', '"Test Connection" → ✅ aaye to "Sync ON karo" dabao. Pehla sync `swiftpos_sync` collection khud bana dega.', '"Test Connection" → on ✅ press "Turn Sync ON". The first sync creates the `swiftpos_sync` collection automatically.'),
    ],
    after: G('Atlas के Charts से अपनी बिक्री के graph भी मुफ़्त में बन सकते हैं — डेटा `swiftpos_sync` collection में रहता है।', 'Atlas ke Charts se apni sale ke graph bhi free me ban sakte hain — data `swiftpos_sync` collection me rehta hai.', 'Atlas Charts can graph your sales for free — the data lives in the `swiftpos_sync` collection.'),
  },
  {
    id: 'airtable',
    title: G('Airtable — स्प्रेडशीट जैसा डेटाबेस', 'Airtable — spreadsheet jaisa database', 'Airtable — a spreadsheet-like database'),
    time: '6 minute', cost: 'Free (1,000 records/base)',
    realtime: G('⏱ LIVE स्क्रीन हर 3 सेकंड में refresh होंगी', '⏱ Live screens 3-second polling se refresh hongi', '⏱ LIVE screens refresh every 3 seconds'),
    steps: [
      G('airtable.com खोलो → मुफ़्त खाता बनाओ → "Create a base" → नाम दो (SwiftPOS)।', 'airtable.com kholo → free account banao → "Create a base" → naam do (SwiftPOS).', 'Open airtable.com → create a free account → "Create a base" → name it (SwiftPOS).'),
      G('Base में एक टेबल बनाओ, नाम बिल्कुल यही: swiftpos_sync', 'Base me ek table banao, naam bilkul yehi: swiftpos_sync', 'In the base, create a table named exactly: swiftpos_sync'),
      G('टेबल में ये कॉलम (fields) बनाओ: id (Single line text), table_name (Single line text), row_id (Single line text), data (Long text), updated_at (Number), device_id (Single line text)। पहला कॉलम (id) primary रखो।', 'Table me ye columns (fields) banao: id (Single line text), table_name (Single line text), row_id (Single line text), data (Long text), updated_at (Number), device_id (Single line text). Pehla column (id) primary rakho.', 'Add these columns (fields): id (Single line text), table_name (Single line text), row_id (Single line text), data (Long text), updated_at (Number), device_id (Single line text). Keep the first column (id) as primary.'),
      G('Base खुले हुए URL देखो — airtable.com/appXXXXXXXX/… — यही "app" वाला हिस्सा तुम्हारा Base ID है।', 'Base khule hue URL dekho — airtable.com/appXXXXXXXX/… — yehi "app" wala hissa tumhara Base ID hai.', 'Look at the open base URL — airtable.com/appXXXXXXXX/… — the "app" part is your Base ID.'),
      G('ऊपर दायें → profile → Developer hub → Personal access tokens → Create token → scopes: data.records:read + data.records:write, Access: अपना base → token कॉपी कर लो।', 'Upar right → profile → Developer hub → Personal access tokens → Create token → scopes: data.records:read + data.records:write, Access: apna base → token copy kar lo.', 'Top right → profile → Developer hub → Personal access tokens → Create token → scopes: data.records:read + data.records:write, Access: your base → copy the token.'),
      G('इस ऐप में: Cloud पेज → Airtable चुनो → Base ID + token पेस्ट करो।', 'Is app me: Cloud page → Airtable chuno → Base ID + token paste karo.', 'In this app: Cloud page → choose Airtable → paste the Base ID + token.'),
      G('"Test Connection" → ✅ आए तो "Sync ON karo" दबाओ।', '"Test Connection" → ✅ aaye to "Sync ON karo" dabao.', '"Test Connection" → on ✅ press "Turn Sync ON".'),
    ],
    after: G('ध्यान दो: मुफ़्त plan में 1,000 records की सीमा है — बड़ी दुकान के लिए Supabase/Firebase बेहतर रहेंगे।', 'Dhyan do: free plan me 1,000 records ki limit hai — badi dukaan ke liye Supabase/Firebase behtar rahenge.', 'Note: the free plan allows 1,000 records — for a big shop, Supabase/Firebase are better.'),
  },
  {
    id: 'rest',
    title: G('अपना सर्वर (Custom REST) — MySQL / PostgreSQL / कोई भी DB', 'Apna server (Custom REST) — MySQL / PostgreSQL / koi bhi DB', 'Your own server (Custom REST) — MySQL / PostgreSQL / any DB'),
    time: 'Developer ke saath 15 minute', cost: 'Apne server ka kharcha',
    realtime: G('⏱ LIVE स्क्रीन हर 3 सेकंड में refresh होंगी', '⏱ Live screens 3-second polling se refresh hongi', '⏱ LIVE screens refresh every 3 seconds'),
    steps: [
      G('सच बात पहले: MySQL/PostgreSQL से ब्राउज़र सीधा बात नहीं कर सकता — बीच में एक छोटा सा "bridge" प्रोग्राम लगता है जो ऐप की REST बात को आपके DB तक ले जाए।', 'Sach baat pehle: MySQL/PostgreSQL se browser seedha baat NAHI kar sakta — beech me ek chhota sa "bridge" program lagta hai jo app ki REST baat ko aapke DB tak le jaye.', 'Honest truth first: a browser cannot talk to MySQL/PostgreSQL directly — a small "bridge" program sits in between and carries the app\'s REST calls to your DB.'),
      G('तैयार bridge कोड repo के docs/bridge/ folder में है — Node.js (bridge.js) और PHP (bridge.php) दोनों। अपने सर्वर पर एक कॉपी चलाओ।', 'Ready-made bridge code repo ke docs/bridge/ folder me hai — Node.js (bridge.js) aur PHP (bridge.php) dono. Apne server par ek copy chalao.', 'Ready-made bridge code is in the repo\'s docs/bridge/ folder — Node.js (bridge.js) and PHP (bridge.php). Run one copy on your server.'),
      G('Bridge को अपने DB के connection details दो (environment variables से) — bridge `swiftpos_sync` नाम की एक टेबल खुद बना लेगा (MySQL/Postgres/SQLite तीनों चलेगा)।', 'Bridge ko apne DB ke connection details do (environment variables se) — bridge `swiftpos_sync` naam ki ek table khud bana lega (MySQL/Postgres/SQLite teeno chalega).', 'Give the bridge your DB connection details (via environment variables) — it creates a `swiftpos_sync` table itself (MySQL/Postgres/SQLite all work).'),
      G('Bridge का URL नोट करो, जैसे https://api.meridukaan.com/sync — और एक मज़बूत token रखो।', 'Bridge ka URL note karo, jaise https://api.meridukaan.com/sync — aur ek mazboot token set karo.', 'Note the bridge URL, e.g. https://api.meridukaan.com/sync — and set a strong token.'),
      G('इस ऐप में: Cloud पेज → Custom REST API चुनो → वही URL + token भरो।', 'Is app me: Cloud page → Custom REST API chuno → wahi URL + token bharo.', 'In this app: Cloud page → choose Custom REST API → enter that URL + token.'),
      G('"Test Connection" — bridge /ping पर जवाब देता है — ✅ आए तो "Sync ON karo" दबाओ।', '"Test Connection" — bridge /ping par jawab deta hai — ✅ aaye to "Sync ON karo" dabao.', '"Test Connection" — the bridge answers on /ping — on ✅ press "Turn Sync ON".'),
    ],
    after: G('Bridge का पूरा spec (कौन से endpoint, क्या format) docs/DATABASE.md में लिखा है — किसी भी भाषा में अपना bridge बना सकते हो।', 'Bridge ka poora spec (kaun se endpoint, kya format) docs/DATABASE.md me likha hai — kisi bhi bhasha me apna bridge bana sakte ho.', 'The full bridge spec (endpoints, formats) is in docs/DATABASE.md — you can build your own bridge in any language.'),
  },
];

/** Kisi guide ka chuni hui bhaasha wala hissa. */
export function guideText(g: ProviderGuide, lang: GuideLang): { title: string; realtime: string; steps: string[]; after: string } {
  return {
    title: g.title[lang],
    realtime: g.realtime[lang],
    steps: g.steps.map((s) => s[lang]),
    after: g.after[lang],
  };
}

export const TROUBLESHOOTING: { problem: string; fix: string }[] = [
  { problem: 'Test me "Table swiftpos_sync nahi mila" (Supabase)', fix: 'SQL Editor me is app wala SQL chalana bhool gaye ho. Cloud page par SQL diya hai — copy karke Run karo, phir dobara Test karo.' },
  { problem: 'Test me "Table swiftpos_sync nahi mila" (Airtable)', fix: 'Base me table ka naam bilkul swiftpos_sync rakho aur saare 6 columns banao (guide ke step 3).' },
  { problem: 'Firebase: "Missing or insufficient permissions"', fix: 'Firestore Rules me app wala snippet publish karo. Test mode 30 din baad apne aap band ho jata hai — ye sabse aam wajah hai.' },
  { problem: 'Firebase: "API key not valid"', fix: 'Project settings → General → Web API key dobara copy karo. Galti se kisi dusre project ki key aa gayi hogi.' },
  { problem: 'Supabase: 401 / "Invalid API key"', fix: 'Settings → API me "anon public" key lo, "service_role" wali nahi (wo server ke liye hoti hai). Project URL ke aakhir me slash (/) na ho.' },
  { problem: 'MongoDB: "Data API is not enabled" ya 404', fix: 'Atlas → Data API → Enable karo aur App ID dobara check karo (data-xxxxx wala). Cluster name bilkul waisa likho jaisa Atlas me hai.' },
  { problem: 'MongoDB: network / unauthorized', fix: 'Network Access me 0.0.0.0/0 allow karo aur API key dobara banao — purani key ek hi baar dikhti hai.' },
  { problem: 'Connection test pass hai, par sync nahi ho raha', fix: 'Cloud page par "Sync ON" toggle on hai ya nahi dekho. "Sync now" dabakar Live sync tab me pending ginati ghat ti hai ya nahi — wahi asli saboot hai.' },
  { problem: 'Live screen par order der se dikhta hai', fix: 'Sirf Supabase true-realtime hai. Baaki providers par screens har 3 second me refresh hoti hain — ye aam baat hai. Supabase par bhi der ho to SQL me realtime wali line (alter publication…) chali ya nahi, check karo.' },
  { problem: 'Doosre device par purana data dikhta hai', fix: 'Dono devices par EK HI project/URL/key hona chahiye. Doosre device par Cloud page → Full download dabao.' },
  { problem: 'Airtable: "You provide a single value for a multiple..." ya 422', fix: 'updated_at column ka type Number rakho, aur data column Long text — galat type par Airtable mana kar deta hai.' },
  { problem: 'Custom REST: CORS error (browser console me)', fix: 'Bridge ko Access-Control-Allow-Origin: * header bhejna hoga — ready-made bridge me ye pehle se hai; apna bridge banaya ho to ye header jodo.' },
];

export const guideFor = (id: ProviderId) => PROVIDER_GUIDES.find((g) => g.id === id);
