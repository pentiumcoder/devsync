import { z } from 'zod';
import { idSchema, sortedPageQuerySchema } from './pagination.js';

export const pullRequestStateSchema = z.enum(['open', 'merged', 'closed']);

/**
 * Worked out from each reviewer's latest approval or request for changes.
 * Any outstanding request for changes outweighs approvals.
 */
export const reviewStatusSchema = z.enum(['none', 'approved', 'changes_requested']);
export const reviewStateSchema = z.enum([
  'approved',
  'changes_requested',
  'commented',
  'dismissed',
]);

export const pullRequestSchema = z.object({
  id: z.string(),
  repositoryId: z.string(),
  repositoryName: z.string(),
  number: z.number(),
  title: z.string(),
  url: z.string(),
  state: pullRequestStateSchema,
  isDraft: z.boolean(),
  reviewStatus: reviewStatusSchema,
  authorLogin: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const reviewSchema = z.object({
  id: z.string(),
  reviewerLogin: z.string(),
  state: reviewStateSchema,
  submittedAt: z.iso.datetime(),
});
export const pullRequestDetailSchema = pullRequestSchema.extend({
  /** The start of the description, as plain text. */
  bodyExcerpt: z.string(),
  baseRef: z.string(),
  headRef: z.string(),
  requestedReviewers: z.array(z.string()),
  mergedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  lastSyncedAt: z.iso.datetime(),
  reviews: z.array(reviewSchema),
});

export const pullRequestResponseSchema = z.object({ pullRequest: pullRequestDetailSchema });
export const pullRequestPageSchema = z.object({
  pullRequests: z.array(pullRequestSchema),
  nextCursor: z.string().nullable(),
});
export const pullRequestQuerySchema = sortedPageQuerySchema.extend({
  repositoryId: idSchema.optional(),
  state: pullRequestStateSchema.optional(),
  review: reviewStatusSchema.optional(),
  author: z.string().trim().min(1).max(100).optional(),
});

export type PullRequestState = z.infer<typeof pullRequestStateSchema>;
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;
export type ReviewState = z.infer<typeof reviewStateSchema>;
export type PullRequest = z.infer<typeof pullRequestSchema>;
export type PullRequestDetail = z.infer<typeof pullRequestDetailSchema>;
export type PullRequestPage = z.infer<typeof pullRequestPageSchema>;
export type PullRequestQuery = z.infer<typeof pullRequestQuerySchema>;
