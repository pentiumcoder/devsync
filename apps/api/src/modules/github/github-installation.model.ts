import { githubConnectionSchema } from '@devsync/shared';
import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const { ObjectId } = mongoose.Schema.Types;

const githubInstallationSchema = new mongoose.Schema(
  {
    organizationId: { type: ObjectId, required: true, index: true },
    /** Unique, so that each incoming event belongs to exactly one organization. */
    installationId: { type: Number, required: true, unique: true },
    accountLogin: { type: String, required: true },
    accountType: { type: String, required: true },
    status: {
      type: String,
      enum: githubConnectionSchema.shape.status.options,
      required: true,
      default: 'active',
    },
    /** Missing until the list of repositories has been read for the first time. */
    repositoriesSyncedAt: Date,
  },
  { timestamps: true },
);

export type GitHubInstallationRecord = InferSchemaType<typeof githubInstallationSchema> & {
  _id: Types.ObjectId;
};
export const GitHubInstallationModel = mongoose.model(
  'GitHubInstallation',
  githubInstallationSchema,
);
