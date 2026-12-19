import type {
  PullRequest,
  PullRequestDetail,
  PullRequestPage,
  PullRequestQuery,
} from '@devsync/shared';
import type { Types } from 'mongoose';
import { notFound } from '../../http/errors.js';
import { afterCursor, toSortedPage } from '../../http/keyset.js';
import type { TenantContext } from '../organizations/tenant.middleware.js';
import {
  repositoryFilter,
  trackedRepositoryNames,
  type RepositoryNames,
} from '../repositories/repository-access.js';
import { PullRequestModel, type PullRequestRecord } from './pull-request.model.js';
import { ReviewModel } from './review.model.js';

const MAX_REVIEWS_SHOWN = 200;

export function toPullRequest(record: PullRequestRecord, names: RepositoryNames): PullRequest {
  const repositoryId = record.repositoryId.toString();
  return {
    id: record._id.toString(),
    repositoryId,
    repositoryName: names.get(repositoryId) ?? '',
    number: record.number,
    title: record.title,
    url: record.url,
    state: record.state,
    isDraft: record.isDraft,
    reviewStatus: record.reviewStatus,
    authorLogin: record.authorLogin,
    createdAt: record.githubCreatedAt.toISOString(),
    updatedAt: record.githubUpdatedAt.toISOString(),
  };
}

export async function listPullRequests(
  { actor, organization }: TenantContext,
  { repositoryId, state, review, author, cursor, limit }: PullRequestQuery,
): Promise<PullRequestPage> {
  const names = await trackedRepositoryNames(actor, organization._id);
  const search = PullRequestModel.find({
    ...repositoryFilter(names, repositoryId),
    ...(state && { state }),
    ...(review && { reviewStatus: review }),
    ...(author && { authorLogin: author }),
    ...afterCursor('githubUpdatedAt', 'newest', cursor),
  })
    .sort({ githubUpdatedAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();
  // GitHub names ignore case. Only set when needed, because it prevents using the indexes.
  if (author) search.collation({ locale: 'en', strength: 2 });
  const records = await search;
  const { items, nextCursor } = toSortedPage(records, limit, (item) => item.githubUpdatedAt);
  return { pullRequests: items.map((item) => toPullRequest(item, names)), nextCursor };
}

export async function getPullRequest(
  { actor, organization }: TenantContext,
  pullRequestId: Types.ObjectId,
): Promise<PullRequestDetail> {
  const names = await trackedRepositoryNames(actor, organization._id);
  const record = await PullRequestModel.findOne({
    _id: pullRequestId,
    ...repositoryFilter(names),
  }).lean();
  if (!record) throw notFound();

  const reviews = await ReviewModel.find({ pullRequestId })
    .sort({ submittedAt: 1, _id: 1 })
    .limit(MAX_REVIEWS_SHOWN)
    .lean();
  return {
    ...toPullRequest(record, names),
    bodyExcerpt: record.bodyExcerpt,
    baseRef: record.baseRef,
    headRef: record.headRef,
    requestedReviewers: record.requestedReviewers,
    mergedAt: record.mergedAt?.toISOString() ?? null,
    closedAt: record.closedAt?.toISOString() ?? null,
    lastSyncedAt: record.lastSyncedAt.toISOString(),
    reviews: reviews.map((review) => ({
      id: review._id.toString(),
      reviewerLogin: review.reviewerLogin,
      state: review.state,
      submittedAt: review.submittedAt.toISOString(),
    })),
  };
}
