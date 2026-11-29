/** Step-by-step setup guides (Hinglish) — wizard, Help page aur
 *  docs/DATABASE.md teeno yahi data use karte hain taaki salah kabhi
 *  purani na ho. */
import type { ProviderId } from './providers';

export interface ProviderGuide {
  id: ProviderId;
  title: string;
  time: string;
  cost: string;
  realtime: string;
  steps: string[];
  after: string;
}

export const PROVIDER_GUIDES: ProviderGuide[] = [
  {
    id: 'supabase',
    title: 'Supabase — sabse tez, LIVE screens ke liye best',
    time: '5 minute', cost: 'Free (500MB tak)',
    realtime: '✅ True realtime — order bante hi dusri screen par khud dikhta hai',
    steps: [
      'supabase.com kholo → "Start your project" → GitHub ya email se free account banao.',
      'New Project dabao → naam do (jaise meri-dukaan) → ek mazboot database password set karo (kahin note kar lo) → Region: Singapore chuno (India ke sabse paas) → Create.',
      'Project bante hi left menu me SQL Editor kholo → is app ke neeche diye SQL ko pura copy-paste karke Run dabao. (Ek table `swiftpos_sync` banegi + live screens ke liye realtime on hoga.)',
      'Left menu → Settings → API kholo. Wahan "Project URL" aur "anon public" key dikhegi.',
      'Is app me: Cloud page → Supabase chuno → Project URL aur anon key paste karo.',
      '"Test Connection" dabao — green "Supabase table mil gaya ✅" aaye to samajho ho gaya.',
      '"Sync ON karo" dabao — ab har bill, stock aur order cloud par jayega aur LIVE screens khul jayengi.',
    ],
    after: 'Doosre phone/tablet par wahi Supabase URL + key daalo — dono devices ek ho jayenge.',
  },
  {
    id: 'firebase',
    title: 'Firebase — Google ka database',
    time: '7 minute', cost: 'Free (Spark plan)',
    realtime: '⏱ Live screens 3-second polling se refresh hongi (realtime channel browser REST se nahi banta)',
    steps: [
      'console.firebase.google.com kholo → Google account se login → "Create a project" → naam do → Continue (Analytics band rakh sakte ho).',
      'Left menu → Build → Firestore Database → "Create database" → "Start in test mode" → Enable.',
      'Upar gear ⚙️ → Project settings → General tab. Neeche "Your apps" me web icon </> dabao → app ka koi naam do → Register app.',
      'Wahan firebaseConfig dikhega — usme se "projectId" aur "apiKey" note karo.',
      'Firestore → Rules tab kholo → is app me diya rules snippet paste karke Publish karo (test mode 30 din me band ho jata hai, rules isiliye zaroori hain).',
      'Is app me: Cloud page → Firebase chuno → Project ID + Web API key paste karo.',
      '"Test Connection" → ✅ aaye to "Sync ON karo" dabao.',
    ],
    after: 'Production (asli dukaan) par rules ko sirf apne login wale users tak seemit karna — poori baat docs/DATABASE.md me hai.',
  },
  {
    id: 'mongodb',
    title: 'MongoDB Atlas — free cluster',
    time: '8 minute', cost: 'Free (512MB cluster)',
    realtime: '⏱ Live screens 3-second polling se refresh hongi',
    steps: [
      'mongodb.com/atlas kholo → free account banao → "Build a Database" → M0 FREE cluster chuno → region Mumbai (ap-south-1) → Create.',
      'Ek database user banao (username + password note kar lo) aur Network Access me "Allow access from anywhere" (0.0.0.0/0) add karo — app browser se chalti hai isiliye ye chahiye.',
      'Left menu → Data API → "Enable the Data API" dabao → Data Source: apna cluster → ek API Key banao aur copy kar lo.',
      'Data API page par "App ID" dikhega (data-xxxxx jaisa) — note karo.',
      'Is app me: Cloud page → MongoDB Atlas chuno → App ID, Data API key, Cluster name (jaise Cluster0) aur Database name (jaise swiftpos) bharo.',
      '"Test Connection" → ✅ aaye to "Sync ON karo" dabao. Pehla sync `swiftpos_sync` collection khud bana dega.',
    ],
    after: 'Atlas ke Charts se apni sale ke graph bhi free me ban sakte hain — data `swiftpos_sync` collection me rehta hai.',
  },
  {
    id: 'airtable',
    title: 'Airtable — spreadsheet jaisa database',
    time: '6 minute', cost: 'Free (1,000 records/base)',
    realtime: '⏱ Live screens 3-second polling se refresh hongi',
    steps: [
      'airtable.com kholo → free account banao → "Create a base" → naam do (SwiftPOS).',
      'Base me ek table banao, naam bilkul yehi: swiftpos_sync',
      'Table me ye columns (fields) banao: id (Single line text), table_name (Single line text), row_id (Single line text), data (Long text), updated_at (Number), device_id (Single line text). Pehla column (id) primary rakho.',
      'Base khule hue URL dekho — airtable.com/appXXXXXXXX/… — yehi "app" wala hissa tumhara Base ID hai.',
      'Upar right → profile → Developer hub → Personal access tokens → Create token → scopes: data.records:read + data.records:write, Access: apna base → token copy kar lo.',
      'Is app me: Cloud page → Airtable chuno → Base ID + token paste karo.',
      '"Test Connection" → ✅ aaye to "Sync ON karo" dabao.',
    ],
    after: 'Dhyan do: free plan me 1,000 records ki limit hai — badi dukaan ke liye Supabase/Firebase behtar rahenge.',
  },
  {
    id: 'rest',
    title: 'Apna server (Custom REST) — MySQL / PostgreSQL / koi bhi DB',
    time: 'Developer ke saath 15 minute', cost: 'Apne server ka kharcha',
    realtime: '⏱ Live screens 3-second polling se refresh hongi',
    steps: [
      'Sach baat pehle: MySQL/PostgreSQL se browser seedha baat NAHI kar sakta — beech me ek chhota sa "bridge" program lagta hai jo app ki REST baat ko aapke DB tak le jaye.',
      'Ready-made bridge code repo ke docs/bridge/ folder me hai — Node.js (bridge.js) aur PHP (bridge.php) dono. Apne server par ek copy chalao.',
      'Bridge ko apne DB ke connection details do (environment variables se) — bridge `swiftpos_sync` naam ki ek table khud bana lega (MySQL/Postgres/SQLite teeno chalega).',
      'Bridge ka URL note karo, jaise https://api.meridukaan.com/sync — aur ek mazboot token set karo.',
      'Is app me: Cloud page → Custom REST API chuno → wahi URL + token bharo.',
      '"Test Connection" — bridge /ping par jawab deta hai — ✅ aaye to "Sync ON karo" dabao.',
    ],
    after: 'Bridge ka poora spec (kaun se endpoint, kya format) docs/DATABASE.md me likha hai — kisi bhi bhasha me apna bridge bana sakte ho.',
  },
];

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
