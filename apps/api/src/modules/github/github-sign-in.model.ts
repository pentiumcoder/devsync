import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const { ObjectId } = mongoose.Schema.Types;

/** A trip to GitHub and back, started by one user and only usable by that user. */
const githubSignInSchema = new mongoose.Schema(
  {
    /** Returned by GitHub, to show that the trip was started here. */
    state: { type: String, required: true, unique: true },
    userId: { type: ObjectId, required: true },
    /** Set when connecting an organization, and missing when linking an account. */
    organizationId: ObjectId,
    /** What GitHub said the user may connect. Missing until they return. */
    installations: {
      type: [
        {
          _id: false,
          installationId: { type: Number, required: true },
          accountLogin: { type: String, required: true },
          accountType: { type: String, required: true },
        },
      ],
      default: undefined,
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
githubSignInSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type GitHubSignInRecord = InferSchemaType<typeof githubSignInSchema> & {
  _id: Types.ObjectId;
};
export const GitHubSignInModel = mongoose.model('GitHubSignIn', githubSignInSchema);
