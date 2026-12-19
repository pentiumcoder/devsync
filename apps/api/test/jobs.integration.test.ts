import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/logger.js';
import { GitHubError } from '../src/modules/github/github-error.js';
import { createJobQueue, type Job } from '../src/modules/jobs/job-queue.js';
import { startJobWorker, type JobHandlers } from '../src/modules/jobs/job-worker.js';

const redisUrl = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6380';
const logger = createLogger('silent');
const job: Job = { name: 'sync-repository', repositoryId: 'r1' };

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close();
});

/** A real queue in Redis with its own name, so tests cannot affect each other. */
function start(run: JobHandlers['run']) {
  const name = `devsync-test-${randomUUID()}`;
  const queue = createJobQueue(redisUrl, logger, name);
  const onGaveUp = vi.fn<JobHandlers['onGaveUp']>(() => Promise.resolve());
  const worker = startJobWorker(redisUrl, { run, onGaveUp }, logger, name);
  closers.push(
    () => queue.close(),
    () => worker.close(),
  );
  return { queue, onGaveUp };
}

describe('job queue', () => {
  it('tries again after a failure', async () => {
    const run = vi.fn<JobHandlers['run']>().mockRejectedValueOnce(new Error('once'));
    const { queue, onGaveUp } = start(run);
    await queue.enqueue(job);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2), { timeout: 8000 });
    expect(run).toHaveBeenLastCalledWith(job);
    expect(onGaveUp).not.toHaveBeenCalled();
  });

  it('waits for a rate limit instead of counting it as a failure', async () => {
    const started: number[] = [];
    const retryAt = new Date(Date.now() + 1500);
    const { queue } = start(() => {
      started.push(Date.now());
      return started.length === 1
        ? Promise.reject(new GitHubError('rate_limited', retryAt))
        : Promise.resolve();
    });
    await queue.enqueue(job);
    await vi.waitFor(() => expect(started).toHaveLength(2), { timeout: 8000 });
    expect(started[1]).toBeGreaterThanOrEqual(retryAt.getTime() - 50);
  });

  it('queues the same work once, and again after it has finished', async () => {
    let finish: () => void = () => undefined;
    const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { queue } = start(run);
    await queue.enqueue(job);
    await queue.enqueue(job);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1), { timeout: 5000 });
    finish();
    await vi.waitFor(
      async () => {
        await queue.enqueue(job);
        expect(run).toHaveBeenCalledTimes(2);
      },
      { timeout: 5000, interval: 100 },
    );
    finish();
  });

  it('gives up after the last attempt and reports it once', { timeout: 60_000 }, async () => {
    const run = vi.fn<JobHandlers['run']>(() => Promise.reject(new Error('always')));
    const { queue, onGaveUp } = start(run);
    await queue.enqueue(job);
    await vi.waitFor(() => expect(onGaveUp).toHaveBeenCalledTimes(1), { timeout: 50_000 });
    expect(run).toHaveBeenCalledTimes(5);
    expect(onGaveUp).toHaveBeenCalledWith(job, expect.any(Error));
  });

  it('does not fail or hang the caller when Redis is down', async () => {
    const queue = createJobQueue('redis://127.0.0.1:1', logger);
    closers.push(() => queue.close());
    const startedAt = Date.now();
    await queue.enqueue(job);
    expect(Date.now() - startedAt).toBeLessThan(3000);
  });
});
