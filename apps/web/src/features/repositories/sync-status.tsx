import type { Repository, SyncError } from '@devsync/shared';
import { Badge } from '../../components/badge';
import { TimeAgo } from '../../components/time-ago';

export const syncErrorMessages: Record<SyncError, string> = {
  rate_limited: 'GitHub’s request limit was reached. The sync continues by itself later.',
  access_denied: 'GitHub refused access. An admin can check the app’s access on GitHub.',
  unavailable: 'GitHub could not be reached. DevSync tries again every hour.',
};

export function SyncStatus({ repository }: { repository: Repository }) {
  if (!repository.isTracked) return <Badge tone="neutral">Not tracked</Badge>;
  switch (repository.syncState) {
    case 'queued':
    case 'syncing':
      return <Badge tone="busy">Syncing…</Badge>;
    case 'failed':
      return <Badge tone="bad">Sync failed</Badge>;
    default:
      return repository.lastSyncedAt ? (
        <span className="text-sm text-muted">
          Synced <TimeAgo iso={repository.lastSyncedAt} />
        </span>
      ) : null;
  }
}
