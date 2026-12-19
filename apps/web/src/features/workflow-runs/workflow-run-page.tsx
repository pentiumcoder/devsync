import { workflowRunResponseSchema } from '@devsync/shared';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { Facts } from '../../components/facts';
import { LoadError, LoadingRows } from '../../components/feedback';
import { TimeAgo } from '../../components/time-ago';
import { request } from '../../lib/api-client';
import { formatDateTime } from '../../lib/dates';
import { GitHubLink } from '../github/github-link';
import { useOrganization } from '../organizations/organization-layout';
import { organizationKey } from '../organizations/organizations-api';
import { RunBadge } from './run-outcome';

const REFRESH_MS = 15_000;

export function WorkflowRunPage() {
  const { organization } = useOrganization();
  const { workflowRunId = '' } = useParams();
  const {
    data: run,
    error,
    refetch,
  } = useQuery({
    queryKey: [...organizationKey(organization.id), 'workflow-runs', workflowRunId],
    queryFn: async ({ signal }) =>
      (
        await request(
          workflowRunResponseSchema,
          `/organizations/${organization.id}/workflow-runs/${workflowRunId}`,
          { signal },
        )
      ).workflowRun,
    refetchInterval: REFRESH_MS,
  });

  if (!run) {
    return error ? (
      <LoadError error={error} onRetry={() => void refetch()} />
    ) : (
      <LoadingRows label="Loading workflow run" />
    );
  }

  return (
    <>
      <p className="text-muted">
        {run.repositoryName}, {run.workflowName} #{run.runNumber}
      </p>
      <h1 className="mt-1 text-2xl font-semibold break-words">{run.title}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <RunBadge run={run} />
        <GitHubLink url={run.url}>Open on GitHub for logs</GitHubLink>
      </div>
      <div className="mt-6">
        <Facts
          items={[
            ['Branch', run.branch ?? 'None'],
            ['Commit', <code>{run.commitSha.slice(0, 7)}</code>],
            ['Started by', run.actorLogin ?? 'Unknown'],
            ['Trigger', run.event.replaceAll('_', ' ')],
            ['Attempt', run.attempt],
            ['Started', formatDateTime(run.startedAt)],
            ['Last change on GitHub', formatDateTime(run.updatedAt)],
          ]}
        />
      </div>
      <p className="mt-6 text-sm text-muted">
        {organization.isDemo ? 'Sample data' : 'From GitHub'}, last updated{' '}
        <TimeAgo iso={run.lastSyncedAt} />.
      </p>
    </>
  );
}
