import { pullRequestStateSchema, reviewStatusSchema } from '@devsync/shared';
import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const pullRequestSchema = new mongoose.Schema(
  {
    repositoryId: { type: mongoose.Schema.Types.ObjectId, required: true },
    githubId: { type: Number, required: true },
    number: { type: Number, required: true },
    title: { type: String, required: true },
    bodyExcerpt: { type: String, default: '' },
    url: { type: String, required: true },
    state: { type: String, enum: pullRequestStateSchema.options, required: true },
    isDraft: { type: Boolean, required: true },
    authorLogin: { type: String, required: true },
    authorGithubId: Number,
    baseRef: { type: String, required: true },
    headRef: { type: String, required: true },
    /** GitHub allows 15 at most. */
    requestedReviewers: { type: [String], required: true },
    reviewStatus: {
      type: String,
      enum: reviewStatusSchema.options,
      required: true,
      default: 'none',
    },
    githubCreatedAt: { type: Date, required: true },
    /** Decides which version is newer, because events can arrive out of order. */
    githubUpdatedAt: { type: Date, required: true },
    mergedAt: Date,
    closedAt: Date,
    /** The githubUpdatedAt for which reviews were last read. */
    reviewsReadFor: Date,
    lastSyncedAt: { type: Date, required: true },
  },
  { timestamps: true },
);
pullRequestSchema.index({ repositoryId: 1, githubId: 1 }, { unique: true });
pullRequestSchema.index({ repositoryId: 1, githubUpdatedAt: -1, _id: -1 });
pullRequestSchema.index({ repositoryId: 1, state: 1, githubUpdatedAt: -1, _id: -1 });

export type PullRequestRecord = InferSchemaType<typeof pullRequestSchema> & { _id: Types.ObjectId };
export const PullRequestModel = mongoose.model('PullRequest', pullRequestSchema);
