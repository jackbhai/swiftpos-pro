/**
 * Guidance language — har tutorial, wizard, step-by-step guide aur Help
 * hissa teen bhashao me: हिंदी (Devanagari) / Hinglish (Roman) / English.
 * USER RULE: poori app ki default bhasha ENGLISH hi rehti hai. Guidance
 * bhi English se shuru hoti hai — Hindi/Hinglish tabhi aati hai jab user
 * khud Settings → Appearance me wo bhasha chune, ya kisi wizard/Help ke
 * upar wale toggle se badle. Toggle is store field ko badalta hai.
 * Note: ye sirf GUIDANCE (steps/tutorial/help) ke liye hai — poori app ki
 * UI translation abhi partial hai.
 */
import { useSettings } from '@/store/settings';

export type GuideLang = 'hi' | 'hinglish' | 'en';
export interface LText { hi: string; hinglish: string; en: string }
export const L = (hi: string, hinglish: string, en: string): LText => ({ hi, hinglish, en });
export const lt = (t: LText | string, lang: GuideLang): string => (typeof t === 'string' ? t : t[lang] ?? t.hinglish);

export function resolveGuideLang(guideLang: GuideLang | null | undefined, appLang: string): GuideLang {
  if (guideLang) return guideLang;
  if (appLang === 'hi') return 'hi';
  if (appLang === 'hinglish') return 'hinglish';
  return 'en'; // default English — Hindi/Hinglish sirf user ke khud chunne par
}
export function useGuideLang(): [GuideLang, (l: GuideLang) => void] {
  const guideLang = useSettings((s) => s.guideLang);
  const appLang = useSettings((s) => s.language);
  const set = useSettings((s) => s.set);
  return [resolveGuideLang(guideLang, appLang), (l: GuideLang) => set({ guideLang: l })];
}
export function guideLangNow(): GuideLang {
  const s = useSettings.getState();
  return resolveGuideLang(s.guideLang, s.language);
}

/** Test fail hone par aam wajahen — teeno bhashao me saaf salah. */
export const TEST_EXPLAIN: Record<string, LText> = {
  AUTH: L('Key galat lag rahi hai — server ne mana kar diya. Key dobara copy karke daliye, aage-peeche khali jagah (space) na ho.',
    'Key galat lag rahi hai — server ne mana kar diya. Key dobara copy karke daliye, aage-peeche space na ho.',
    'The key looks wrong — the server refused it. Copy the key again carefully, with no spaces around it.'),
  NETWORK: L('Internet ya server tak pahuncha hi nahi. Net chalu hai na? Aur address (URL) sahi hai na?',
    'Internet ya server tak pahuncha hi nahi. Net chalu hai na? URL sahi hai na?',
    'Could not reach the server. Check your internet and that the address (URL) is correct.'),
  NOTFOUND: L('Wo cheez server par mili nahi (404). ID/URL dobara check kijiye — tutorial me likha hai kahan milega.',
    'Wo cheez server par mili nahi (404). ID/URL dobara check kijiye — tutorial me likha hai kahan milega.',
    'That thing was not found on the server (404). Re-check the ID/URL — the tutorial says where to find it.'),
  CONFIG: L('Kuch khali reh gaya hai — upar wale saare khane (fields) bhariye.',
    'Kuch khali reh gaya hai — saare fields bhariye.',
    'Something is still empty — please fill every field above.'),
  SETUP: L('ये ग़लती नहीं है — URL और key सही हैं, सिर्फ़ एक बार का setup बाकी है (जैसे table बनाना)। नीचे दिए कदम पूरे करके "फिर से test" दबाओ।',
    'Ye galti nahi hai — URL aur key sahi hain, sirf ek baar ka setup baki hai (jaise table banana). Neeche diye kadam pure karke "Phir se test" dabao.',
    'This is not an error — the URL and key are correct; only a one-time setup remains (such as creating the table). Follow the steps below, then press Test again.'),
  WRITE_BLOCKED: L('पढ़ना चल रहा है, पर cloud पर लिखने की इजाज़त बंद है (RLS policy नहीं लगी)। इसीलिए sync 0% पर अटकता है। नीचे दिया Repair SQL Supabase → SQL Editor में एक बार चलाओ — table बनी हुई है, ये सिर्फ़ इजाज़त वाला हिस्सा जोड़ेगा, data नहीं मिटेगा।',
    'Padhna chal raha hai, par cloud par LIKHNE ki ijazat band hai (RLS policy nahi lagi). Isiliye sync 0% par atakta hai. Neeche diya Repair SQL Supabase → SQL Editor me ek baar chalao — table bani hui hai, ye sirf ijazat wala hissa jodega, data nahi mitega.',
    'Reading works, but writing to the cloud is blocked (the RLS policy is missing) — that is why sync stays at 0%. Run the Repair SQL below once in Supabase → SQL Editor — the table already exists; this only adds the missing permission, your data is safe.'),
  SCHEMA: L('Table बनी है पर उसका ढांचा (columns) app के ढांचे से नहीं मिलता। नीचे दिया पूरा Repair SQL एक बार चलाओ — ग़ायब columns जुड़ जाएँगे, पुराना data नहीं मिटेगा।',
    'Table bani hai par uska dhacha (columns) app ke dhache se nahi milta. Neeche diya pura Repair SQL ek baar chalao — gayab columns jud jayenge, purana data nahi mitega.',
    'The table exists but its shape (columns) does not match the app. Run the full Repair SQL below once — the missing columns will be added and your existing data stays safe.'),
  SERVER: L('Server ne error diya. Thodi der baad phir try kijiye; baar-baar aaye to provider ke dashboard me service chalu hai na, dekhiye.',
    'Server ne error diya. Thodi der baad phir try kijiye; baar-baar aaye to provider ke dashboard me service chalu hai na dekhiye.',
    'The server returned an error. Try again in a bit; if it keeps happening, check the provider dashboard that the service is active.'),
};
