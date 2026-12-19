import { auditActionSchema, roleSchema } from '@devsync/shared';
import mongoose from '../../infrastructure/mongoose.js';

const { ObjectId } = mongoose.Schema.Types;

const auditLogSchema = new mongoose.Schema(
  {
    organizationId: { type: ObjectId, required: true },
    actorId: { type: ObjectId, required: true },
    /** Names are copied so that old entries still make sense after a rename. */
    actorName: { type: String, required: true },
    action: { type: String, enum: auditActionSchema.options, required: true },
    details: {
      _id: false,
      type: {
        subject: String,
        role: { type: String, enum: roleSchema.options },
        previousRole: { type: String, enum: roleSchema.options },
        previousName: String,
      },
      default: {},
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.index({ organizationId: 1, _id: -1 });

export const AuditLogModel = mongoose.model('AuditLog', auditLogSchema);
