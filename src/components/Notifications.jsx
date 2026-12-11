import { memo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { useMarkRead, useNotifications } from '../api/hooks';

export default memo(function Notifications() {
  const { data = [] } = useNotifications(); // re-fetches every 90s (POLL_MS)
  const read = useMarkRead();
  const onRead = useCallback((id) => read.mutate(id), [read]);
  return (
    <details className="bell">
      <summary aria-label={`Notifications, ${data.length} unread`}><Bell size={18} />{data.length > 0 && <b className="dot">{data.length}</b>}</summary>
      <ul className="menu" aria-live="polite">
        {data.length === 0 && <li className="muted">No new notifications</li>}
        {data.map((n) => (
          <li className="notification-item" key={n.id}>
            <Link className="notification-link" to={n.collection === 'lt_sessions' ? `/sessions/${n.item}` : `/measures/${n.item}`}><strong>{n.subject}</strong><br />{n.message}</Link>
            <button
              type="button"
              className="notification-dismiss"
              aria-label={`Dismiss notification: ${n.subject}`}
              title="Dismiss notification"
              disabled={read.isPending}
              onClick={() => onRead(n.id)}
            ><X size={15} /><span>Dismiss</span></button>
          </li>
        ))}
      </ul>
    </details>
  );
});
