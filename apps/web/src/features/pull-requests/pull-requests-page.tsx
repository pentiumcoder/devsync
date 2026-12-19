import { pullRequestPageSchema, type PullRequestPage } from '@devsync/shared';
import { useState } from 'react';
import { Button } from '../../components/button';
import { FilterSelect } from '../../components/filter-select';
import { PagedList } from '../../components/paged-list';
import { useFilters } from '../../lib/use-filters';
import { usePages } from '../../lib/use-pages';
import { useOrganization } from '../organizations/organization-layout';
import { organizationKey } from '../organizations/organizations-api';
import { RepositoryFilter } from '../repositories/repository-filter';
import { reviewStatusLabels, stateLabels } from './pull-request-labels';
import { PullRequestRow } from './pull-request-row';

const REFRESH_MS = 60_000;

export function PullRequestsPage() {
  const { organization } = useOrganization();
  const { filters, setFilter, clear, isFiltered } = useFilters([
    'state',
    'review',
    'repository',
    'author',
  ]);
  const pullRequests = usePages<PullRequestPage>({
    queryKey: [...organizationKey(organization.id), 'pull-requests'],
    path: `/organizations/${organization.id}/pull-requests`,
    schema: pullRequestPageSchema,
    filters: {
      state: filters.state,
      review: filters.review,
      repositoryId: filters.repository,
      author: filters.author,
    },
    refreshEvery: REFRESH_MS,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Pull requests</h1>
      <div className="mt-5 flex flex-wrap items-end gap-4">
        <FilterSelect
          label="State"
          value={filters.state}
          onChange={(value) => setFilter('state', value)}
          options={[['', 'Any state'], ...Object.entries(stateLabels)]}
        />
        <FilterSelect
          label="Review"
          value={filters.review}
          onChange={(value) => setFilter('review', value)}
          options={[['', 'Any review'], ...Object.entries(reviewStatusLabels)]}
        />
        <RepositoryFilter
          value={filters.repository}
          onChange={(value) => setFilter('repository', value)}
        />
        <AuthorFilter
          key={filters.author}
          value={filters.author}
          onChange={(value) => setFilter('author', value)}
        />
        {isFiltered && (
          <Button variant="secondary" onClick={clear}>
            Clear filters
          </Button>
        )}
      </div>
      <div className="mt-6">
        <PagedList
          query={pullRequests}
          items={(page) => page.pullRequests}
          loadingLabel="Loading pull requests"
          moreLabel="Show more pull requests"
          empty={
            isFiltered
              ? 'No pull requests match these filters.'
              : 'No pull requests yet. They appear once a repository is tracked and synced.'
          }
        >
          {(pullRequest) => <PullRequestRow key={pullRequest.id} pullRequest={pullRequest} />}
        </PagedList>
      </div>
    </>
  );
}

/** Applies when pressing Enter or leaving the field, not on every letter. */
function AuthorFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  const apply = () => {
    if (draft.trim() !== value) onChange(draft.trim());
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Author</span>
        <input
          value={draft}
          onChange={({ target }) => setDraft(target.value)}
          onBlur={apply}
          placeholder="GitHub username"
          autoCapitalize="none"
          spellCheck={false}
          className="w-44 rounded-md border border-field bg-surface px-2 py-1.5 text-base"
        />
      </label>
    </form>
  );
}
