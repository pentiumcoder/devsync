import { syncErrorSchema, syncStateSchema } from '@devsync/shared';
import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const repositorySchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, required: true },
    /** Missing for sample data, which does not come from GitHub. */
    installationId: { type: Number, index: true },
    githubId: { type: Number, required: true },
    owner: { type: String, required: true },
    name: { type: String, required: true },
    fullName: { type: String, required: true },
    description: String,
    url: { type: String, required: true },
    defaultBranch: { type: String, required: true },
    isPrivate: { type: Boolean, required: true },
    isArchived: { type: Boolean, required: true, default: false },
    isTracked: { type: Boolean, required: true, default: false },
    syncState: { type: String, enum: syncStateSchema.options, required: true, default: 'idle' },
    syncError: { type: String, enum: syncErrorSchema.options },
    lastSyncedAt: Date,
  },
  { timestamps: true },
);
repositorySchema.index({ organizationId: 1, githubId: 1 }, { unique: true });
// Supports the alphabetical list.
repositorySchema.index({ organizationId: 1, fullName: 1, _id: 1 });
// Supports finding syncs that never finished.
repositorySchema.index({ syncState: 1, updatedAt: 1 });

export type RepositoryRecord = InferSchemaType<typeof repositorySchema> & { _id: Types.ObjectId };
export const RepositoryModel = mongoose.model('Repository', repositorySchema);
