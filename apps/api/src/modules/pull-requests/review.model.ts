import { reviewStateSchema } from '@devsync/shared';
import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const { ObjectId } = mongoose.Schema.Types;

const reviewSchema = new mongoose.Schema({
  /** Kept as well as the pull request, to delete a repository's data in one step. */
  repositoryId: { type: ObjectId, required: true, index: true },
  pullRequestId: { type: ObjectId, required: true },
  githubId: { type: Number, required: true },
  reviewerLogin: { type: String, required: true },
  state: { type: String, enum: reviewStateSchema.options, required: true },
  submittedAt: { type: Date, required: true },
});
reviewSchema.index({ pullRequestId: 1, githubId: 1 }, { unique: true });

export type ReviewRecord = InferSchemaType<typeof reviewSchema> & { _id: Types.ObjectId };
export const ReviewModel = mongoose.model('Review', reviewSchema);
