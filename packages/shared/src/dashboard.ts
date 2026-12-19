import { z } from 'zod';
import { pullRequestSchema } from './pull-requests.js';
import { workflowRunSchema } from './workflow-runs.js';

/** Covers tracked repositories that the signed-in user can see. */
export const dashboardSchema = z.object({
  trackedRepositories: z.number(),
  /** Tracked repositories whose last sync failed. */
  failedSyncs: z.number(),
  /** The oldest sync among them: everything shown is at least this fresh. */
  oldestSyncAt: z.iso.datetime().nullable(),
  openPullRequests: z.number(),
  /** Open, not a draft, with no approval or request for changes yet. */
  awaitingReview: z.number(),
  /**
   * Runs started in the last 7 days that succeeded or failed. Runs that are still
   * going, cancelled or skipped are left out, so they do not affect the success rate.
   */
  recentRuns: z.object({ succeeded: z.number(), failed: z.number() }),
  latestPullRequests: z.array(pullRequestSchema),
  latestFailedRuns: z.array(workflowRunSchema),
});

export type Dashboard = z.infer<typeof dashboardSchema>;
