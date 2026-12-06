/**
 * Phase G5 — Hardware deepen.
 * • Web Bluetooth thermal printer (Chrome/Android): Settings → Printing
 * me ek baar jodo, phir receipt par "Bluetooth Print".
 * • Web Serial tarazu (weighing scale): port kholo, wazan seedha POS ke
 * weight picker me aata hai.
 * Browser support na ho to saaf sandesh — koi dead button nahi.
 */
import { create } from 'zustand';

export const btSupported = () => typeof navigator !== 'undefined' && !!(navigator as any).bluetooth;
export const serialSupported = () => typeof navigator !== 'undefined' && !!(navigator as any).serial;

const PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

interface HwState {
  printerName: string;
  printerReady: boolean;
  scaleWeight: number | null;
  scaleReady: boolean;
  set: (p: Partial<HwState>) => void;
}
export const useHardware = create<HwState>()((set) => ({
  printerName: '', printerReady: false, scaleWeight: null, scaleReady: false,
  set: (p) => set(p as any),
}));

export interface PrintJob { id: string; text: string; ts: number; label?: string }
const PRINT_QUEUE_KEY = 'swiftpos-print-queue';

export function readPrintQueue(): PrintJob[] {
  try { return JSON.parse(localStorage.getItem(PRINT_QUEUE_KEY) || '[]'); } catch { return []; }
}
function savePrintQueue(q: PrintJob[]) {
  try { localStorage.setItem(PRINT_QUEUE_KEY, JSON.stringify(q.slice(-25))); } catch { /* ignore */ }
}
export function enqueuePrintJob(text: string, label?: string): number {
  const q = readPrintQueue();
  q.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text, ts: Date.now(), label });
  savePrintQueue(q);
  return q.length;
}
export function clearPrintQueue() {
  savePrintQueue([]);
}

let btChar: any = null;
export async function connectBtPrinter(): Promise<{ ok: boolean; message: string }> {
  if (!btSupported()) return { ok: false, message: 'Is browser me Bluetooth nahi hai — Chrome (Android/desktop) me kholo' };
  try {
    const device = await (navigator as any).bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: PRINTER_SERVICES });
    const server = await device.gatt.connect();
    let found: any = null;
    for (const uuid of PRINTER_SERVICES) {
      try {
        const svc = await server.getPrimaryService(uuid);
        const chars = await svc.getCharacteristics();
        found = chars.find((c: any) => c.properties.write || c.properties.writeWithoutResponse) || chars[0];
        if (found) break;
      } catch { /* next */ }
    }
    if (!found) return { ok: false, message: 'Printer mila par likhne wala channel nahi mila — printer ESC/POS Bluetooth wala hai na?' };
    btChar = found;
    useHardware.getState().set({ printerName: device.name || 'Bluetooth Printer', printerReady: true });
    device.addEventListener('gattserverdisconnected', () => useHardware.getState().set({ printerReady: false }));
    void flushPrintQueue();
    return { ok: true, message: `Printer jud gaya: ${device.name || 'Bluetooth Printer'} ` };
  } catch (e: any) { return { ok: false, message: e?.message?.slice(0, 160) || 'Printer nahi juda' }; }
}

export async function btPrintText(text: string, queueOnFail = true): Promise<{ ok: boolean; message: string; queued?: boolean }> {
  if (!btChar) {
    if (queueOnFail) {
      const n = enqueuePrintJob(text);
      return { ok: false, queued: true, message: `Printer nahi juda — print queue me rakha gaya (${n} pending)` };
    }
    return { ok: false, message: 'Pehle Settings → Printing me Bluetooth printer jodiye' };
  }
  try {
    const enc = new TextEncoder();
    const bytes = enc.encode(text + '\n\n\n');
    for (let i = 0; i < bytes.length; i += 180) {
      const chunk = bytes.slice(i, i + 180);
      if (btChar.properties.writeWithoutResponse) await btChar.writeValueWithoutResponse(chunk);
      else await btChar.writeValue(chunk);
    }
    return { ok: true, message: 'Print bhej diya ' };
  } catch (e: any) {
    if (queueOnFail) {
      const n = enqueuePrintJob(text);
      return { ok: false, queued: true, message: `Print fail — retry queue me rakha gaya (${n} pending)` };
    }
    return { ok: false, message: e?.message?.slice(0, 160) || 'Print fail — printer paas hai na?' };
  }
}

export async function flushPrintQueue(): Promise<{ printed: number; remaining: number }> {
  const q = readPrintQueue();
  if (!q.length || !btChar) return { printed: 0, remaining: q.length };
  let printed = 0;
  const rest: PrintJob[] = [];
  for (let i = 0; i < q.length; i++) {
    const r = await btPrintText(q[i].text, false);
    if (r.ok) printed++;
    else { rest.push(...q.slice(i)); break; }
  }
  savePrintQueue(rest);
  return { printed, remaining: rest.length };
}

let scaleStop = false;
export async function connectSerialScale(onWeight: (kg: number) => void): Promise<{ ok: boolean; message: string }> {
  if (!serialSupported()) return { ok: false, message: 'Is browser me Serial nahi hai — Chrome desktop/Android (USB) me kholo' };
  try {
    const port = await (navigator as any).serial.requestPort();
    await port.open({ baudRate: 9600 });
    useHardware.getState().set({ scaleReady: true });
    scaleStop = false;
    const reader = port.readable.getReader();
    const dec = new TextDecoder();
    let buf = '';
    (async () => {
      try {
        while (!scaleStop) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value);
          const parts = buf.split(/[\r\n]+/);
          buf = parts.pop() || '';
          for (const line of parts) {
            const m = line.replace(/,/g, '.').match(/(\d+\.\d+|\d+)/);
            if (m) { const kg = parseFloat(m[1]); if (kg >= 0 && kg < 500) { useHardware.getState().set({ scaleWeight: kg }); onWeight(kg); } }
          }
        }
      } catch { /* reader closed */ }
    })();
    return { ok: true, message: 'Tarazu jud gaya — ab wazan khud aayega' };
  } catch (e: any) { return { ok: false, message: e?.message?.slice(0, 160) || 'Tarazu nahi juda' }; }
}
export function disconnectSerialScale() { scaleStop = true; useHardware.getState().set({ scaleReady: false, scaleWeight: null }); }
