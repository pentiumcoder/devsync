import { workflowRunPageSchema, type WorkflowRunPage } from '@devsync/shared';
import { Button } from '../../components/button';
import { FilterSelect } from '../../components/filter-select';
import { PagedList } from '../../components/paged-list';
import { useFilters } from '../../lib/use-filters';
import { usePages } from '../../lib/use-pages';
import { useOrganization } from '../organizations/organization-layout';
import { organizationKey } from '../organizations/organizations-api';
import { RepositoryFilter } from '../repositories/repository-filter';
import { outcomeLabels } from './run-outcome';
import { WorkflowRunRow } from './workflow-run-row';

const REFRESH_MS = 30_000;

export function WorkflowRunsPage() {
  const { organization } = useOrganization();
  const { filters, setFilter, clear, isFiltered } = useFilters(['outcome', 'repository']);
  const runs = usePages<WorkflowRunPage>({
    queryKey: [...organizationKey(organization.id), 'workflow-runs'],
    path: `/organizations/${organization.id}/workflow-runs`,
    schema: workflowRunPageSchema,
    filters: { outcome: filters.outcome, repositoryId: filters.repository },
    refreshEvery: REFRESH_MS,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Workflow runs</h1>
      <div className="mt-5 flex flex-wrap items-end gap-4">
        <FilterSelect
          label="Result"
          value={filters.outcome}
          onChange={(value) => setFilter('outcome', value)}
          options={[['', 'Any result'], ...Object.entries(outcomeLabels)]}
        />
        <RepositoryFilter
          value={filters.repository}
          onChange={(value) => setFilter('repository', value)}
        />
        {isFiltered && (
          <Button variant="secondary" onClick={clear}>
            Clear filters
          </Button>
        )}
      </div>
      <div className="mt-6">
        <PagedList
          query={runs}
          items={(page) => page.workflowRuns}
          loadingLabel="Loading workflow runs"
          moreLabel="Show older runs"
          empty={
            isFiltered
              ? 'No workflow runs match these filters.'
              : 'No workflow runs yet. They appear when GitHub Actions runs in a tracked repository.'
          }
        >
          {(run) => <WorkflowRunRow key={run.id} run={run} />}
        </PagedList>
      </div>
    </>
  );
}
