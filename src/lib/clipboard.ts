import { toast } from '@/store/ui';

/**
 * Clipboard ka EK-MAATRA raasta — poora app yahi se copy karega.
 *
 * Pehle har jagah `navigator.clipboard.writeText(...)` bina catch ke chalta
 * tha aur "Copied" toast pehle hi dikh jata tha — copy fail ho (permission,
 * ya dukaan ke LAN http setup par clipboard API milti hi nahi) tab bhi user
 * ko "Copied" ka jhootha bharosa milta tha, aur Reminders me unhandled
 * rejection ka page-error bhi aata tha.
 *
 * Ab: asal copy safal ho TABHI sach mana jayega. Secure context na ho to
 * purana textarea + execCommand wala fallback chalega (LAN http ke liye).
 * Dono fail hon to false — koi jhootha "Copied" nahi.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* neeche fallback */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch {
    return false;
  }
}

/** Copy + imaandaar toast: safal par okMsg, fail par error toast. */
export async function copyWithToast(
  text: string,
  okMsg: string,
  failMsg = 'Copy nahi ho paya — manually copy kijiye',
): Promise<boolean> {
  const ok = await copyText(text);
  toast(ok ? okMsg : failMsg, ok ? 'ok' : 'err');
  return ok;
}
