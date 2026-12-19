import type { Types } from 'mongoose';
import { NotificationModel } from '../notifications/notification.model.js';
import { PullRequestModel } from '../pull-requests/pull-request.model.js';
import { ReviewModel } from '../pull-requests/review.model.js';
import { WorkflowRunModel } from '../workflow-runs/workflow-run.model.js';
import { RepositoryCollaboratorModel } from './repository-collaborator.model.js';
import { RepositoryModel } from './repository.model.js';

/** Deletes what was copied from GitHub. It can be copied again by tracking the repository. */
export async function deleteSyncedData(repositoryIds: Types.ObjectId[]): Promise<void> {
  const filter = { repositoryId: { $in: repositoryIds } };
  await Promise.all([
    ReviewModel.deleteMany(filter),
    PullRequestModel.deleteMany(filter),
    WorkflowRunModel.deleteMany(filter),
    NotificationModel.deleteMany(filter),
  ]);
}

/** For repositories DevSync has lost access to. The records go last so this can be repeated. */
export async function deleteRepositories(repositoryIds: Types.ObjectId[]): Promise<void> {
  if (repositoryIds.length === 0) return;
  await deleteSyncedData(repositoryIds);
  await RepositoryCollaboratorModel.deleteMany({ repositoryId: { $in: repositoryIds } });
  await RepositoryModel.deleteMany({ _id: { $in: repositoryIds } });
}
