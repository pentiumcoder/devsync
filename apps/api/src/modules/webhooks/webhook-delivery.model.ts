import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const RETENTION_SECONDS = 30 * 24 * 60 * 60;

const webhookDeliverySchema = new mongoose.Schema(
  {
    /** GitHub's ID for the delivery. Sending it again uses the same one. */
    deliveryId: { type: String, required: true, unique: true },
    eventType: { type: String, required: true },
    installationId: Number,
    /** The parts of the event that DevSync needs, in its own format. */
    event: mongoose.Schema.Types.Mixed,
    status: {
      type: String,
      enum: ['received', 'processed', 'ignored', 'failed'],
      required: true,
    },
    attempts: { type: Number, required: true, default: 0 },
    /** A short code. Never a message from GitHub, which could hold private content. */
    error: String,
    receivedAt: { type: Date, required: true },
    processedAt: Date,
  },
  { timestamps: true },
);
webhookDeliverySchema.index({ receivedAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });
webhookDeliverySchema.index({ status: 1, receivedAt: 1 });
webhookDeliverySchema.index({ installationId: 1, status: 1, _id: -1 });

export type WebhookDeliveryRecord = InferSchemaType<typeof webhookDeliverySchema> & {
  _id: Types.ObjectId;
};
export const WebhookDeliveryModel = mongoose.model('WebhookDelivery', webhookDeliverySchema);
