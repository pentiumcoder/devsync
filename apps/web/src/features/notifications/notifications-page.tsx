import type { Notification } from '@devsync/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/button';
import { ErrorNotice } from '../../components/feedback';
import { FilterSelect } from '../../components/filter-select';
import { PagedList } from '../../components/paged-list';
import { TimeAgo } from '../../components/time-ago';
import { errorMessage } from '../../lib/api-client';
import { describeNotification, notificationLink } from './describe-notification';
import { useMarkAllRead, useMarkRead, useNotifications, useUnreadCount } from './notifications-api';

export function NotificationsPage() {
  const [unread, setUnread] = useState('');
  const notifications = useNotifications(unread);
  const { data: unreadCount = 0 } = useUnreadCount();
  const markAllRead = useMarkAllRead();

  return (
    <>
      <h1 className="text-2xl font-semibold">Notifications</h1>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <FilterSelect
          label="Show"
          value={unread}
          onChange={setUnread}
          options={[
            ['', 'All notifications'],
            ['true', 'Unread'],
          ]}
        />
        {unreadCount > 0 && (
          <Button
            variant="secondary"
            disabled={markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            Mark all as read
          </Button>
        )}
      </div>
      {markAllRead.error && (
        <div className="mt-4">
          <ErrorNotice>{errorMessage(markAllRead.error)}</ErrorNotice>
        </div>
      )}
      <div className="mt-6">
        <PagedList
          query={notifications}
          items={(page) => page.notifications}
          loadingLabel="Loading notifications"
          moreLabel="Show older notifications"
          empty={
            unread
              ? 'You have read everything.'
              : 'Nothing yet. You are told about failed runs on main branches. Link your GitHub account to also hear about your own pull requests and reviews.'
          }
        >
          {(notification) => <NotificationRow key={notification.id} notification={notification} />}
        </PagedList>
      </div>
    </>
  );
}

function NotificationRow({ notification }: { notification: Notification }) {
  const markRead = useMarkRead();
  const { isRead, details, createdAt } = notification;
  const text = describeNotification(notification);
  return (
    <li className="flex items-center justify-between gap-4 p-4 sm:px-5">
      <div className="flex min-w-0 gap-3">
        <span
          aria-hidden
          className={`mt-2 size-2 shrink-0 rounded-full ${isRead ? 'bg-transparent' : 'bg-busy'}`}
        />
        <div className="min-w-0">
          <Link
            to={notificationLink(notification)}
            onClick={() => {
              if (!isRead) markRead.mutate(notification.id);
            }}
            className={`break-words underline-offset-4 hover:underline ${isRead ? '' : 'font-semibold'}`}
          >
            {!isRead && <span className="sr-only">Unread:</span>} {text}
          </Link>
          <p className="mt-0.5 text-sm break-words text-muted">
            {details.repositoryName} #{details.number}, <TimeAgo iso={createdAt} />
          </p>
          {markRead.error && (
            <p className="mt-1 text-sm text-down">{errorMessage(markRead.error)}</p>
          )}
        </div>
      </div>
      {!isRead && (
        <Button
          variant="secondary"
          className="shrink-0 text-sm"
          aria-label={`Mark as read: ${text}`}
          disabled={markRead.isPending}
          onClick={() => markRead.mutate(notification.id)}
        >
          Mark as read
        </Button>
      )}
    </li>
  );
}
