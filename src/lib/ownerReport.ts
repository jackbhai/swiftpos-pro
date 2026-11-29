/**
 * Phase G6 — Owner Daily Report. Day-close par (ya Dashboard se kabhi
 * bhi) ek saaf report banti hai — jo channels jude hain (WhatsApp /
 * Telegram / ntfy / Discord / Slack / Email / Webhook) un par khud
 * jaati hai; preview hamesha app me milti hai.
 */
import { db } from '@/db/db';
import type { Sale } from '@/db/types';
import { unlockedNow, toggleOn } from '@/lib/integrations';
import { telegramSend, ntfySend, discordSend, slackSend, emailSend, waSendText, webhookSend } from '@/lib/integrationsActions';
import { useSettings } from '@/store/settings';

export interface OwnerReport { dateLabel: string; text: string; totalSales: number; bills: number; profit: number; expenses: number; dues: number; lowStock: number }

const dayRange = (ts: number) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return { from: d.getTime(), to: d.getTime() + 86400000 }; };
const rs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export function composeReportText(input: { shopName: string; dateLabel: string; totalSales: number; bills: number; profit: number; expenses: number; dues: number; lowStock: number; top: { name: string; qty: number }[] }): string {
  const lines = [
    `📊 ${input.shopName} — Daily Report (${input.dateLabel})`,
    `🧾 Bills: ${input.bills} · Kul bikri: ${rs(input.totalSales)}`,
    `💰 Andaz munafa: ${rs(input.profit)} · Kharcha: ${rs(input.expenses)}`,
    `📒 Khata udhaar baki: ${rs(input.dues)}`,
    `⚠️ Kam stock items: ${input.lowStock}`,
  ];
  if (input.top.length) lines.push(`🏆 Sabse zyada bike: ${input.top.map((t) => `${t.name} ×${t.qty}`).join(', ')}`);
  lines.push('— SwiftPOS Pro');
  return lines.join('\n');
}

export async function buildOwnerReport(forTs = Date.now()): Promise<OwnerReport> {
  const s = useSettings.getState();
  const { from, to } = dayRange(forTs);
  const [sales, expenses, customers, products] = await Promise.all([db.sales.toArray(), db.expenses.toArray(), db.customers.toArray(), db.products.toArray()]);
  const daySales = (sales as Sale[]).filter((x) => x.ts >= from && x.ts < to && x.status !== 'void' && x.status !== 'refunded');
  const totalSales = daySales.reduce((t, x) => t + x.total, 0);
  const profit = daySales.reduce((t, x) => t + (x.profit || 0), 0);
  const exp = expenses.filter((x: any) => x.ts >= from && x.ts < to).reduce((t: number, x: any) => t + (x.amount || 0), 0);
  const dues = customers.reduce((t: number, c: any) => t + Math.max(0, c.balance || 0), 0);
  const lowStock = products.filter((p: any) => p.trackStock !== false && (p.stock ?? 0) <= (p.lowStock ?? 0) && (p.stock ?? 0) >= 0).length;
  const qtyByName = new Map<string, number>();
  for (const sale of daySales) for (const l of sale.lines as any[]) qtyByName.set(l.name, (qtyByName.get(l.name) || 0) + (l.qty || 0));
  const top = [...qtyByName.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, qty]) => ({ name, qty }));
  const dateLabel = new Date(forTs).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const text = composeReportText({ shopName: s.shopName, dateLabel, totalSales, bills: daySales.length, profit, expenses: exp, dues, lowStock, top });
  return { dateLabel, text, totalSales, bills: daySales.length, profit, expenses: exp, dues, lowStock };
}

/** Jo channels jude + unke report toggles on hain, un sab par bhejo. */
export async function sendOwnerReport(report?: OwnerReport): Promise<string[]> {
  const r = report ?? (await buildOwnerReport());
  const s = useSettings.getState();
  const sent: string[] = [];
  if (toggleOn('telegram', 'alertDayClose', true)) { const x = await telegramSend(r.text); if (x.ok) sent.push('Telegram'); }
  if (toggleOn('ntfy', 'alertDayClose', true)) { const x = await ntfySend(r.text, `${s.shopName} — Daily Report`); if (x.ok) sent.push('ntfy'); }
  if (toggleOn('discord', 'alertDayClose', true)) { const x = await discordSend(r.text); if (x.ok) sent.push('Discord'); }
  if (toggleOn('slack', 'alertDayClose', true)) { const x = await slackSend(r.text); if (x.ok) sent.push('Slack'); }
  if (toggleOn('webhook', 'evDayClose', true)) { const x = await webhookSend('dayclose', { text: r.text, totalSales: r.totalSales, bills: r.bills }); if (x.ok) sent.push('Webhook'); }
  if (toggleOn('email', 'reportEmail', true) && s.email) { const x = await emailSend(s.email, `${s.shopName} — Daily Report (${r.dateLabel})`, r.text); if (x.ok) sent.push('Email'); }
  if (unlockedNow('whatsapp') && s.phone) { const x = await waSendText(s.phone, r.text); if (x.ok) sent.push('WhatsApp'); }
  return sent;
}
