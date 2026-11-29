/** Supabase Realtime — Phoenix channels protocol over a raw WebSocket.
 *  Koi SDK nahi: join `realtime:public:swiftpos_sync`, postgres_changes
 *  suno, har badlaav par row ka `data` nikalo. Socket fail ho jaye to
 *  caller polling par gir jata hai (engine dekhta hai). */
import type { CloudConfig } from './providers';

export interface RealtimeSub { close: () => void }

export function subscribeSupabaseTable(
  cfg: CloudConfig,
  table: string,
  onRow: (row: any) => void,
  onState: (state: 'joined' | 'error' | 'closed') => void,
): RealtimeSub {
  const base = (cfg.url || '').replace(/\/$/, '');
  const wsUrl = base.replace(/^http/, 'ws') +
    `/realtime/v1/websocket?apikey=${encodeURIComponent(cfg.anonKey || '')}&vsn=1.0.0`;
  let ws: WebSocket | null = null;
  let ref = 0;
  let heartbeat: any = null;
  let closed = false;

  try {
    ws = new WebSocket(wsUrl);
  } catch {
    onState('error');
    return { close: () => { /* noop */ } };
  }

  const send = (msg: any) => { try { ws?.send(JSON.stringify(msg)); } catch { /* socket gaya */ } };

  ws.onopen = () => {
    ref++;
    send({
      topic: 'realtime:public:swiftpos_sync', event: 'phx_join', ref: String(ref), join_ref: String(ref),
      payload: {
        config: {
          broadcast: { ack: false, self: false },
          presence: { key: '' },
          postgres_changes: [{ event: '*', schema: 'public', table: 'swiftpos_sync', filter: `table_name=eq.${table}` }],
        },
        access_token: cfg.token || cfg.anonKey || '',
      },
    });
    heartbeat = setInterval(() => send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) }), 25_000);
  };

  ws.onmessage = (ev) => {
    let m: any;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.event === 'phx_reply' && m.payload?.status === 'ok') onState('joined');
    if (m.event === 'phx_reply' && m.payload?.status === 'error') onState('error');
    if (m.event === 'postgres_changes') {
      const rec = m.payload?.data?.record;
      if (rec?.data) onRow(rec.data);
    }
  };
  ws.onerror = () => onState('error');
  ws.onclose = () => { if (!closed) onState('closed'); };

  return {
    close: () => {
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      try { ws?.close(); } catch { /* ignore */ }
    },
  };
}
