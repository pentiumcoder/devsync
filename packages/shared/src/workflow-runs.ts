import { z } from 'zod';
import { idSchema, sortedPageQuerySchema } from './pagination.js';

/**
 * GitHub's status and conclusion reduced to one word. "other" covers runs that
 * ended without passing or failing, such as cancelled and skipped ones.
 */
export const runOutcomeSchema = z.enum(['running', 'succeeded', 'failed', 'other']);

export const workflowRunSchema = z.object({
  id: z.string(),
  repositoryId: z.string(),
  repositoryName: z.string(),
  workflowName: z.string(),
  title: z.string(),
  runNumber: z.number(),
  attempt: z.number(),
  branch: z.string().nullable(),
  outcome: runOutcomeSchema,
  /** GitHub's own words, for example "completed" and "timed_out". */
  status: z.string(),
  conclusion: z.string().nullable(),
  actorLogin: z.string().nullable(),
  url: z.string(),
  startedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const workflowRunDetailSchema = workflowRunSchema.extend({
  event: z.string(),
  commitSha: z.string(),
  lastSyncedAt: z.iso.datetime(),
});

export const workflowRunResponseSchema = z.object({ workflowRun: workflowRunDetailSchema });
export const workflowRunPageSchema = z.object({
  workflowRuns: z.array(workflowRunSchema),
  nextCursor: z.string().nullable(),
});
export const workflowRunQuerySchema = sortedPageQuerySchema.extend({
  repositoryId: idSchema.optional(),
  outcome: runOutcomeSchema.optional(),
});

export type RunOutcome = z.infer<typeof runOutcomeSchema>;
export type WorkflowRun = z.infer<typeof workflowRunSchema>;
export type WorkflowRunDetail = z.infer<typeof workflowRunDetailSchema>;
export type WorkflowRunPage = z.infer<typeof workflowRunPageSchema>;
export type WorkflowRunQuery = z.infer<typeof workflowRunQuerySchema>;
