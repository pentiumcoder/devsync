import type { FailedDeliveryPage, PageQuery } from '@devsync/shared';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { AppError, notFound } from '../../http/errors.js';
import { toPage } from '../../http/pagination.js';
import { isDuplicateKeyError } from '../../infrastructure/mongoose.js';
import { GitHubInstallationModel } from '../github/github-installation.model.js';
import type { JobQueue } from '../jobs/job-queue.js';
import type { TenantContext } from '../organizations/tenant.middleware.js';
import { WebhookDeliveryModel, type WebhookDeliveryRecord } from './webhook-delivery.model.js';
import { isSupportedEvent, pickEventFields } from './webhook-event.js';

interface IncomingDelivery {
  deliveryId: string;
  eventType: string;
  body: Buffer;
}

type ReceiptStatus = WebhookDeliveryRecord['status'] | 'duplicate';

const installationIdSchema = z.object({ installation: z.object({ id: z.number() }) });

/**
 * Stores the event before answering GitHub, so that it cannot be lost afterwards.
 * The work itself happens in a background job.
 */
export async function receiveDelivery(
  { deliveryId, eventType, body }: IncomingDelivery,
  jobs: JobQueue,
): Promise<ReceiptStatus> {
  const delivery = {
    deliveryId,
    eventType,
    receivedAt: new Date(),
    ...readPayload(eventType, body),
  };
  let record;
  try {
    record = await WebhookDeliveryModel.create(delivery);
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    // Someone may press "Redeliver" on GitHub to try a failed event again.
    record = await WebhookDeliveryModel.findOneAndUpdate(
      { deliveryId, status: 'failed' },
      { $set: { ...delivery, attempts: 0 }, $unset: { error: 1 } },
      { returnDocument: 'after' },
    );
    if (!record) return 'duplicate';
  }
  if (record.status === 'received') {
    await jobs.enqueue({ name: 'process-delivery', deliveryId: record._id.toString() });
  }
  return record.status;
}

function readPayload(
  eventType: string,
  body: Buffer,
): Pick<WebhookDeliveryRecord, 'status' | 'installationId' | 'error'> & { event?: unknown } {
  if (!isSupportedEvent(eventType)) return { status: 'ignored' };
  let payload: unknown;
  try {
    payload = JSON.parse(body.toString('utf8'));
    const event = pickEventFields(eventType, payload);
    const { installation } = installationIdSchema.parse(payload);
    return { status: 'received', installationId: installation.id, event };
  } catch {
    const installationId = installationIdSchema.safeParse(payload).data?.installation.id;
    return {
      status: 'failed',
      error: 'invalid_payload',
      ...(installationId !== undefined && { installationId }),
    };
  }
}

async function installationIds({ organization }: TenantContext): Promise<number[]> {
  const installations = await GitHubInstallationModel.find({
    organizationId: organization._id,
  }).lean();
  return installations.map((installation) => installation.installationId);
}

export async function listFailedDeliveries(
  tenant: TenantContext,
  { cursor, limit }: PageQuery,
): Promise<FailedDeliveryPage> {
  const records = await WebhookDeliveryModel.find({
    installationId: { $in: await installationIds(tenant) },
    status: 'failed',
    ...(cursor && { _id: { $lt: cursor } }),
  })
    .sort({ _id: -1 })
    .limit(limit + 1)
    .lean();
  const { items, nextCursor } = toPage(records, limit);
  return {
    deliveries: items.map((record) => ({
      id: record._id.toString(),
      deliveryId: record.deliveryId,
      eventType: record.eventType,
      receivedAt: record.receivedAt.toISOString(),
      attempts: record.attempts,
      error: record.error ?? 'unknown',
      canRetry: record.event !== undefined,
    })),
    nextCursor,
  };
}

/** Safe to repeat, because processing an event twice has the same result as once. */
export async function retryDelivery(
  tenant: TenantContext,
  id: Types.ObjectId,
  jobs: JobQueue,
): Promise<void> {
  const filter = { _id: id, installationId: { $in: await installationIds(tenant) } };
  const delivery = await WebhookDeliveryModel.findOne({ ...filter, status: 'failed' }).lean();
  if (!delivery) throw notFound();
  if (delivery.event === undefined) {
    throw new AppError(409, 'CANNOT_RETRY', 'DevSync could not read this event.');
  }
  await WebhookDeliveryModel.updateOne(
    { ...filter, status: 'failed' },
    { $set: { status: 'received', attempts: 0 }, $unset: { error: 1 } },
  );
  await jobs.enqueue({ name: 'process-delivery', deliveryId: id.toString() });
}
