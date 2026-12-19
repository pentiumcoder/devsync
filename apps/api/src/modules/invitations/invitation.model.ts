import { roleSchema } from '@devsync/shared';
import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const { ObjectId } = mongoose.Schema.Types;

/** Holds open invitations only. Accepted and revoked ones are deleted; the audit log keeps them. */
const invitationSchema = new mongoose.Schema(
  {
    organizationId: { type: ObjectId, required: true },
    email: { type: String, required: true },
    role: { type: String, enum: roleSchema.options, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
invitationSchema.index({ organizationId: 1, email: 1 }, { unique: true });
invitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type InvitationRecord = InferSchemaType<typeof invitationSchema> & { _id: Types.ObjectId };
export const InvitationModel = mongoose.model('Invitation', invitationSchema);
