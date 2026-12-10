import { memo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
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
          <li key={n.id}>
            <Link to={n.collection === 'lt_sessions' ? `/sessions/${n.item}` : `/measures/${n.item}`}><strong>{n.subject}</strong><br />{n.message}</Link>
            <button className="link" onClick={() => onRead(n.id)}>Dismiss</button>
          </li>
        ))}
      </ul>
    </details>
  );
});
