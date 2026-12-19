import { z } from 'zod';

// Only the fields DevSync uses. GitHub sends many more, which parsing drops.

const webUrl = z.url({ protocol: /^https?$/ });
const timestamp = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const account = z.object({ id: z.number(), login: z.string() });

export const ghUserSchema = account;

export const ghInstallationSchema = z.object({
  id: z.number(),
  account: z.object({ login: z.string(), type: z.string().default('Organization') }),
});

export const ghRepositorySchema = z.object({
  id: z.number(),
  name: z.string(),
  full_name: z.string(),
  owner: z.object({ login: z.string() }),
  private: z.boolean(),
  archived: z.boolean().default(false),
  description: z.string().nullish(),
  default_branch: z.string(),
  html_url: webUrl,
});

export const ghPullRequestSchema = z.object({
  id: z.number(),
  number: z.number(),
  title: z.string(),
  body: z.string().nullish(),
  state: z.enum(['open', 'closed']),
  draft: z.boolean().default(false),
  html_url: webUrl,
  /** Null when the account has been deleted. */
  user: account.nullable(),
  base: z.object({ ref: z.string() }),
  head: z.object({ ref: z.string() }),
  requested_reviewers: z.array(account).nullish(),
  created_at: timestamp,
  updated_at: timestamp,
  merged_at: timestamp.nullish(),
  closed_at: timestamp.nullish(),
});

export const ghReviewSchema = z.object({
  id: z.number(),
  user: account.nullable(),
  /** The API uses capitals and webhooks do not. */
  state: z.string().toLowerCase(),
  submitted_at: timestamp.nullish(),
});

export const ghWorkflowRunSchema = z.object({
  id: z.number(),
  name: z.string().nullish(),
  display_title: z.string().nullish(),
  run_number: z.number(),
  run_attempt: z.number().default(1),
  event: z.string(),
  status: z.string().nullable(),
  conclusion: z.string().nullable(),
  head_branch: z.string().nullable(),
  head_sha: z.string(),
  html_url: webUrl,
  actor: account.nullish(),
  created_at: timestamp,
  run_started_at: timestamp.nullish(),
  updated_at: timestamp,
});

export type GhRepository = z.infer<typeof ghRepositorySchema>;
export type GhPullRequest = z.infer<typeof ghPullRequestSchema>;
export type GhReview = z.infer<typeof ghReviewSchema>;
export type GhWorkflowRun = z.infer<typeof ghWorkflowRunSchema>;
export type GhInstallation = z.infer<typeof ghInstallationSchema>;
