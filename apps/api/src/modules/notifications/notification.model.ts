import { notificationTypeSchema, reviewStateSchema } from '@devsync/shared';
import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const RETENTION_SECONDS = 90 * 24 * 60 * 60;
const { ObjectId } = mongoose.Schema.Types;

const notificationSchema = new mongoose.Schema(
  {
    organizationId: { type: ObjectId, required: true },
    repositoryId: { type: ObjectId, required: true, index: true },
    userId: { type: ObjectId, required: true },
    type: { type: String, enum: notificationTypeSchema.options, required: true },
    /** Identifies what happened, so that a repeated event does not notify twice. */
    eventKey: { type: String, required: true },
    details: {
      type: new mongoose.Schema(
        {
          repositoryName: { type: String, required: true },
          title: { type: String, required: true },
          targetId: { type: String, required: true },
          number: { type: Number, required: true },
          actorLogin: String,
          reviewState: { type: String, enum: reviewStateSchema.options },
          branch: String,
        },
        { _id: false },
      ),
      required: true,
    },
    readAt: Date,
  },
  { timestamps: true },
);
notificationSchema.index({ userId: 1, eventKey: 1 }, { unique: true });
notificationSchema.index({ userId: 1, readAt: 1, _id: -1 });
notificationSchema.index({ userId: 1, _id: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });

export type NotificationRecord = InferSchemaType<typeof notificationSchema> & {
  _id: Types.ObjectId;
};
export const NotificationModel = mongoose.model('Notification', notificationSchema);
