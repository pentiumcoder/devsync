import { formatDateTime, formatTimeAgo } from '../lib/dates';

/** Shows "2 hours ago", with the exact time when hovering. */
export function TimeAgo({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={formatDateTime(iso)}>
      {formatTimeAgo(iso)}
    </time>
  );
}
