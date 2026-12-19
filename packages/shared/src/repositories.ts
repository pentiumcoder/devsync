import { z } from 'zod';
import { sortedPageQuerySchema } from './pagination.js';

export const syncStateSchema = z.enum(['idle', 'queued', 'syncing', 'synced', 'failed']);
export const syncErrorSchema = z.enum(['rate_limited', 'access_denied', 'unavailable']);

export const repositorySchema = z.object({
  id: z.string(),
  fullName: z.string(),
  description: z.string().nullable(),
  url: z.string(),
  defaultBranch: z.string(),
  isPrivate: z.boolean(),
  isArchived: z.boolean(),
  /** Pull requests and workflow runs are only copied for tracked repositories. */
  isTracked: z.boolean(),
  syncState: syncStateSchema,
  syncError: syncErrorSchema.nullable(),
  lastSyncedAt: z.iso.datetime().nullable(),
});
export const repositoryResponseSchema = z.object({ repository: repositorySchema });
export const repositoryPageSchema = z.object({
  repositories: z.array(repositorySchema),
  nextCursor: z.string().nullable(),
});

export const repositoryQuerySchema = sortedPageQuerySchema.extend({
  tracked: z.enum(['true', 'false']).optional(),
});
export const trackRepositorySchema = z.object({ isTracked: z.boolean() });

export type SyncState = z.infer<typeof syncStateSchema>;
export type SyncError = z.infer<typeof syncErrorSchema>;
export type Repository = z.infer<typeof repositorySchema>;
export type RepositoryPage = z.infer<typeof repositoryPageSchema>;
export type RepositoryQuery = z.infer<typeof repositoryQuerySchema>;
