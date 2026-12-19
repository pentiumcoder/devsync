import { can, type Repository } from '@devsync/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '../../components/badge';
import { Button } from '../../components/button';
import { ErrorNotice, SuccessNotice } from '../../components/feedback';
import { FilterSelect } from '../../components/filter-select';
import { PagedList } from '../../components/paged-list';
import { errorMessage } from '../../lib/api-client';
import { useOrganization } from '../organizations/organization-layout';
import { useRepositories, useSyncRepositoryList, useTrackRepository } from './repositories-api';
import { StopTrackingDialog } from './stop-tracking-dialog';
import { SyncStatus } from './sync-status';

export function RepositoriesPage() {
  const { organization } = useOrganization();
  const canManage = can(organization.role, 'repositories:manage') && !organization.isDemo;
  const [tracked, setTracked] = useState('');
  const repositories = useRepositories(organization.id, canManage ? tracked : 'true');
  const syncList = useSyncRepositoryList(organization.id);

  return (
    <>
      <h1 className="text-2xl font-semibold">Repositories</h1>
      <p className="mt-1 max-w-2xl text-muted">
        {canManage
          ? 'DevSync copies pull requests and workflow runs from the repositories you track.'
          : 'Private repositories only appear if you can read them on GitHub.'}
      </p>
      {canManage && (
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <FilterSelect
            label="Show"
            value={tracked}
            onChange={setTracked}
            options={[
              ['', 'All repositories'],
              ['true', 'Tracked'],
              ['false', 'Not tracked'],
            ]}
          />
          <Button
            variant="secondary"
            disabled={syncList.isPending}
            onClick={() => syncList.mutate()}
          >
            Check GitHub for changes
          </Button>
        </div>
      )}
      {syncList.isSuccess && (
        <div className="mt-4">
          <SuccessNotice>Checking GitHub. The list updates in a moment.</SuccessNotice>
        </div>
      )}
      {syncList.error && (
        <div className="mt-4">
          <ErrorNotice>{errorMessage(syncList.error)}</ErrorNotice>
        </div>
      )}
      <div className="mt-6">
        <PagedList
          query={repositories}
          items={(page) => page.repositories}
          loadingLabel="Loading repositories"
          moreLabel="Show more repositories"
          empty={<EmptyRepositories canManage={canManage} isFiltered={tracked !== ''} />}
        >
          {(repository) => (
            <RepositoryRow key={repository.id} repository={repository} canManage={canManage} />
          )}
        </PagedList>
      </div>
    </>
  );
}

function EmptyRepositories({ canManage, isFiltered }: { canManage: boolean; isFiltered: boolean }) {
  const { organization } = useOrganization();
  if (isFiltered) return <p>No repositories match.</p>;
  if (can(organization.role, 'integrations:manage')) {
    return (
      <p>
        No repositories yet. If you have just connected GitHub, they appear here within a minute.
        Otherwise,{' '}
        <Link to="../github" relative="path" className="text-ink underline underline-offset-4">
          connect GitHub
        </Link>{' '}
        first.
      </p>
    );
  }
  return (
    <p>
      {canManage
        ? 'No repositories yet. An admin needs to connect GitHub first.'
        : 'There are no tracked repositories that you can see. For private ones, link your GitHub account on your account page.'}
    </p>
  );
}

function RepositoryRow({ repository, canManage }: { repository: Repository; canManage: boolean }) {
  const { organization } = useOrganization();
  const track = useTrackRepository(organization.id);
  const [isStopping, setIsStopping] = useState(false);

  return (
    <li className="p-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <Link
              to={repository.id}
              className="font-medium break-all underline-offset-4 hover:underline"
            >
              {repository.fullName}
            </Link>
            {repository.isPrivate && <Badge tone="neutral">Private</Badge>}
            {repository.isArchived && <Badge tone="neutral">Archived</Badge>}
          </p>
          {repository.description && (
            <p className="mt-0.5 text-sm break-words text-muted">{repository.description}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SyncStatus repository={repository} />
          {canManage &&
            (repository.isTracked ? (
              <Button
                variant="quiet"
                aria-label={`Stop tracking ${repository.fullName}`}
                onClick={() => setIsStopping(true)}
              >
                Stop tracking
              </Button>
            ) : (
              <Button
                variant="secondary"
                aria-label={`Track ${repository.fullName}`}
                disabled={track.isPending}
                onClick={() => track.mutate({ id: repository.id, isTracked: true })}
              >
                Track
              </Button>
            ))}
        </div>
      </div>
      {track.error && (
        <div className="mt-3">
          <ErrorNotice>{errorMessage(track.error)}</ErrorNotice>
        </div>
      )}
      {isStopping && (
        <StopTrackingDialog repository={repository} onClose={() => setIsStopping(false)} />
      )}
    </li>
  );
}
