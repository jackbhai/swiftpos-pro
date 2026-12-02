import type { Settings } from '@/store/settings';
import { amountInWords, amountInWordsHi } from './words';

export type Lang = 'en' | 'hinglish' | 'hi';
export type BillSection = 'items' | 'totals' | 'khata' | 'footer';

/**
 * Bill ki bhasha vyavastha — software ki bhasha (settings.language) se
 * BILKUL alag. Bill ki apni bhasha hai (settings.billLanguage), aur
 * bill ke 4 hisso ki bhasha alag-alag override ho sakti hai
 * (settings.billLangSections):
 *   items  — bill ka upar wala hissa + item table ke labels
 *   totals — subtotal / discount / GST / total / payment wala hissa
 *   khata  — khata / balance wali lines (Hissa-1)
 *   footer — thank-you / terms / neeche wali lines
 * Jo hissa override nahi hai, wahan billLanguage chalti hai.
 * Dukaan ka naam / address / graahak ka naam / item ke naam — ye DATA
 * hai, kabhi translate nahi hota.
 */
export function sectionLang(s: Pick<Settings, 'billLanguage' | 'billLangSections'>, sec: BillSection): Lang {
  return s.billLangSections?.[sec] ?? s.billLanguage ?? 'en';
}

/* ── Labels: i_ = items section · t_ = totals section · f_ = footer ── */

const EN: Record<string, string> = {
  i_tax_invoice: 'TAX INVOICE', i_retail_drug_invoice: 'RETAIL DRUG INVOICE', i_invoice_word: 'INVOICE',
  i_bill: 'Bill', i_bill_no: 'Bill No', i_date: 'Date', i_bill_date: 'Bill Date', i_time: 'Time',
  i_customer: 'Customer', i_patient: 'Patient', i_cashier: 'Cashier', i_bill_type: 'Bill Type',
  i_no_of_items: 'No of Items', i_type: 'Type', i_steward: 'Steward',
  i_item: 'Item', i_qty: 'Qty', i_rate: 'Rate', i_amt: 'Amt', i_amount: 'Amount',
  i_description: 'Description', i_medicine: 'Medicine', i_item_hsn: 'Item / HSN',
  i_products: 'Products', i_services: 'Services', i_by: 'by', i_dl_no: 'DL No',
  i_walk_in: 'Walk-in', i_gift_receipt: 'GIFT RECEIPT', i_day_close: 'DAY CLOSE / Z-REPORT',
  i_estimate: 'ESTIMATE', i_delivery_challan: 'DELIVERY CHALLAN', i_bill_to: 'BILL TO',
  i_billed_to: 'Billed to', i_details: 'DETAILS', i_deliver_to: 'DELIVER TO', i_dispatch: 'DISPATCH',
  i_prepared_for: 'Prepared for', i_packed_by: 'Packed by', i_served_by: 'Served by',
  i_channel_word: 'Channel', i_items_word: 'Items', i_reference_bill: 'Reference bill',
  i_void: 'VOID',
  t_subtotal: 'Subtotal', t_you_saved: 'You saved', t_cgst: 'CGST', t_sgst: 'SGST', t_gst: 'GST',
  t_tax: 'Tax', t_tax_incl: 'Tax incl.', t_taxable_value: 'Taxable value', t_taxable_word: 'Taxable',
  t_gst_incl_note: '(GST included in prices)',
  t_round_off: 'Round off', t_total: 'Total', t_total_caps: 'TOTAL', t_net: 'NET',
  t_gross_sales: 'Gross sales', t_discounts: 'Discounts', t_discount: 'Discount',
  t_tax_collected: 'Tax collected', t_tax_detail: 'Tax Detail', t_gst_summary: 'GST SUMMARY',
  t_paid_via: 'Paid via', t_payment: 'Payment', t_payment_mode: 'Payment Mode',
  t_tendered: 'Tendered', t_tender_amount: 'Tender Amount', t_change: 'Change',
  t_balance_amount: 'Balance Amount', t_points_earned: 'Points earned',
  t_points_earned_caps: 'POINTS EARNED', t_service_charge: 'Service charge', t_packaging: 'Packaging',
  t_packing_box: 'Packing / Box', t_delivery_charge: 'Delivery', t_tip: 'Tip',
  t_bill_total: 'Bill Total', t_net_qty: 'Net Qty', t_payable_amt: 'Payable Amt',
  t_estimated_total: 'Estimated total', t_total_due: 'Total due', t_scan_to_pay: 'SCAN TO PAY',
  t_scan_and_pay: 'Scan & Pay', t_scan_to_pay_instantly: 'Scan to pay instantly',
  t_scan_upi_apps: 'Scan with any UPI app · GPay · PhonePe · Paytm', t_pay: 'PAY',
  t_amount_in_words: 'Amount in words',
  f_thanks_visit: 'Thanks for your visit', f_have_a_nice_day: 'Have A Nice Day',
  f_do_visit_again: 'Do visit again!',
  f_rx_note: 'Not dispensed without a valid prescription.',
  f_pharmacist_sign: 'Pharmacist signature', f_authorised_signatory: 'Authorised signatory',
  f_receiver_sign: 'Receiver signature', f_signature: 'Signature',
  f_exchange_note: 'Exchangeable within 7 days with this receipt.',
  f_keep_slip: 'Please keep this slip until your order is served.',
  f_token_collect: 'Show this token at the counter to collect your order.',
  f_estimate_note: 'This is an estimate, not a tax invoice. Prices valid for 7 days and subject to stock availability.',
  f_order_note: 'Order note', f_your_token: 'YOUR TOKEN', f_token_no: 'TOKEN NO.',
};

const HINGLISH: Record<string, string> = {
  i_tax_invoice: 'TAX INVOICE', i_retail_drug_invoice: 'RETAIL DRUG INVOICE', i_invoice_word: 'INVOICE',
  i_bill: 'Bill', i_bill_no: 'Bill No', i_date: 'Date', i_bill_date: 'Bill Date', i_time: 'Time',
  i_customer: 'Customer', i_patient: 'Patient', i_cashier: 'Cashier', i_bill_type: 'Bill Type',
  i_no_of_items: 'No of Items', i_type: 'Type', i_steward: 'Steward',
  i_item: 'Item', i_qty: 'Qty', i_rate: 'Rate', i_amt: 'Amt', i_amount: 'Amount',
  i_description: 'Description', i_medicine: 'Dawai', i_item_hsn: 'Item / HSN',
  i_products: 'Products', i_services: 'Services', i_by: 'by', i_dl_no: 'DL No',
  i_walk_in: 'Walk-in', i_gift_receipt: 'GIFT RECEIPT', i_day_close: 'DAY CLOSE / Z-REPORT',
  i_estimate: 'ESTIMATE', i_delivery_challan: 'DELIVERY CHALLAN', i_bill_to: 'BILL TO',
  i_billed_to: 'Billed to', i_details: 'DETAILS', i_deliver_to: 'DELIVER TO', i_dispatch: 'DISPATCH',
  i_prepared_for: 'Prepared for', i_packed_by: 'Packed by', i_served_by: 'Served by',
  i_channel_word: 'Channel', i_items_word: 'Items', i_reference_bill: 'Reference bill',
  i_void: 'VOID',
  t_subtotal: 'Subtotal', t_you_saved: 'Aapki bachat', t_cgst: 'CGST', t_sgst: 'SGST', t_gst: 'GST',
  t_tax: 'Tax', t_tax_incl: 'Tax shamil', t_taxable_value: 'Taxable value', t_taxable_word: 'Taxable',
  t_gst_incl_note: '(Daam me GST shamil hai)',
  t_round_off: 'Round off', t_total: 'Kul', t_total_caps: 'KUL TOTAL', t_net: 'NET',
  t_gross_sales: 'Kul bikri', t_discounts: 'Chhoot', t_discount: 'Chhoot',
  t_tax_collected: 'Tax jama', t_tax_detail: 'Tax Detail', t_gst_summary: 'GST SUMMARY',
  t_paid_via: 'Payment', t_payment: 'Payment', t_payment_mode: 'Payment Mode',
  t_tendered: 'Diya gaya', t_tender_amount: 'Diya gaya', t_change: 'Wapas (Change)',
  t_balance_amount: 'Baki rakam', t_points_earned: 'Points mile',
  t_points_earned_caps: 'POINTS MILE', t_service_charge: 'Service charge', t_packaging: 'Packing',
  t_packing_box: 'Packing / Box', t_delivery_charge: 'Delivery', t_tip: 'Tip',
  t_bill_total: 'Bill Total', t_net_qty: 'Kul Qty', t_payable_amt: 'Kul Dena',
  t_estimated_total: 'Andaz kul', t_total_due: 'Kul dena', t_scan_to_pay: 'SCAN KARKE PAY KARO',
  t_scan_and_pay: 'Scan karke pay karo', t_scan_to_pay_instantly: 'Scan karke turant pay karo',
  t_scan_upi_apps: 'Kisi bhi UPI app se scan karo · GPay · PhonePe · Paytm', t_pay: 'PAY KARO',
  t_amount_in_words: 'Rakam shabdon me',
  f_thanks_visit: 'Aane ke liye dhanyavaad', f_have_a_nice_day: 'Aapka din shubh ho',
  f_do_visit_again: 'Phir zaroor aana!',
  f_rx_note: 'Sahi prescription ke bina dawai nahi di jati.',
  f_pharmacist_sign: 'Pharmacist ke sign', f_authorised_signatory: 'Authorised signatory',
  f_receiver_sign: 'Lene wale ke sign', f_signature: 'Sign',
  f_exchange_note: 'Is bill ke saath 7 din me exchange ho sakta hai.',
  f_keep_slip: 'Order milne tak ye slip sambhal kar rakhein.',
  f_token_collect: 'Token dikhakar counter se order collect karein.',
  f_estimate_note: 'Ye sirf estimate hai, tax invoice nahi. Daam 7 din tak valid hain, stock par nirbhar.',
  f_order_note: 'Order note', f_your_token: 'AAPKA TOKEN', f_token_no: 'TOKEN NO.',
};

const HI: Record<string, string> = {
  i_tax_invoice: 'कर चालान', i_retail_drug_invoice: 'दवाई का बिल', i_invoice_word: 'बिल',
  i_bill: 'बिल', i_bill_no: 'बिल नंबर', i_date: 'तारीख़', i_bill_date: 'बिल की तारीख़', i_time: 'समय',
  i_customer: 'ग्राहक', i_patient: 'मरीज़', i_cashier: 'कैशियर', i_bill_type: 'बिल का प्रकार',
  i_no_of_items: 'सामान की संख्या', i_type: 'प्रकार', i_steward: 'वेटर',
  i_item: 'सामान', i_qty: 'मात्रा', i_rate: 'दर', i_amt: 'रकम', i_amount: 'रकम',
  i_description: 'विवरण', i_medicine: 'दवाई', i_item_hsn: 'सामान / HSN',
  i_products: 'सामान', i_services: 'सेवाएँ', i_by: 'द्वारा', i_dl_no: 'DL नंबर',
  i_walk_in: 'वॉक-इन ग्राहक', i_gift_receipt: 'उपहार रसीद', i_day_close: 'दिन बंद / Z-रिपोर्ट',
  i_estimate: 'अनुमान', i_delivery_challan: 'डिलीवरी चालान', i_bill_to: 'बिल प्राप्तकर्ता',
  i_billed_to: 'बिल प्राप्तकर्ता', i_details: 'विवरण', i_deliver_to: 'यहाँ पहुँचाएँ', i_dispatch: 'रवानगी',
  i_prepared_for: 'इनके लिए तैयार', i_packed_by: 'पैक किया', i_served_by: 'सेवा दी',
  i_channel_word: 'माध्यम', i_items_word: 'सामान', i_reference_bill: 'संदर्भ बिल',
  i_void: 'रद्द',
  t_subtotal: 'उप-योग', t_you_saved: 'आपकी बचत', t_cgst: 'CGST', t_sgst: 'SGST', t_gst: 'GST',
  t_tax: 'कर', t_tax_incl: 'कर सहित', t_taxable_value: 'कर योग्य मूल्य', t_taxable_word: 'कर योग्य',
  t_gst_incl_note: '(कीमतों में GST शामिल है)',
  t_round_off: 'पूर्णांकन', t_total: 'कुल', t_total_caps: 'कुल', t_net: 'शुद्ध',
  t_gross_sales: 'कुल बिक्री', t_discounts: 'छूट', t_discount: 'छूट',
  t_tax_collected: 'वसूला गया कर', t_tax_detail: 'कर विवरण', t_gst_summary: 'GST सारांश',
  t_paid_via: 'भुगतान माध्यम', t_payment: 'भुगतान', t_payment_mode: 'भुगतान माध्यम',
  t_tendered: 'दी गई रकम', t_tender_amount: 'दी गई रकम', t_change: 'वापसी',
  t_balance_amount: 'शेष रकम', t_points_earned: 'मिले पॉइंट',
  t_points_earned_caps: 'मिले पॉइंट', t_service_charge: 'सेवा शुल्क', t_packaging: 'पैकिंग',
  t_packing_box: 'पैकिंग / डिब्बा', t_delivery_charge: 'डिलीवरी', t_tip: 'टिप',
  t_bill_total: 'बिल का कुल', t_net_qty: 'कुल मात्रा', t_payable_amt: 'देय रकम',
  t_estimated_total: 'अनुमानित कुल', t_total_due: 'कुल देय', t_scan_to_pay: 'स्कैन करके भुगतान करें',
  t_scan_and_pay: 'स्कैन करके भुगतान करें', t_scan_to_pay_instantly: 'स्कैन करके तुरंत भुगतान करें',
  t_scan_upi_apps: 'किसी भी UPI ऐप से स्कैन करें · GPay · PhonePe · Paytm', t_pay: 'भुगतान करें',
  t_amount_in_words: 'रकम शब्दों में',
  f_thanks_visit: 'आने के लिए धन्यवाद', f_have_a_nice_day: 'आपका दिन शुभ हो',
  f_do_visit_again: 'फिर ज़रूर आइए!',
  f_rx_note: 'वैध पर्चे के बिना दवा नहीं दी जाती।',
  f_pharmacist_sign: 'फार्मासिस्ट के हस्ताक्षर', f_authorised_signatory: 'अधिकृत हस्ताक्षरकर्ता',
  f_receiver_sign: 'प्राप्तकर्ता के हस्ताक्षर', f_signature: 'हस्ताक्षर',
  f_exchange_note: 'इस बिल के साथ 7 दिनों में बदला जा सकता है।',
  f_keep_slip: 'ऑर्डर मिलने तक यह पर्ची संभाल कर रखें।',
  f_token_collect: 'टोकन दिखाकर काउंटर से ऑर्डर लें।',
  f_estimate_note: 'यह केवल अनुमान है, कर चालान नहीं। दाम 7 दिनों तक मान्य हैं, स्टॉक पर निर्भर।',
  f_order_note: 'ऑर्डर नोट', f_your_token: 'आपका टोकन', f_token_no: 'टोकन नंबर',
};

const DICTS: Record<Lang, Record<string, string>> = { en: EN, hinglish: HINGLISH, hi: HI };

/** Ek section ki bhasha ke saare labels (prefix i_/t_/f_ ke saath). */
export function billLabels(lang: Lang): Record<string, string> {
  return DICTS[lang] ?? EN;
}

/** Teeno sections ke labels ek saath — buildContext ke liye: har label
 *  apni section ki bhasha se aata hai. */
export function billContextLabels(s: Pick<Settings, 'billLanguage' | 'billLangSections'>): Record<string, string> {
  const items = billLabels(sectionLang(s, 'items'));
  const totals = billLabels(sectionLang(s, 'totals'));
  const footer = billLabels(sectionLang(s, 'footer'));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(items)) if (k.startsWith('i_')) out[k] = v;
  for (const [k, v] of Object.entries(totals)) if (k.startsWith('t_')) out[k] = v;
  for (const [k, v] of Object.entries(footer)) if (k.startsWith('f_')) out[k] = v;
  return out;
}

const PAY_MODES: Record<string, Record<Lang, string>> = {
  cash: { en: 'CASH', hinglish: 'Cash', hi: 'नकद' },
  upi: { en: 'UPI', hinglish: 'UPI', hi: 'UPI' },
  card: { en: 'CARD', hinglish: 'Card', hi: 'कार्ड' },
  credit: { en: 'CREDIT', hinglish: 'Udhaar', hi: 'उधार' },
  wallet: { en: 'WALLET', hinglish: 'Wallet', hi: 'वॉलेट' },
  split: { en: 'SPLIT', hinglish: 'Split', hi: 'बँटा हुआ' },
};
export const payModeLabel = (mode: string, lang: Lang): string =>
  PAY_MODES[mode.toLowerCase()]?.[lang] ?? mode.toUpperCase();

const CHANNELS: Record<string, Record<Lang, string>> = {
  counter: { en: 'COUNTER', hinglish: 'Counter', hi: 'काउंटर' },
  delivery: { en: 'DELIVERY', hinglish: 'Delivery', hi: 'डिलीवरी' },
  takeaway: { en: 'TAKEAWAY', hinglish: 'Takeaway', hi: 'टेकअवे' },
  online: { en: 'ONLINE', hinglish: 'Online', hi: 'ऑनलाइन' },
  'dine-in': { en: 'DINE-IN', hinglish: 'Dine-in', hi: 'वहीं खाना' },
  pickup: { en: 'PICKUP', hinglish: 'Pickup', hi: 'पिकअप' },
};
export const channelLabel = (ch: string, lang: Lang): string =>
  CHANNELS[ch.toLowerCase()]?.[lang] ?? ch.toUpperCase();

/** Rakam shabdon me — totals section ki bhasha se: Hindi par Devanagari
 *  shabd, English/Hinglish par English shabd (bills ki aam rivayat). */
export function totalInWords(amount: number, lang: Lang): string {
  return lang === 'hi' ? amountInWordsHi(amount) : amountInWords(amount);
}

/** "You saved ₹X today!" — loyalty template ki pattern line. */
export function youSavedToday(savingsText: string, lang: Lang): string {
  if (lang === 'hi') return `आज आपने ${savingsText} बचाए!`;
  if (lang === 'hinglish') return `Aaj aapne ${savingsText} bachaye!`;
  return `You saved ${savingsText} today!`;
}

/** WhatsApp bill ki shuruaat ki line (items section ki bhasha). */
export function waGreeting(lang: Lang): string {
  if (lang === 'hi') return 'नमस्ते {customer}, {shop} से बिल {invoice} — कुल {total}। {footer}';
  if (lang === 'hinglish') return 'Namaste {customer}, {shop} ka bill {invoice} — kul {total}. {footer}';
  return 'Hi {customer}, thanks for shopping at {shop}! Your bill {invoice} of {total} is attached. {footer}';
}

/** VOID bill ki pehli line (items section ki bhasha). */
export function voidLine(lang: Lang): string {
  if (lang === 'hi') return '✕ रद्द — यह बिल रद्द हो गया है ✕';
  if (lang === 'hinglish') return '✕ VOID — ye bill radd ho gaya hai ✕';
  return '✕ VOID — this bill has been cancelled ✕';
}
