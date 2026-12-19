import { DelayedError, Worker } from 'bullmq';
import type { Logger } from 'pino';
import { GitHubError } from '../github/github-error.js';
import { QUEUE_NAME, type Job } from './job-queue.js';

const CONCURRENCY = 5;
const MAX_RATE_LIMIT_WAIT_MS = 60 * 60 * 1000;
/** Counts waits for rate limits too, so that no job can go round forever. */
const MAX_STARTS = 25;

export interface JobHandlers {
  run: (job: Job) => Promise<void>;
  /** Called once, after the last attempt has failed. */
  onGaveUp: (job: Job, error: Error) => Promise<void>;
}

export interface JobWorker {
  /** Lets running jobs finish. */
  close: () => Promise<void>;
}

export function startJobWorker(
  redisUrl: string,
  handlers: JobHandlers,
  logger: Logger,
  queueName = QUEUE_NAME,
): JobWorker {
  const worker = new Worker<Job>(
    queueName,
    async (job, token) => {
      try {
        await handlers.run(job.data);
      } catch (error) {
        if (!(error instanceof GitHubError && error.retryAt)) throw error;
        // Waiting for a rate limit is not a failed attempt.
        const latest = Date.now() + MAX_RATE_LIMIT_WAIT_MS;
        await job.moveToDelayed(Math.min(error.retryAt.getTime(), latest), token);
        throw new DelayedError();
      }
    },
    {
      connection: { url: redisUrl, maxRetriesPerRequest: null },
      concurrency: CONCURRENCY,
      maxStartedAttempts: MAX_STARTS,
    },
  );

  worker.on('failed', (job, error) => {
    const details = { job: job?.name, attempt: job?.attemptsMade, reason: error.message };
    if (!job || job.finishedOn === undefined) {
      logger.warn(details, 'Job attempt failed');
      return;
    }
    logger.error({ ...details, err: error }, 'Job failed for good');
    handlers.onGaveUp(job.data, error).catch((cause: unknown) => {
      logger.error({ err: cause }, 'Could not record a failed job');
    });
  });
  worker.on('error', (error: NodeJS.ErrnoException) =>
    logger.warn({ reason: error.code ?? error.name }, 'Job worker connection error'),
  );

  return { close: () => worker.close() };
}
