import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const userSchema = new mongoose.Schema(
  {
    displayName: { type: String, required: true },
    /** Always stored trimmed and in lower case, so the unique index ignores case. */
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    /** Proved by signing in to GitHub. Decides which private repositories are visible. */
    githubUserId: Number,
    githubLogin: String,
  },
  { timestamps: true },
);
// One GitHub account belongs to at most one user. Users without one are not indexed.
userSchema.index(
  { githubUserId: 1 },
  { unique: true, partialFilterExpression: { githubUserId: { $type: 'number' } } },
);

export type UserRecord = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export const UserModel = mongoose.model('User', userSchema);
