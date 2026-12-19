import type { RunOutcome } from '@devsync/shared';
import type { Types } from 'mongoose';
import { isDuplicateKeyError } from '../../infrastructure/mongoose.js';
import type { GhWorkflowRun } from '../github/github-schemas.js';
import { WorkflowRunModel, type WorkflowRunRecord } from './workflow-run.model.js';

const FAILED_CONCLUSIONS = ['failure', 'timed_out', 'startup_failure'];

export function toOutcome(status: string | null, conclusion: string | null): RunOutcome {
  if (status !== 'completed') return 'running';
  if (conclusion === 'success') return 'succeeded';
  return conclusion && FAILED_CONCLUSIONS.includes(conclusion) ? 'failed' : 'other';
}

function toFields(run: GhWorkflowRun) {
  const workflowName = run.name ?? 'Workflow';
  return {
    workflowName,
    title: run.display_title ?? workflowName,
    runNumber: run.run_number,
    attempt: run.run_attempt,
    event: run.event,
    status: run.status ?? 'unknown',
    conclusion: run.conclusion,
    outcome: toOutcome(run.status, run.conclusion),
    branch: run.head_branch,
    commitSha: run.head_sha,
    actorLogin: run.actor?.login ?? null,
    url: run.html_url,
    startedAt: run.run_started_at ?? run.created_at,
    githubUpdatedAt: run.updated_at,
    lastSyncedAt: new Date(),
  };
}

/** Saves a version of a run, unless a later one is already stored. */
export async function saveWorkflowRun(
  repositoryId: Types.ObjectId,
  run: GhWorkflowRun,
): Promise<WorkflowRunRecord> {
  const identity = { repositoryId, githubId: run.id };
  const isFinished = run.status === 'completed';
  // A re-run is always later. GitHub's times are whole seconds, so a short run can start
  // and finish in the same one. The finished version is then the later one.
  const isLater = [
    { attempt: { $lt: run.run_attempt } },
    { attempt: run.run_attempt, githubUpdatedAt: { $lt: run.updated_at } },
    {
      attempt: run.run_attempt,
      githubUpdatedAt: run.updated_at,
      ...(!isFinished && { status: { $ne: 'completed' } }),
    },
  ];
  try {
    return await WorkflowRunModel.findOneAndUpdate(
      { ...identity, $or: isLater },
      { $set: toFields(run) },
      { upsert: true, returnDocument: 'after' },
    ).lean();
  } catch (error) {
    // A later version did not match the filter, so this became an insert and collided with it.
    if (!isDuplicateKeyError(error)) throw error;
    return WorkflowRunModel.findOne(identity).orFail().lean();
  }
}
