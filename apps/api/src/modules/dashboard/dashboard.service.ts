import type { Dashboard } from '@devsync/shared';
import type { TenantContext } from '../organizations/tenant.middleware.js';
import { PullRequestModel } from '../pull-requests/pull-request.model.js';
import { toPullRequest } from '../pull-requests/pull-requests.service.js';
import { repositoryFilter, trackedRepositoryNames } from '../repositories/repository-access.js';
import { RepositoryModel } from '../repositories/repository.model.js';
import { WorkflowRunModel } from '../workflow-runs/workflow-run.model.js';
import { toWorkflowRun } from '../workflow-runs/workflow-runs.service.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const ITEMS_SHOWN = 5;

/** Each figure is defined beside its field in dashboardSchema. */
export async function getDashboard({ actor, organization }: TenantContext): Promise<Dashboard> {
  const names = await trackedRepositoryNames(actor, organization._id);
  const inRepositories = repositoryFilter(names);
  const repositories = { _id: { $in: [...names.keys()] } };
  const open = { ...inRepositories, state: 'open' as const };
  const recentRuns = { ...inRepositories, startedAt: { $gte: new Date(Date.now() - WEEK_MS) } };

  const [
    failedSyncs,
    oldestSync,
    openPullRequests,
    awaitingReview,
    succeeded,
    failed,
    latestPullRequests,
    latestFailedRuns,
  ] = await Promise.all([
    RepositoryModel.countDocuments({ ...repositories, syncState: 'failed' }),
    RepositoryModel.findOne({ ...repositories, lastSyncedAt: { $exists: true } })
      .sort({ lastSyncedAt: 1 })
      .lean(),
    PullRequestModel.countDocuments(open),
    PullRequestModel.countDocuments({ ...open, isDraft: false, reviewStatus: 'none' }),
    WorkflowRunModel.countDocuments({ ...recentRuns, outcome: 'succeeded' }),
    WorkflowRunModel.countDocuments({ ...recentRuns, outcome: 'failed' }),
    PullRequestModel.find(open).sort({ githubUpdatedAt: -1, _id: -1 }).limit(ITEMS_SHOWN).lean(),
    WorkflowRunModel.find({ ...inRepositories, outcome: 'failed' })
      .sort({ startedAt: -1, _id: -1 })
      .limit(ITEMS_SHOWN)
      .lean(),
  ]);

  return {
    trackedRepositories: names.size,
    failedSyncs,
    oldestSyncAt: oldestSync?.lastSyncedAt?.toISOString() ?? null,
    openPullRequests,
    awaitingReview,
    recentRuns: { succeeded, failed },
    latestPullRequests: latestPullRequests.map((record) => toPullRequest(record, names)),
    latestFailedRuns: latestFailedRuns.map((record) => toWorkflowRun(record, names)),
  };
}
