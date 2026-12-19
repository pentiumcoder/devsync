import type { GitHubClient } from '../github/github-client.js';
import { GitHubInstallationModel } from '../github/github-installation.model.js';
import { markSyncFailed, syncInstallation, syncRepository } from '../github/sync.service.js';
import { RepositoryModel } from '../repositories/repository.model.js';
import { markDeliveryFailed, processDelivery } from '../webhooks/process-delivery.js';
import { WebhookDeliveryModel } from '../webhooks/webhook-delivery.model.js';
import type { JobQueue } from './job-queue.js';
import type { JobHandlers } from './job-worker.js';

const LOST_DELIVERY_AGE_MS = 2 * 60 * 1000;
const LOST_SYNC_AGE_MS = 15 * 60 * 1000;
const RECOVERY_BATCH = 200;

export function createJobHandlers(github: GitHubClient | null, jobs: JobQueue): JobHandlers {
  return {
    run: async (job) => {
      switch (job.name) {
        case 'sync-installation':
          if (github) await syncInstallation(github, job.installationId);
          return;
        case 'sync-repository':
          if (github) await syncRepository(github, job.repositoryId);
          return;
        case 'process-delivery':
          return processDelivery(job.deliveryId, jobs);
        case 'recover-lost-work':
          return recoverLostWork(jobs);
        case 'refresh-everything':
          return refreshEverything(jobs);
      }
    },
    onGaveUp: async (job) => {
      if (job.name === 'process-delivery') await markDeliveryFailed(job.deliveryId);
      if (job.name === 'sync-repository') await markSyncFailed(job.repositoryId, 'unavailable');
    },
  };
}

/** Queueing something twice is harmless, because jobs with the same ID are merged. */
export async function recoverLostWork(jobs: JobQueue, now = Date.now()): Promise<void> {
  const deliveries = await WebhookDeliveryModel.find({
    status: 'received',
    receivedAt: { $lt: new Date(now - LOST_DELIVERY_AGE_MS) },
  })
    .sort({ receivedAt: 1 })
    .limit(RECOVERY_BATCH)
    .select('_id')
    .lean();
  for (const { _id } of deliveries) {
    await jobs.enqueue({ name: 'process-delivery', deliveryId: _id.toString() });
  }

  const installations = await GitHubInstallationModel.find({
    status: 'active',
    repositoriesSyncedAt: { $exists: false },
  }).lean();
  for (const { installationId } of installations) {
    await jobs.enqueue({ name: 'sync-installation', installationId });
  }

  const repositories = await RepositoryModel.find({
    syncState: { $in: ['queued', 'syncing'] },
    updatedAt: { $lt: new Date(now - LOST_SYNC_AGE_MS) },
  })
    .limit(RECOVERY_BATCH)
    .select('_id')
    .lean();
  for (const { _id } of repositories) {
    await jobs.enqueue({ name: 'sync-repository', repositoryId: _id.toString() });
  }
}

async function refreshEverything(jobs: JobQueue): Promise<void> {
  const installations = await GitHubInstallationModel.find({ status: { $ne: 'suspended' } }).lean();
  for (const { installationId } of installations) {
    await jobs.enqueue({ name: 'sync-installation', installationId });
    const repositories = await RepositoryModel.find({ installationId, isTracked: true })
      .select('_id')
      .lean();
    for (const { _id } of repositories) {
      await jobs.enqueue({ name: 'sync-repository', repositoryId: _id.toString() });
    }
  }
}
