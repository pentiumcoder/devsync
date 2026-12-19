import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    /** Used in web addresses. It stays the same when the organization is renamed. */
    slug: { type: String, required: true, unique: true },
    /** Holds made-up sample data. Only the demo seed script sets this. */
    isDemo: { type: Boolean, required: true, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, required: true },
    /** Raised by changes that could remove an admin. See lockMembership. */
    membershipRevision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);

export type OrganizationRecord = InferSchemaType<typeof organizationSchema> & {
  _id: Types.ObjectId;
};
export const OrganizationModel = mongoose.model('Organization', organizationSchema);
