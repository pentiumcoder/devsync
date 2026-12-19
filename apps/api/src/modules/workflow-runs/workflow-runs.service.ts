import type {
  WorkflowRun,
  WorkflowRunDetail,
  WorkflowRunPage,
  WorkflowRunQuery,
} from '@devsync/shared';
import type { Types } from 'mongoose';
import { notFound } from '../../http/errors.js';
import { afterCursor, toSortedPage } from '../../http/keyset.js';
import type { TenantContext } from '../organizations/tenant.middleware.js';
import {
  repositoryFilter,
  trackedRepositoryNames,
  type RepositoryNames,
} from '../repositories/repository-access.js';
import { WorkflowRunModel, type WorkflowRunRecord } from './workflow-run.model.js';

export function toWorkflowRun(record: WorkflowRunRecord, names: RepositoryNames): WorkflowRun {
  const repositoryId = record.repositoryId.toString();
  return {
    id: record._id.toString(),
    repositoryId,
    repositoryName: names.get(repositoryId) ?? '',
    workflowName: record.workflowName,
    title: record.title,
    runNumber: record.runNumber,
    attempt: record.attempt,
    branch: record.branch ?? null,
    outcome: record.outcome,
    status: record.status,
    conclusion: record.conclusion ?? null,
    actorLogin: record.actorLogin ?? null,
    url: record.url,
    startedAt: record.startedAt.toISOString(),
    updatedAt: record.githubUpdatedAt.toISOString(),
  };
}

export async function listWorkflowRuns(
  { actor, organization }: TenantContext,
  { repositoryId, outcome, cursor, limit }: WorkflowRunQuery,
): Promise<WorkflowRunPage> {
  const names = await trackedRepositoryNames(actor, organization._id);
  const records = await WorkflowRunModel.find({
    ...repositoryFilter(names, repositoryId),
    ...(outcome && { outcome }),
    ...afterCursor('startedAt', 'newest', cursor),
  })
    .sort({ startedAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();
  const { items, nextCursor } = toSortedPage(records, limit, (item) => item.startedAt);
  return { workflowRuns: items.map((item) => toWorkflowRun(item, names)), nextCursor };
}

export async function getWorkflowRun(
  { actor, organization }: TenantContext,
  workflowRunId: Types.ObjectId,
): Promise<WorkflowRunDetail> {
  const names = await trackedRepositoryNames(actor, organization._id);
  const record = await WorkflowRunModel.findOne({
    _id: workflowRunId,
    ...repositoryFilter(names),
  }).lean();
  if (!record) throw notFound();
  return {
    ...toWorkflowRun(record, names),
    event: record.event,
    commitSha: record.commitSha,
    lastSyncedAt: record.lastSyncedAt.toISOString(),
  };
}
