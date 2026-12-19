import { can, dashboardSchema, type Dashboard } from '@devsync/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ErrorNotice, LoadError, LoadingRows } from '../../components/feedback';
import { TimeAgo } from '../../components/time-ago';
import { request } from '../../lib/api-client';
import { useOrganization } from '../organizations/organization-layout';
import { organizationKey } from '../organizations/organizations-api';
import { PullRequestRow } from '../pull-requests/pull-request-row';
import { WorkflowRunRow } from '../workflow-runs/workflow-run-row';

const REFRESH_MS = 30_000;

export function OverviewPage() {
  const { organization } = useOrganization();
  const {
    data: dashboard,
    error,
    refetch,
  } = useQuery({
    queryKey: [...organizationKey(organization.id), 'dashboard'],
    queryFn: ({ signal }) =>
      request(dashboardSchema, `/organizations/${organization.id}/dashboard`, { signal }),
    refetchInterval: REFRESH_MS,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Overview</h1>
      <div className="mt-6">
        {!dashboard ? (
          error ? (
            <LoadError error={error} onRetry={() => void refetch()} />
          ) : (
            <LoadingRows label="Loading overview" />
          )
        ) : dashboard.trackedRepositories === 0 ? (
          <GettingStarted />
        ) : (
          <Figures dashboard={dashboard} />
        )}
      </div>
    </>
  );
}

function GettingStarted() {
  const { organization } = useOrganization();
  if (!can(organization.role, 'repositories:manage')) {
    return (
      <p className="max-w-xl text-muted">
        There is nothing to show you yet. Either no repositories are tracked, or they are private
        and you need to{' '}
        <Link to="/account" className="text-ink underline underline-offset-4">
          link your GitHub account
        </Link>
        .
      </p>
    );
  }
  const isAdmin = can(organization.role, 'integrations:manage');
  return (
    <div className="max-w-xl rounded-lg border border-line bg-surface p-6">
      <h2 className="text-lg font-semibold">Bring in your repositories</h2>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        <li>
          {isAdmin ? (
            <Link
              to={`/o/${organization.slug}/github`}
              className="font-medium underline underline-offset-4"
            >
              Connect GitHub
            </Link>
          ) : (
            'Ask an admin to connect GitHub'
          )}
        </li>
        <li>
          <Link
            to={`/o/${organization.slug}/repositories`}
            className="font-medium underline underline-offset-4"
          >
            Choose which repositories to track
          </Link>
        </li>
        <li>
          <Link
            to={`/o/${organization.slug}/members`}
            className="font-medium underline underline-offset-4"
          >
            {isAdmin ? 'Invite your team' : 'See who is on your team'}
          </Link>
        </li>
      </ol>
    </div>
  );
}

function Figures({ dashboard }: { dashboard: Dashboard }) {
  const { organization } = useOrganization();
  const base = `/o/${organization.slug}`;
  const { succeeded, failed } = dashboard.recentRuns;
  const finished = succeeded + failed;

  return (
    <>
      {dashboard.failedSyncs > 0 && (
        <div className="mb-6">
          <ErrorNotice>
            {dashboard.failedSyncs === 1
              ? '1 repository could not be synced, so these figures may be out of date.'
              : `${dashboard.failedSyncs} repositories could not be synced, so these figures may be out of date.`}{' '}
            <Link to={`${base}/repositories`} className="font-medium underline underline-offset-4">
              See repositories
            </Link>
          </ErrorNotice>
        </div>
      )}
      <dl className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
        <Figure
          label="Open pull requests"
          value={dashboard.openPullRequests}
          to={`${base}/pull-requests?state=open`}
          note={`Across ${dashboard.trackedRepositories} tracked ${dashboard.trackedRepositories === 1 ? 'repository' : 'repositories'}`}
        />
        <Figure
          label="Waiting for a review decision"
          value={dashboard.awaitingReview}
          to={`${base}/pull-requests?state=open&review=none`}
          note="Open and not a draft, with no approval or request for changes"
        />
        <Figure
          label="Successful runs, last 7 days"
          value={finished > 0 ? `${Math.round((succeeded / finished) * 100)}%` : 'None yet'}
          to={`${base}/workflow-runs`}
          note={
            finished > 0
              ? `${succeeded} of ${finished} runs. Cancelled and skipped runs are not counted`
              : 'No run has passed or failed in the last 7 days'
          }
        />
      </dl>

      <Section title="Latest open pull requests" to={`${base}/pull-requests?state=open`}>
        {dashboard.latestPullRequests.length > 0 ? (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {dashboard.latestPullRequests.map((pullRequest) => (
              <PullRequestRow key={pullRequest.id} pullRequest={pullRequest} />
            ))}
          </ul>
        ) : (
          <p className="text-muted">No pull requests are open.</p>
        )}
      </Section>
      <Section title="Latest failed runs" to={`${base}/workflow-runs?outcome=failed`}>
        {dashboard.latestFailedRuns.length > 0 ? (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {dashboard.latestFailedRuns.map((run) => (
              <WorkflowRunRow key={run.id} run={run} />
            ))}
          </ul>
        ) : (
          <p className="text-muted">No runs have failed.</p>
        )}
      </Section>

      {dashboard.oldestSyncAt && (
        <p className="mt-8 text-sm text-muted">
          {organization.isDemo
            ? 'Sample data, created'
            : 'Copied from GitHub. Every repository was synced'}{' '}
          <TimeAgo iso={dashboard.oldestSyncAt} />
          {!organization.isDemo && ' or later'}.
        </p>
      )}
    </>
  );
}

function Figure({
  label,
  value,
  note,
  to,
}: {
  label: string;
  value: ReactNode;
  note: string;
  to: string;
}) {
  return (
    <div className="flex flex-col bg-surface p-5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1">
        <Link
          to={to}
          className="text-3xl font-semibold tabular-nums underline-offset-4 hover:underline"
        >
          {value}
        </Link>
        <p className="mt-1 text-sm text-muted">{note}</p>
      </dd>
    </div>
  );
}

function Section({ title, to, children }: { title: string; to: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Link to={to} aria-label={`See all: ${title}`} className="underline underline-offset-4">
          See all
        </Link>
      </div>
      {children}
    </section>
  );
}
