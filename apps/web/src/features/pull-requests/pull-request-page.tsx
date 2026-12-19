import { pullRequestResponseSchema } from '@devsync/shared';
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
import { PullRequestBadges, reviewStateLabels, reviewStatusLabels } from './pull-request-labels';

const REFRESH_MS = 60_000;

export function PullRequestPage() {
  const { organization } = useOrganization();
  const { pullRequestId = '' } = useParams();
  const {
    data: pullRequest,
    error,
    refetch,
  } = useQuery({
    queryKey: [...organizationKey(organization.id), 'pull-requests', pullRequestId],
    queryFn: async ({ signal }) =>
      (
        await request(
          pullRequestResponseSchema,
          `/organizations/${organization.id}/pull-requests/${pullRequestId}`,
          { signal },
        )
      ).pullRequest,
    refetchInterval: REFRESH_MS,
  });

  if (!pullRequest) {
    return error ? (
      <LoadError error={error} onRetry={() => void refetch()} />
    ) : (
      <LoadingRows label="Loading pull request" />
    );
  }

  const ended = pullRequest.mergedAt ?? pullRequest.closedAt;
  return (
    <>
      <p className="text-muted">
        {pullRequest.repositoryName} #{pullRequest.number}
      </p>
      <h1 className="mt-1 text-2xl font-semibold break-words">{pullRequest.title}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <PullRequestBadges pullRequest={pullRequest} />
        <GitHubLink url={pullRequest.url}>Open on GitHub</GitHubLink>
      </div>

      <div className="mt-6">
        <Facts
          items={[
            ['Author', pullRequest.authorLogin],
            ['Branches', `${pullRequest.headRef} into ${pullRequest.baseRef}`],
            ['Review status', reviewStatusLabels[pullRequest.reviewStatus]],
            [
              'Waiting for review from',
              pullRequest.requestedReviewers.length > 0
                ? pullRequest.requestedReviewers.join(', ')
                : 'Nobody',
            ],
            ['Opened', formatDateTime(pullRequest.createdAt)],
            ended
              ? [pullRequest.mergedAt ? 'Merged' : 'Closed', formatDateTime(ended)]
              : ['Last activity', formatDateTime(pullRequest.updatedAt)],
          ]}
        />
      </div>

      <h2 className="mt-10 text-lg font-semibold">Description</h2>
      <p className="mt-2 max-w-3xl break-words whitespace-pre-wrap">
        {pullRequest.bodyExcerpt || <span className="text-muted">No description.</span>}
      </p>

      <h2 className="mt-10 text-lg font-semibold">Reviews</h2>
      {pullRequest.reviews.length > 0 ? (
        <ol className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
          {pullRequest.reviews.map((review) => (
            <li key={review.id} className="flex flex-wrap justify-between gap-x-6 p-4 sm:px-5">
              <span>
                <span className="font-medium">{review.reviewerLogin}</span>{' '}
                {reviewStateLabels[review.state]}
              </span>
              <span className="text-sm text-muted">
                <TimeAgo iso={review.submittedAt} />
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-muted">Nobody has reviewed this yet.</p>
      )}
      <p className="mt-6 text-sm text-muted">
        {organization.isDemo ? 'Sample data' : 'From GitHub'}, last updated{' '}
        <TimeAgo iso={pullRequest.lastSyncedAt} />.
      </p>
    </>
  );
}
