import { Link } from 'react-router';
import { useUnreadCount } from './notifications-api';

export function NotificationsLink() {
  const { data: count = 0 } = useUnreadCount();
  return (
    <Link
      to="/notifications"
      aria-label={count > 0 ? `Notifications, ${count} unread` : undefined}
      className="flex items-center gap-1.5 rounded-sm underline-offset-4 hover:underline focus-visible:outline-white"
    >
      Notifications
      {count > 0 && (
        <span className="rounded-full bg-white px-1.5 text-sm font-semibold text-brand tabular-nums">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
