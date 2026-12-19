import { deleteInstallationData } from '../github/github-connect.service.js';
import { GitHubInstallationModel } from '../github/github-installation.model.js';
import type { JobQueue } from '../jobs/job-queue.js';
import {
  notifyMerged,
  notifyReviewed,
  notifyReviewRequested,
  notifyWorkflowFailed,
} from '../notifications/notify.js';
import {
  savePullRequest,
  saveReview,
  updateReviewStatus,
} from '../pull-requests/pull-request-store.js';
import { RepositoryModel, type RepositoryRecord } from '../repositories/repository.model.js';
import { saveWorkflowRun } from '../workflow-runs/workflow-run-store.js';
import { WebhookDeliveryModel } from './webhook-delivery.model.js';
import { isSupportedEvent, parseEvent, type WebhookEvent } from './webhook-event.js';

/**
 * Applies one stored event. Every step can be repeated without changing the result, so a
 * job that stops halfway is simply run again from the start.
 */
export async function processDelivery(deliveryId: string, jobs: JobQueue): Promise<void> {
  const delivery = await WebhookDeliveryModel.findOneAndUpdate(
    { _id: deliveryId, status: 'received' },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!delivery || !isSupportedEvent(delivery.eventType)) return;

  const wasRelevant = await applyEvent(parseEvent(delivery.eventType, delivery.event), jobs);
  await WebhookDeliveryModel.updateOne(
    { _id: deliveryId },
    { status: wasRelevant ? 'processed' : 'ignored', processedAt: new Date() },
  );
}

export async function markDeliveryFailed(deliveryId: string): Promise<void> {
  await WebhookDeliveryModel.updateOne(
    { _id: deliveryId, status: 'received' },
    { status: 'failed', error: 'processing_failed' },
  );
}

/** Returns false for events about something that DevSync does not follow. */
async function applyEvent(event: WebhookEvent, jobs: JobQueue): Promise<boolean> {
  const installationId = event.installation.id;
  if (!(await GitHubInstallationModel.exists({ installationId }))) return false;

  switch (event.type) {
    case 'installation':
      return applyInstallationEvent(event.action, installationId);

    case 'installation_repositories':
      await jobs.enqueue({ name: 'sync-installation', installationId });
      return true;

    case 'repository':
      // It may have been renamed, deleted, or switched between public and private.
      if (event.action === 'privatized') {
        // Hide it at once. The sync then finds out who may still see it.
        await RepositoryModel.updateOne(
          { installationId, githubId: event.repository.id },
          { isPrivate: true },
        );
      }
      await jobs.enqueue({ name: 'sync-installation', installationId });
      return true;

    case 'pull_request': {
      const repository = await findTracked(event);
      if (!repository) return false;
      const pullRequest = await savePullRequest(repository._id, event.pull_request);
      if (event.action === 'review_requested' && event.requested_reviewer) {
        await notifyReviewRequested(repository, pullRequest, {
          reviewer: event.requested_reviewer,
          sender: event.sender,
          requestedAt: event.pull_request.updated_at,
        });
      }
      if (event.action === 'closed' && event.pull_request.merged_at) {
        await notifyMerged(repository, pullRequest, event.sender);
      }
      return true;
    }

    case 'pull_request_review': {
      const repository = await findTracked(event);
      if (!repository) return false;
      const pullRequest = await savePullRequest(repository._id, event.pull_request);
      await saveReview(pullRequest, event.review);
      await updateReviewStatus(pullRequest._id);
      if (event.action === 'submitted') {
        await notifyReviewed(repository, pullRequest, event.review);
      }
      return true;
    }

    case 'workflow_run': {
      const repository = await findTracked(event);
      if (!repository) return false;
      const run = await saveWorkflowRun(repository._id, event.workflow_run);
      await notifyWorkflowFailed(repository, run, event.workflow_run);
      return true;
    }
  }
}

async function applyInstallationEvent(action: string, installationId: number): Promise<boolean> {
  switch (action) {
    case 'deleted':
      // The owner withdrew access, so the copied data must go too.
      await deleteInstallationData({ installationId });
      await GitHubInstallationModel.deleteOne({ installationId });
      return true;
    case 'suspend':
    case 'unsuspend':
      await GitHubInstallationModel.updateOne(
        { installationId },
        { status: action === 'suspend' ? 'suspended' : 'active' },
      );
      return true;
    default:
      return false;
  }
}

function findTracked(event: {
  installation: { id: number };
  repository: { id: number };
}): Promise<RepositoryRecord | null> {
  return RepositoryModel.findOne({
    installationId: event.installation.id,
    githubId: event.repository.id,
    isTracked: true,
  }).lean();
}
