import type { Notification } from '@devsync/shared';

export function describeNotification({ type, details }: Notification): string {
  const actor = details.actorLogin ?? 'Someone';
  switch (type) {
    case 'review_requested':
      return `${actor} asked for your review of ${details.title}`;
    case 'pull_request_reviewed':
      switch (details.reviewState) {
        case 'approved':
          return `${actor} approved ${details.title}`;
        case 'changes_requested':
          return `${actor} requested changes to ${details.title}`;
        default:
          return `${actor} commented on ${details.title}`;
      }
    case 'pull_request_merged':
      return `${actor} merged ${details.title}`;
    case 'workflow_failed':
      return `${details.title} failed${details.branch ? ` on ${details.branch}` : ''}`;
  }
}

export function notificationLink({ type, organizationSlug, details }: Notification): string {
  const page = type === 'workflow_failed' ? 'workflow-runs' : 'pull-requests';
  return `/o/${organizationSlug}/${page}/${details.targetId}`;
}
