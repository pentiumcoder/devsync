import { Queue } from 'bullmq';
import type { Logger } from 'pino';

export const QUEUE_NAME = 'devsync';

const ENQUEUE_TIMEOUT_MS = 2000;
const MINUTE_MS = 60 * 1000;

export type Job =
  | { name: 'sync-installation'; installationId: number }
  | { name: 'sync-repository'; repositoryId: string }
  | { name: 'process-delivery'; deliveryId: string }
  /** Queues work that was recorded but never reached the queue. */
  | { name: 'recover-lost-work' }
  /** Re-reads everything from GitHub, in case an event was missed. */
  | { name: 'refresh-everything' };

export interface JobQueue {
  /**
   * Never fails. Callers first record what needs doing in MongoDB, so if Redis is
   * down the work is found and queued again later.
   */
  enqueue: (job: Job) => Promise<void>;
  startSchedules: () => Promise<void>;
  close: () => Promise<void>;
}

/** Work with the same ID is only queued once at a time. */
function jobId(job: Job): string {
  switch (job.name) {
    case 'sync-installation':
      return `${job.name}-${job.installationId}`;
    case 'sync-repository':
      return `${job.name}-${job.repositoryId}`;
    case 'process-delivery':
      return `${job.name}-${job.deliveryId}`;
    default:
      return job.name;
  }
}

export const jobOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 2000, jitter: 0.5 },
  // Results are kept in MongoDB. Removing finished jobs lets their ID be used again.
  removeOnComplete: true,
  removeOnFail: true,
};

export function createJobQueue(redisUrl: string, logger: Logger, queueName = QUEUE_NAME): JobQueue {
  const queue = new Queue<Job>(queueName, {
    connection: { url: redisUrl, enableOfflineQueue: false, maxRetriesPerRequest: 1 },
    defaultJobOptions: jobOptions,
  });
  queue.on('error', (error: NodeJS.ErrnoException) =>
    logger.warn({ reason: error.code ?? error.name }, 'Job queue connection error'),
  );

  return {
    enqueue: async (job) => {
      try {
        await withTimeout(queue.add(job.name, job, { jobId: jobId(job) }), ENQUEUE_TIMEOUT_MS);
      } catch (error) {
        const reason = error instanceof Error ? error.name : 'Unknown error';
        logger.warn({ job: job.name, reason }, 'Could not queue a job, it will be recovered later');
      }
    },
    startSchedules: async () => {
      for (const [name, every] of [
        ['recover-lost-work', MINUTE_MS],
        ['refresh-everything', 60 * MINUTE_MS],
      ] as const) {
        await queue.upsertJobScheduler(name, { every }, { name, data: { name } });
      }
    },
    close: () => queue.close(),
  };
}

async function withTimeout<Result>(promise: Promise<Result>, timeoutMs: number): Promise<Result> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
