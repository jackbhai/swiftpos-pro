import { useSettings } from '@/store/settings';

/**
 * Software (app UI) ki bhasha — settings.language se chalti hai.
 * Bill ki bhasha isse ALAG hai (lib/billLang.ts, settings.billLanguage).
 * Yahan sirf UI ke strings hain: saare nav labels + groups 100%
 * teeno bhashaon me hain; baaki screens ke main strings dheere-dheere
 * yahi se judte hain (jo string yahan nahi hai, wo English me dikhti
 * hai — t() ka fallback wahi hai).
 */

const HI: Record<string, string> = {
  // Nav labels (saare 54)
  Dashboard: 'डैशबोर्ड', Billing: 'बिलिंग', Inventory: 'स्टॉक', Sales: 'बिक्री', Customers: 'ग्राहक',
  Vendors: 'सप्लायर', Purchases: 'ख़रीद', Expenses: 'ख़र्च', Reports: 'रिपोर्ट', Offers: 'ऑफ़र',
  Labels: 'लेबल', Tables: 'टेबल', Staff: 'स्टाफ़', Activity: 'गतिविधि', Settings: 'सेटिंग्स', Help: 'मदद',
  Returns: 'वापसी', Quotes: 'कोटेशन', 'Day Close': 'दिन बंद', 'Stock Take': 'स्टॉक गिनती', Reminders: 'रिमाइंडर',
  Orders: 'ऑर्डर', Insights: 'सुझाव', Khata: 'खाता', Subscriptions: 'सदस्यता', 'Tax Centre': 'कर केंद्र',
  Feedback: 'प्रतिक्रिया', Campaigns: 'अभियान', 'Gift & Wallet': 'गिफ़्ट व वॉलेट', 'Price Lists': 'दाम सूची',
  'What-if Lab': 'क्या-हो लैब', Targets: 'लक्ष्य', 'Auto Reorder': 'ऑटो रीऑर्डर', 'Digital Menu': 'डिजिटल मेनू',
  'Customer Screen': 'ग्राहक स्क्रीन', 'Write-off': 'राइट-ऑफ़', Tasks: 'काम', 'Service Jobs': 'सेवा काम',
  Appointments: 'मुलाकातें', Branches: 'शाखाएँ', Recipes: 'रेसिपी', Attendance: 'हाज़िरी',
  'Business System': 'व्यापार प्रणाली', 'Cloud & Devices': 'क्लाउड व डिवाइस', 'Data Doctor': 'डेटा डॉक्टर',
  'Feature Index': 'सुविधा सूची', Diagnostics: 'जाँच', 'Legal & Privacy': 'कानूनी व गोपनीयता',
  'Kitchen Screen': 'रसोई स्क्रीन', 'Counter Screen': 'काउंटर स्क्रीन', 'TV Board': 'टीवी बोर्ड',
  'Worker Screen': 'कारीगर स्क्रीन', 'Token Board': 'टोकन बोर्ड',
  // Nav groups
  Main: 'मुख्य', Money: 'पैसा', Ops: 'कामकाज', Relations: 'संबंध', System: 'प्रणाली', Live: 'लाइव',
  // Aam shabd + POS ke main strings
  Revenue: 'कुल बिक्री', Profit: 'मुनाफ़ा', Total: 'कुल', Subtotal: 'उप-योग',
  Discount: 'छूट', Cash: 'नक़द', Charge: 'चार्ज', Search: 'खोजें', Add: 'जोड़ें', Save: 'सेव', Print: 'प्रिंट',
  Today: 'आज', 'Low stock': 'कम स्टॉक', 'Out of stock': 'स्टॉक ख़त्म', Expenses_: 'ख़र्च',
  'Search…': 'खोजें…', 'Search pages, products, customers…': 'पेज, सामान, ग्राहक खोजें…',
  'Pay & Settle': 'भुगतान करें', 'Total Payable': 'कुल देय', 'Cart is empty': 'कार्ट खाली है',
  'Complete Payment & Settle': 'भुगतान पूरा करें', 'Amount Due': 'देय रकम',
  'Cash Tendered / Received': 'नकद मिला', 'Held Bills': 'रुके हुए बिल',
};

/** Romanised Hindi — the way shopkeepers actually type and talk. */
const HINGLISH: Record<string, string> = {
  Dashboard: 'Dashboard', Billing: 'Billing', Inventory: 'Stock', Sales: 'Bikri', Customers: 'Grahak',
  Vendors: 'Supplier', Purchases: 'Khareed', Expenses: 'Kharcha', Reports: 'Reports', Offers: 'Offers',
  Labels: 'Labels', Tables: 'Tables', Staff: 'Staff', Activity: 'Activity', Settings: 'Settings', Help: 'Madad',
  Returns: 'Wapsi', Quotes: 'Quotation', 'Day Close': 'Din Band', 'Stock Take': 'Stock Ginati', Reminders: 'Reminders',
  Orders: 'Orders', Insights: 'Insights', Khata: 'Khata', Subscriptions: 'Subscriptions', 'Tax Centre': 'Tax Centre',
  Feedback: 'Feedback', Campaigns: 'Campaigns', 'Gift & Wallet': 'Gift & Wallet', 'Price Lists': 'Price Lists',
  'What-if Lab': 'What-if Lab', Targets: 'Targets', 'Auto Reorder': 'Auto Reorder', 'Digital Menu': 'Digital Menu',
  'Customer Screen': 'Customer Screen', 'Write-off': 'Write-off', Tasks: 'Kaam', 'Service Jobs': 'Service Jobs',
  Appointments: 'Appointments', Branches: 'Branches', Recipes: 'Recipes', Attendance: 'Attendance',
  'Business System': 'Business System', 'Cloud & Devices': 'Cloud & Devices', 'Data Doctor': 'Data Doctor',
  'Feature Index': 'Feature Index', Diagnostics: 'Diagnostics', 'Legal & Privacy': 'Legal & Privacy',
  'Kitchen Screen': 'Kitchen Screen', 'Counter Screen': 'Counter Screen', 'TV Board': 'TV Board',
  'Worker Screen': 'Worker Screen', 'Token Board': 'Token Board',
  Main: 'Main', Money: 'Paisa', Ops: 'Kaamkaj', Relations: 'Sambandh', System: 'System', Live: 'Live',
  Revenue: 'Kul Bikri', Profit: 'Munafa', Total: 'Kul', Subtotal: 'Subtotal',
  Discount: 'Chhoot', Cash: 'Cash', Charge: 'Charge', Search: 'Dhoondho', Add: 'Jodo', Save: 'Save Karo', Print: 'Print Karo',
  Today: 'Aaj', 'Low stock': 'Kam stock', 'Out of stock': 'Stock khatm', Expenses_: 'Kharcha',
  'Search…': 'Dhoondho…', 'Search pages, products, customers…': 'Page, item, graahak dhoondho…',
  'Pay & Settle': 'Pay Karo', 'Total Payable': 'Kul Dena', 'Cart is empty': 'Cart khaali hai',
  'Complete Payment & Settle': 'Payment pura karo', 'Amount Due': 'Kul dena',
  'Cash Tendered / Received': 'Cash mila', 'Held Bills': 'Ruke hue bill',
};

const DICTS = { hi: HI, hinglish: HINGLISH } as const;

export function t(key: string): string {
  const lang = useSettings.getState().language;
  if (lang === 'en') return key;
  return DICTS[lang]?.[key] ?? key;
}

export function useT() {
  const lang = useSettings((s) => s.language);
  return (key: string) => (lang === 'en' ? key : DICTS[lang]?.[key] ?? key);
}

/** Shabdkosh ki ginati — imaandaar coverage report ke liye. */
export function dictSize(lang: 'hi' | 'hinglish'): number {
  return Object.keys(DICTS[lang]).length;
}
