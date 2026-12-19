import type { PullRequest } from '@devsync/shared';
import { Link } from 'react-router';
import { TimeAgo } from '../../components/time-ago';
import { useOrganization } from '../organizations/organization-layout';
import { PullRequestBadges } from './pull-request-labels';

export function PullRequestRow({ pullRequest }: { pullRequest: PullRequest }) {
  const { organization } = useOrganization();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4 sm:px-5">
      <div className="min-w-0">
        <Link
          to={`/o/${organization.slug}/pull-requests/${pullRequest.id}`}
          className="font-medium break-words underline-offset-4 hover:underline"
        >
          {pullRequest.title}
        </Link>
        <p className="mt-0.5 text-sm break-words text-muted">
          {pullRequest.repositoryName} #{pullRequest.number} by {pullRequest.authorLogin}, updated{' '}
          <TimeAgo iso={pullRequest.updatedAt} />
        </p>
      </div>
      <PullRequestBadges pullRequest={pullRequest} />
    </li>
  );
}
