import { can } from '@devsync/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Badge } from '../../components/badge';
import { Button } from '../../components/button';
import { Facts } from '../../components/facts';
import { ErrorNotice, LoadError, LoadingRows } from '../../components/feedback';
import { GitHubLink } from '../github/github-link';
import { errorMessage } from '../../lib/api-client';
import { useOrganization } from '../organizations/organization-layout';
import { isBusy, useRepository, useSyncRepository, useTrackRepository } from './repositories-api';
import { StopTrackingDialog } from './stop-tracking-dialog';
import { syncErrorMessages, SyncStatus } from './sync-status';

export function RepositoryPage() {
  const { organization } = useOrganization();
  const { repositoryId = '' } = useParams();
  const { data: repository, error, refetch } = useRepository(organization.id, repositoryId);
  const sync = useSyncRepository(organization.id);
  const track = useTrackRepository(organization.id);
  const [isStopping, setIsStopping] = useState(false);

  if (!repository) {
    return error ? (
      <LoadError error={error} onRetry={() => void refetch()} />
    ) : (
      <LoadingRows label="Loading repository" />
    );
  }

  const canManage = can(organization.role, 'repositories:manage') && !organization.isDemo;
  const actionError = sync.error ?? track.error;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold break-all">{repository.fullName}</h1>
          {repository.description && <p className="mt-1 text-muted">{repository.description}</p>}
        </div>
        {canManage && (
          <div className="flex gap-3">
            {repository.isTracked ? (
              <>
                <Button
                  variant="secondary"
                  disabled={sync.isPending || isBusy(repository)}
                  onClick={() => sync.mutate(repository.id)}
                >
                  Sync now
                </Button>
                <Button variant="quiet" onClick={() => setIsStopping(true)}>
                  Stop tracking
                </Button>
              </>
            ) : (
              <Button
                disabled={track.isPending}
                onClick={() => track.mutate({ id: repository.id, isTracked: true })}
              >
                Track this repository
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="mt-6 space-y-5">
        {repository.syncError && (
          <ErrorNotice>{syncErrorMessages[repository.syncError]}</ErrorNotice>
        )}
        {actionError && <ErrorNotice>{errorMessage(actionError)}</ErrorNotice>}
        <Facts
          items={[
            ['Status', <SyncStatus repository={repository} />],
            ['Visibility', repository.isPrivate ? 'Private' : 'Public'],
            ['Default branch', repository.defaultBranch],
            ['Archived', repository.isArchived ? <Badge tone="neutral">Archived</Badge> : 'No'],
          ]}
        />
        {repository.isTracked && (
          <p className="flex flex-wrap gap-x-6 gap-y-2">
            <Link
              to={`/o/${organization.slug}/pull-requests?repository=${repository.id}`}
              className="font-medium underline underline-offset-4"
            >
              Pull requests
            </Link>
            <Link
              to={`/o/${organization.slug}/workflow-runs?repository=${repository.id}`}
              className="font-medium underline underline-offset-4"
            >
              Workflow runs
            </Link>
            <GitHubLink url={repository.url}>Open on GitHub</GitHubLink>
          </p>
        )}
      </div>
      {isStopping && (
        <StopTrackingDialog repository={repository} onClose={() => setIsStopping(false)} />
      )}
    </>
  );
}
