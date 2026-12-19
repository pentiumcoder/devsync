import { roleSchema } from '@devsync/shared';
import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const { ObjectId } = mongoose.Schema.Types;

const membershipSchema = new mongoose.Schema(
  {
    organizationId: { type: ObjectId, required: true },
    userId: { type: ObjectId, required: true, index: true },
    role: { type: String, enum: roleSchema.options, required: true },
  },
  { timestamps: true },
);
membershipSchema.index({ organizationId: 1, userId: 1 }, { unique: true });
// Supports listing an organization's members in joining order.
membershipSchema.index({ organizationId: 1, _id: 1 });

export type MembershipRecord = InferSchemaType<typeof membershipSchema> & { _id: Types.ObjectId };
export const MembershipModel = mongoose.model('Membership', membershipSchema);
