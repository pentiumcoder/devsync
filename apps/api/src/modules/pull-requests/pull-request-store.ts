import { reviewStateSchema } from '@devsync/shared';
import type { Types } from 'mongoose';
import { isDuplicateKeyError } from '../../infrastructure/mongoose.js';
import type { GhPullRequest, GhReview } from '../github/github-schemas.js';
import { PullRequestModel, type PullRequestRecord } from './pull-request.model.js';
import { summarizeReviews } from './review-status.js';
import { ReviewModel } from './review.model.js';

const EXCERPT_LENGTH = 1000;
/** GitHub shows deleted accounts under this name. */
const DELETED_ACCOUNT = 'ghost';

function toFields(pullRequest: GhPullRequest) {
  return {
    number: pullRequest.number,
    title: pullRequest.title,
    bodyExcerpt: (pullRequest.body ?? '').slice(0, EXCERPT_LENGTH),
    url: pullRequest.html_url,
    state: pullRequest.merged_at ? ('merged' as const) : pullRequest.state,
    isDraft: pullRequest.draft,
    authorLogin: pullRequest.user?.login ?? DELETED_ACCOUNT,
    authorGithubId: pullRequest.user?.id,
    baseRef: pullRequest.base.ref,
    headRef: pullRequest.head.ref,
    requestedReviewers: (pullRequest.requested_reviewers ?? []).map((reviewer) => reviewer.login),
    githubCreatedAt: pullRequest.created_at,
    githubUpdatedAt: pullRequest.updated_at,
    mergedAt: pullRequest.merged_at ?? null,
    closedAt: pullRequest.closed_at ?? null,
    lastSyncedAt: new Date(),
  };
}

/** Saves a version of a pull request, unless a newer one is already stored. */
export async function savePullRequest(
  repositoryId: Types.ObjectId,
  pullRequest: GhPullRequest,
): Promise<PullRequestRecord> {
  const identity = { repositoryId, githubId: pullRequest.id };
  try {
    return await PullRequestModel.findOneAndUpdate(
      { ...identity, githubUpdatedAt: { $lte: pullRequest.updated_at } },
      { $set: toFields(pullRequest) },
      { upsert: true, returnDocument: 'after' },
    ).lean();
  } catch (error) {
    // A newer version did not match the filter, so this became an insert and collided with it.
    if (!isDuplicateKeyError(error)) throw error;
    return PullRequestModel.findOne(identity).orFail().lean();
  }
}

export async function saveReview(
  pullRequest: Pick<PullRequestRecord, '_id' | 'repositoryId'>,
  review: GhReview,
): Promise<void> {
  const state = reviewStateSchema.safeParse(review.state);
  // Reviews that have not been submitted yet are private to their author.
  if (!state.success || !review.submitted_at) return;

  const identity = { pullRequestId: pullRequest._id, githubId: review.id };
  try {
    await ReviewModel.updateOne(
      // Dismissal is final, so an older event must not undo it.
      { ...identity, ...(state.data !== 'dismissed' && { state: { $ne: 'dismissed' } }) },
      {
        $set: {
          repositoryId: pullRequest.repositoryId,
          reviewerLogin: review.user?.login ?? DELETED_ACCOUNT,
          state: state.data,
          submittedAt: review.submitted_at,
        },
      },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
  }
}

export async function updateReviewStatus(pullRequestId: Types.ObjectId): Promise<void> {
  const reviews = await ReviewModel.find({ pullRequestId }).lean();
  await PullRequestModel.updateOne(
    { _id: pullRequestId },
    { reviewStatus: summarizeReviews(reviews) },
  );
}
