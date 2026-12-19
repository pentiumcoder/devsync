import {
  reviewStateSchema,
  type NotificationDetails,
  type NotificationType,
} from '@devsync/shared';
import type { Types } from 'mongoose';
import { UserModel } from '../auth/user.model.js';
import type { GhReview, GhWorkflowRun } from '../github/github-schemas.js';
import { MembershipModel } from '../organizations/membership.model.js';
import type { PullRequestRecord } from '../pull-requests/pull-request.model.js';
import { RepositoryCollaboratorModel } from '../repositories/repository-collaborator.model.js';
import type { RepositoryRecord } from '../repositories/repository.model.js';
import { toOutcome } from '../workflow-runs/workflow-run-store.js';
import type { WorkflowRunRecord } from '../workflow-runs/workflow-run.model.js';
import { NotificationModel } from './notification.model.js';

interface GitHubAccount {
  id: number;
  login: string;
}

interface Message {
  type: NotificationType;
  eventKey: string;
  details: NotificationDetails;
}

/** Tells someone that their review was requested. */
export async function notifyReviewRequested(
  repository: RepositoryRecord,
  pullRequest: PullRequestRecord,
  request: { reviewer: GitHubAccount; sender: GitHubAccount | undefined; requestedAt: Date },
): Promise<void> {
  const { reviewer, sender, requestedAt } = request;
  if (sender?.id === reviewer.id) return;
  await send(repository, [reviewer.id], {
    type: 'review_requested',
    // Asking again later is a new request.
    eventKey: `review-requested:${pullRequest.githubId}:${requestedAt.getTime()}`,
    details: pullRequestDetails(repository, pullRequest, sender),
  });
}

/** Tells the author that their pull request was reviewed. */
export async function notifyReviewed(
  repository: RepositoryRecord,
  pullRequest: PullRequestRecord,
  review: GhReview,
): Promise<void> {
  const { authorGithubId } = pullRequest;
  if (authorGithubId == null || review.user?.id === authorGithubId) return;
  const reviewState = reviewStateSchema.safeParse(review.state).data;
  await send(repository, [authorGithubId], {
    type: 'pull_request_reviewed',
    eventKey: `reviewed:${review.id}`,
    details: {
      ...pullRequestDetails(repository, pullRequest, review.user),
      ...(reviewState && { reviewState }),
    },
  });
}

/** Tells the author that someone else merged their pull request. */
export async function notifyMerged(
  repository: RepositoryRecord,
  pullRequest: PullRequestRecord,
  mergedBy: GitHubAccount | undefined,
): Promise<void> {
  const { authorGithubId } = pullRequest;
  if (authorGithubId == null || mergedBy?.id === authorGithubId) return;
  await send(repository, [authorGithubId], {
    type: 'pull_request_merged',
    eventKey: `merged:${pullRequest.githubId}`,
    details: pullRequestDetails(repository, pullRequest, mergedBy),
  });
}

/**
 * A failure on the default branch affects everyone, so all members who can see the
 * repository are told. Elsewhere, only the person who started the run is.
 */
export async function notifyWorkflowFailed(
  repository: RepositoryRecord,
  run: WorkflowRunRecord,
  event: GhWorkflowRun,
): Promise<void> {
  if (toOutcome(event.status, event.conclusion) !== 'failed') return;
  const isDefaultBranch = event.head_branch === repository.defaultBranch;
  const recipients = isDefaultBranch ? 'everyone' : event.actor ? [event.actor.id] : [];
  await send(repository, recipients, {
    type: 'workflow_failed',
    eventKey: `workflow-failed:${event.id}:${event.run_attempt}`,
    details: {
      repositoryName: repository.fullName,
      title: run.workflowName,
      targetId: run._id.toString(),
      number: run.runNumber,
      actorLogin: event.actor?.login ?? null,
      ...(event.head_branch && { branch: event.head_branch }),
    },
  });
}

function pullRequestDetails(
  repository: RepositoryRecord,
  pullRequest: PullRequestRecord,
  actor: GitHubAccount | null | undefined,
): NotificationDetails {
  return {
    repositoryName: repository.fullName,
    title: pullRequest.title,
    targetId: pullRequest._id.toString(),
    number: pullRequest.number,
    actorLogin: actor?.login ?? null,
  };
}

/** The unique key makes a repeated event harmless: the notification is already there. */
async function send(
  repository: RepositoryRecord,
  recipients: number[] | 'everyone',
  { type, eventKey, details }: Message,
): Promise<void> {
  const { organizationId, _id: repositoryId } = repository;
  const userIds = await findRecipients(repository, recipients);
  await NotificationModel.bulkWrite(
    userIds.map((userId) => ({
      updateOne: {
        filter: { userId, eventKey },
        update: { $setOnInsert: { organizationId, repositoryId, type, details } },
        upsert: true,
      },
    })),
  );
}

/** Members of the organization who can see the repository, limited to certain GitHub accounts. */
async function findRecipients(
  repository: RepositoryRecord,
  recipients: number[] | 'everyone',
): Promise<Types.ObjectId[]> {
  let githubIds = recipients;
  if (repository.isPrivate) {
    githubIds = await RepositoryCollaboratorModel.distinct('githubUserId', {
      repositoryId: repository._id,
      ...(recipients !== 'everyone' && { githubUserId: { $in: recipients } }),
    });
  }
  const memberIds = await MembershipModel.distinct('userId', {
    organizationId: repository.organizationId,
  });
  if (githubIds === 'everyone') return memberIds;
  const users = await UserModel.find({
    _id: { $in: memberIds },
    githubUserId: { $in: githubIds },
  })
    .select('_id')
    .lean();
  return users.map((user) => user._id);
}
