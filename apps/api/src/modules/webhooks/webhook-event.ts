import { z } from 'zod';
import {
  ghPullRequestSchema,
  ghReviewSchema,
  ghWorkflowRunSchema,
} from '../github/github-schemas.js';

const account = z.object({ id: z.number(), login: z.string() });
const common = z.object({
  action: z.string(),
  installation: z.object({ id: z.number() }),
  sender: account.optional(),
});
const repository = z.object({ id: z.number() });

/** What DevSync keeps from each kind of event. Parsing drops everything else. */
const eventSchemas = {
  installation: common,
  installation_repositories: common,
  repository: common.extend({ repository }),
  pull_request: common.extend({
    repository,
    pull_request: ghPullRequestSchema,
    requested_reviewer: account.optional(),
  }),
  pull_request_review: common.extend({
    repository,
    pull_request: ghPullRequestSchema,
    review: ghReviewSchema,
  }),
  workflow_run: common.extend({ repository, workflow_run: ghWorkflowRunSchema }),
};

type EventType = keyof typeof eventSchemas;
export type WebhookEvent = {
  [Type in EventType]: { type: Type } & z.infer<(typeof eventSchemas)[Type]>;
}[EventType];

export function isSupportedEvent(type: string): type is EventType {
  return Object.hasOwn(eventSchemas, type);
}

/** Checks a payload and returns only the parts to store, which are still plain JSON. */
export function pickEventFields(type: EventType, payload: unknown): unknown {
  return JSON.parse(JSON.stringify(eventSchemas[type].parse(payload)));
}

// TypeScript cannot see that the type and its schema belong together, hence the cast.
export function parseEvent(type: EventType, stored: unknown): WebhookEvent {
  return { type, ...eventSchemas[type].parse(stored) } as WebhookEvent;
}
