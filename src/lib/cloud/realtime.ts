/** Supabase Realtime — Phoenix channels protocol over a raw WebSocket.
 * Koi SDK nahi: join `realtime:public:swiftpos_sync`, postgres_changes
 * suno, har badlaav par row ka `data` nikalo. Socket fail ho jaye to
 * caller polling par gir jata hai (engine dekhta hai). */
import { normalizeSbUrl, type CloudConfig } from './providers';

export interface RealtimeSub { close: () => void }

export function subscribeSupabaseTable(
  cfg: CloudConfig,
  table: string,
  onRow: (row: any) => void,
  onState: (state: 'joined' | 'error' | 'closed') => void,
): RealtimeSub {
  const base = normalizeSbUrl(cfg.url || '') || (cfg.url || '').replace(/\/$/, '');
  const wsUrl = base.replace(/^http/, 'ws') +
    `/realtime/v1/websocket?apikey=${encodeURIComponent(cfg.anonKey || '')}&vsn=1.0.0`;
  let ws: WebSocket | null = null;
  let ref = 0;
  let joinRef = '';
  let heartbeat: any = null;
  let closed = false;

  try {
    ws = new WebSocket(wsUrl);
  } catch {
    onState('error');
    return { close: () => { /* noop */ } };
  }

  const send = (msg: any) => { try { ws?.send(JSON.stringify(msg)); } catch { /* socket gaya */ } };

  const clearHb = () => { if (heartbeat) { clearInterval(heartbeat); heartbeat = null; } };

  ws.onopen = () => {
    ref++;
    joinRef = String(ref);
    const tok = cfg.token || cfg.anonKey || '';
    const isJwt = tok.split('.').length === 3;
    send({
      topic: 'realtime:public:swiftpos_sync', event: 'phx_join', ref: joinRef, join_ref: joinRef,
      payload: {
        config: {
          broadcast: { ack: false, self: false },
          presence: { key: '' },
          postgres_changes: [{ event: '*', schema: 'public', table: 'swiftpos_sync', filter: `table_name=eq.${table}` }],
        },
        ...(isJwt ? { access_token: tok } : {}),
      },
    });
    clearHb();
    heartbeat = setInterval(() => send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) }), 25_000);
  };

  ws.onmessage = (ev) => {
    let m: any;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.event === 'phx_reply' && m.ref === joinRef && m.payload?.status === 'ok') onState('joined');
    if (m.event === 'phx_reply' && m.payload?.status === 'error') onState('error');
    if (m.event === 'postgres_changes') {
      const rec = m.payload?.data?.record;
      if (rec?.data) onRow(rec.data);
    }
  };
  ws.onerror = () => { clearHb(); onState('error'); };
  ws.onclose = () => { clearHb(); if (!closed) onState('closed'); };

  return {
    close: () => {
      closed = true;
      clearHb();
      try { ws?.close(); } catch { /* ignore */ }
    },
  };
}
