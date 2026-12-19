import type { PullRequest, PullRequestState, ReviewState, ReviewStatus } from '@devsync/shared';
import { Badge, type Tone } from '../../components/badge';

export const stateLabels: Record<PullRequestState, string> = {
  open: 'Open',
  merged: 'Merged',
  closed: 'Closed',
};

export const reviewStatusLabels: Record<ReviewStatus, string> = {
  none: 'No decision yet',
  approved: 'Approved',
  changes_requested: 'Changes requested',
};

export const reviewStateLabels: Record<ReviewState, string> = {
  approved: 'approved',
  changes_requested: 'requested changes',
  commented: 'commented',
  dismissed: 'had their review dismissed',
};

const stateTones: Record<PullRequestState, Tone> = {
  open: 'busy',
  merged: 'good',
  closed: 'neutral',
};

export function PullRequestBadges({ pullRequest }: { pullRequest: PullRequest }) {
  const { state, isDraft, reviewStatus } = pullRequest;
  return (
    <span className="flex flex-wrap gap-2">
      <Badge tone={isDraft && state === 'open' ? 'neutral' : stateTones[state]}>
        {isDraft && state === 'open' ? 'Draft' : stateLabels[state]}
      </Badge>
      {state === 'open' && reviewStatus !== 'none' && (
        <Badge tone={reviewStatus === 'approved' ? 'good' : 'bad'}>
          {reviewStatusLabels[reviewStatus]}
        </Badge>
      )}
    </span>
  );
}
