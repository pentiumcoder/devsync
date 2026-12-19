import { expect, it } from 'vitest';
import { formatDate, formatTimeAgo } from './dates';

const now = Date.parse('2026-06-30T12:00:00Z');

it.each([
  ['2026-06-30T11:59:30Z', 'just now'],
  ['2026-06-30T12:00:30Z', 'just now'],
  ['2026-06-30T11:01:00Z', '59 minutes ago'],
  ['2026-06-30T09:30:00Z', '2 hours ago'],
  ['2026-06-29T11:00:00Z', 'yesterday'],
  ['2026-06-20T12:00:00Z', '10 days ago'],
])('describes %s as %s', (iso, expected) => {
  expect(formatTimeAgo(iso, now)).toBe(expected);
});

it('uses the date for older times', () => {
  const iso = '2026-01-02T12:00:00Z';
  expect(formatTimeAgo(iso, now)).toBe(formatDate(iso));
});
