import type { Repository, RepositoryPage, RepositoryQuery } from '@devsync/shared';
import type { Types } from 'mongoose';
import { AppError } from '../../http/errors.js';
import { afterCursor, toSortedPage } from '../../http/keyset.js';
import mongoose from '../../infrastructure/mongoose.js';
import { recordAudit } from '../audit/audit.service.js';
import { GitHubInstallationModel } from '../github/github-installation.model.js';
import type { JobQueue } from '../jobs/job-queue.js';
import type { TenantContext } from '../organizations/tenant.middleware.js';
import { findVisibleRepository, visibleTo } from './repository-access.js';
import { deleteSyncedData } from './repository-data.js';
import { RepositoryModel, type RepositoryRecord } from './repository.model.js';

export function toRepository(record: RepositoryRecord): Repository {
  return {
    id: record._id.toString(),
    fullName: record.fullName,
    description: record.description || null,
    url: record.url,
    defaultBranch: record.defaultBranch,
    isPrivate: record.isPrivate,
    isArchived: record.isArchived,
    isTracked: record.isTracked,
    syncState: record.syncState,
    syncError: record.syncError ?? null,
    lastSyncedAt: record.lastSyncedAt?.toISOString() ?? null,
  };
}

export async function listRepositories(
  { actor, organization }: TenantContext,
  { tracked, cursor, limit }: RepositoryQuery,
): Promise<RepositoryPage> {
  const records = await RepositoryModel.find({
    $and: [
      { organizationId: organization._id, ...(tracked && { isTracked: tracked === 'true' }) },
      await visibleTo(actor),
      afterCursor('fullName', 'alphabetical', cursor),
    ],
  })
    .sort({ fullName: 1, _id: 1 })
    .limit(limit + 1)
    .lean();
  const { items, nextCursor } = toSortedPage(records, limit, (record) => record.fullName);
  return { repositories: items.map(toRepository), nextCursor };
}

export async function getRepository(
  { actor, organization }: TenantContext,
  repositoryId: Types.ObjectId,
): Promise<Repository> {
  return toRepository(await findVisibleRepository(actor, organization._id, repositoryId));
}

/** Tracking starts a first sync. Stopping deletes what was copied from GitHub. */
export async function setTracked(
  { actor, organization }: TenantContext,
  repositoryId: Types.ObjectId,
  isTracked: boolean,
  jobs: JobQueue,
): Promise<Repository> {
  const organizationId = organization._id;
  const repository = await findVisibleRepository(actor, organizationId, repositoryId);
  if (repository.isTracked === isTracked) return toRepository(repository);
  requireGitHubSource(repository);

  const updated = await mongoose.connection.transaction(async (session) => {
    const record = await RepositoryModel.findOneAndUpdate(
      { _id: repositoryId },
      {
        $set: { isTracked, syncState: isTracked ? 'queued' : 'idle' },
        $unset: { syncError: 1, lastSyncedAt: 1 },
      },
      { returnDocument: 'after', session },
    ).lean();
    await recordAudit(
      {
        organizationId,
        actor,
        action: isTracked ? 'repository.tracked' : 'repository.untracked',
        details: { subject: repository.fullName },
      },
      session,
    );
    return record ?? repository;
  });

  if (isTracked) {
    await jobs.enqueue({ name: 'sync-repository', repositoryId: repositoryId.toString() });
  } else {
    await deleteSyncedData([repositoryId]);
  }
  return toRepository(updated);
}

export async function requestSync(
  { actor, organization }: TenantContext,
  repositoryId: Types.ObjectId,
  jobs: JobQueue,
): Promise<void> {
  const repository = await findVisibleRepository(actor, organization._id, repositoryId);
  requireGitHubSource(repository);
  if (!repository.isTracked) {
    throw new AppError(409, 'NOT_TRACKED', 'Track this repository before syncing it.');
  }
  await RepositoryModel.updateOne({ _id: repositoryId }, { syncState: 'queued' });
  await jobs.enqueue({ name: 'sync-repository', repositoryId: repositoryId.toString() });
}

/** Looks on GitHub for repositories that were added, renamed or removed. */
export async function requestRepositoryListSync(
  { organization }: TenantContext,
  jobs: JobQueue,
): Promise<void> {
  const installations = await GitHubInstallationModel.find({
    organizationId: organization._id,
  }).lean();
  for (const { installationId } of installations) {
    await jobs.enqueue({ name: 'sync-installation', installationId });
  }
}

function requireGitHubSource({ installationId }: RepositoryRecord): void {
  if (installationId == null) {
    throw new AppError(409, 'SAMPLE_DATA', 'Sample repositories cannot be changed or synced.');
  }
}
