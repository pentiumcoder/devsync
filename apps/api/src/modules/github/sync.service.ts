import type { SyncError } from '@devsync/shared';
import type { Types } from 'mongoose';
import { PullRequestModel } from '../pull-requests/pull-request.model.js';
import {
  savePullRequest,
  saveReview,
  updateReviewStatus,
} from '../pull-requests/pull-request-store.js';
import { RepositoryCollaboratorModel } from '../repositories/repository-collaborator.model.js';
import { deleteRepositories, deleteSyncedData } from '../repositories/repository-data.js';
import { RepositoryModel, type RepositoryRecord } from '../repositories/repository.model.js';
import { saveWorkflowRun } from '../workflow-runs/workflow-run-store.js';
import type { GitHubClient, RepositoryAddress } from './github-client.js';
import { GitHubError } from './github-error.js';
import { GitHubInstallationModel } from './github-installation.model.js';

/** How far back closed pull requests and workflow runs are copied. */
export const HISTORY_DAYS = 90;

/** Copies the list of repositories and removes those DevSync can no longer reach. */
export async function syncInstallation(
  github: GitHubClient,
  installationId: number,
): Promise<void> {
  const installation = await GitHubInstallationModel.findOne({ installationId }).lean();
  if (!installation) return;
  const { organizationId } = installation;

  let found;
  try {
    found = await github.listRepositories(installationId);
  } catch (error) {
    if (!isAccessLost(error)) throw error;
    await GitHubInstallationModel.updateOne(
      { installationId, status: 'active' },
      { status: 'access_lost' },
    );
    return;
  }

  await RepositoryModel.bulkWrite(
    found.map((repository) => ({
      updateOne: {
        filter: { organizationId, githubId: repository.id },
        update: {
          $set: {
            installationId,
            owner: repository.owner.login,
            name: repository.name,
            fullName: repository.full_name,
            description: repository.description ?? '',
            url: repository.html_url,
            defaultBranch: repository.default_branch,
            isPrivate: repository.private,
            isArchived: repository.archived,
          },
        },
        upsert: true,
      },
    })),
  );
  const removed = await RepositoryModel.find({
    installationId,
    githubId: { $nin: found.map((repository) => repository.id) },
  })
    .select('_id')
    .lean();
  await deleteRepositories(removed.map((repository) => repository._id));

  // Read for every private repository, because it also decides who can see it in the list.
  const privateRepositories = await RepositoryModel.find({
    installationId,
    isPrivate: true,
  }).lean();
  for (const repository of privateRepositories) await syncCollaborators(github, repository);

  const { matchedCount } = await GitHubInstallationModel.updateOne(
    { installationId },
    { status: 'active', repositoriesSyncedAt: new Date() },
  );
  if (matchedCount === 0) {
    // Disconnected in the meantime, so remove what was just added.
    const leftovers = await RepositoryModel.find({ installationId }).select('_id').lean();
    await deleteRepositories(leftovers.map((repository) => repository._id));
  }
}

export async function syncRepository(
  github: GitHubClient,
  repositoryId: Types.ObjectId | string,
): Promise<void> {
  const repository = await RepositoryModel.findOneAndUpdate(
    { _id: repositoryId, isTracked: true, installationId: { $exists: true } },
    { syncState: 'syncing' },
    { returnDocument: 'after' },
  ).lean();
  if (!repository) return;

  try {
    const address = toAddress(repository);
    const since = new Date(Date.now() - HISTORY_DAYS * 24 * 60 * 60 * 1000);
    await syncCollaborators(github, repository);
    await syncPullRequests(github, address, repository._id, since);
    for (const run of await github.listWorkflowRuns(address, since)) {
      await saveWorkflowRun(repository._id, run);
    }
  } catch (error) {
    if (isAccessLost(error)) {
      await markSyncFailed(repository._id, 'access_denied');
      return;
    }
    if (error instanceof GitHubError && error.kind === 'rate_limited') {
      await RepositoryModel.updateOne(
        { _id: repository._id },
        { syncState: 'queued', syncError: 'rate_limited' },
      );
    }
    throw error;
  }

  const { matchedCount } = await RepositoryModel.updateOne(
    { _id: repository._id, isTracked: true },
    { $set: { syncState: 'synced', lastSyncedAt: new Date() }, $unset: { syncError: 1 } },
  );
  // Tracking stopped while this ran, so remove what was just copied.
  if (matchedCount === 0) await deleteSyncedData([repository._id]);
}

export async function markSyncFailed(
  repositoryId: Types.ObjectId | string,
  syncError: SyncError,
): Promise<void> {
  await RepositoryModel.updateOne(
    { _id: repositoryId, isTracked: true },
    { syncState: 'failed', syncError },
  );
}

async function syncCollaborators(
  github: GitHubClient,
  repository: RepositoryRecord,
): Promise<void> {
  const repositoryId = repository._id;
  const ids = repository.isPrivate ? await github.listCollaboratorIds(toAddress(repository)) : [];
  // People who lost access go first.
  await RepositoryCollaboratorModel.deleteMany({ repositoryId, githubUserId: { $nin: ids } });
  await RepositoryCollaboratorModel.bulkWrite(
    ids.map((githubUserId) => ({
      updateOne: {
        filter: { repositoryId, githubUserId },
        update: { $setOnInsert: { repositoryId, githubUserId } },
        upsert: true,
      },
    })),
  );
}

async function syncPullRequests(
  github: GitHubClient,
  address: RepositoryAddress,
  repositoryId: Types.ObjectId,
  since: Date,
): Promise<void> {
  const found = [
    ...(await github.listOpenPullRequests(address)),
    ...(await github.listClosedPullRequests(address, since)),
  ];
  for (const pullRequest of found) {
    const record = await savePullRequest(repositoryId, pullRequest);
    // Each list of reviews costs a request, so skip pull requests that have not changed.
    if (record.reviewsReadFor && record.reviewsReadFor >= record.githubUpdatedAt) continue;
    for (const review of await github.listReviews(address, record.number)) {
      await saveReview(record, review);
    }
    await updateReviewStatus(record._id);
    await PullRequestModel.updateOne(
      { _id: record._id },
      { reviewsReadFor: pullRequest.updated_at },
    );
  }
}

function toAddress({ installationId, owner, name }: RepositoryRecord): RepositoryAddress {
  if (installationId == null) throw new Error('Sample repositories cannot be synced');
  return { installationId, owner, name };
}

function isAccessLost(error: unknown): boolean {
  return (
    error instanceof GitHubError && (error.kind === 'access_denied' || error.kind === 'not_found')
  );
}
