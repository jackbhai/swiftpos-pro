import { Link } from 'react-router-dom';
import { useLive, openOrders } from '@/store/live';
import { useCloud } from '@/store/cloud';
import { isCloudConnected } from '@/lib/cloud/status';
import { cx } from '@/lib/format';
import { useT } from '@/lib/i18n';

const TONE: Record<string, string> = {
  new: 'border-line bg-surface2 text-ink2',
  preparing: 'border-warn/40 bg-warn/10 text-warn',
  ready: 'border-ok/40 bg-ok/10 text-ok',
  packed: 'border-brand/40 bg-brand/10 text-brand',
};
const LABEL: Record<string, string> = {
  new: 'Naya', preparing: 'Ban raha', ready: 'Taiyaar', packed: 'Pack',
};

/** Billing screen ke upar aaj ke live orders ki chhoti patti —
 *  status kitchen/TV se wapas yahi badalta hai. DB na ho to gayab. */
export default function LiveChips() {
  const tt = useT();
  const provider = useCloud((c) => c.cfg.provider);
  const enabled = useCloud((c) => c.enabled);
  const connected = useCloud((c) => c.connected);
  const orders = useLive((s) => s.orders);
  if (!isCloudConnected({ provider, enabled, connected })) return null;
  const open = openOrders(orders).slice(-8).reverse();
  if (!open.length) return null;
  return (
    <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
      <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-widest text-ink3">{tt('Live')}</span>
      {open.map((o) => (
        <Link key={o.id} to="/live/board"
          className={cx('shrink-0 rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold', TONE[o.status])}>
          {o.orderNo} · {tt(LABEL[o.status] || o.status)}
        </Link>
      ))}
    </div>
  );
}
