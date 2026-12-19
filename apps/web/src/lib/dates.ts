const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const relativeFormat = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const formatDate = (iso: string): string => dateFormat.format(new Date(iso));
export const formatDateTime = (iso: string): string => dateTimeFormat.format(new Date(iso));

/** Gives "5 minutes ago" and the like, and a plain date after 30 days. */
export function formatTimeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < MINUTE) return 'just now';
  if (seconds < HOUR) return relativeFormat.format(-Math.floor(seconds / MINUTE), 'minute');
  if (seconds < DAY) return relativeFormat.format(-Math.floor(seconds / HOUR), 'hour');
  if (seconds < 30 * DAY) return relativeFormat.format(-Math.floor(seconds / DAY), 'day');
  return formatDate(iso);
}
