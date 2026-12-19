import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import type { Logger } from 'pino';
import { createApp, type AppDependencies } from './app.js';
import type { Config } from './config.js';
import { startMongo } from './infrastructure/mongo.js';
import { startRedis } from './infrastructure/redis.js';
import { GitHubClient } from './modules/github/github-client.js';
import { createJobHandlers } from './modules/jobs/job-handlers.js';
import { createJobQueue, type JobQueue } from './modules/jobs/job-queue.js';
import { startJobWorker } from './modules/jobs/job-worker.js';

const SCHEDULE_RETRY_MS = 5000;

export interface RunningServer {
  /** Undefined for a process that only runs background jobs. */
  url: string | undefined;
  /** Finishes open requests and running jobs, then closes the database connections. */
  close: () => Promise<void>;
}

export async function startServer(config: Config, logger: Logger): Promise<RunningServer> {
  const github = config.github && new GitHubClient(config.github);
  const mongo = startMongo(config.MONGODB_URI, logger);
  const redis = startRedis(config.REDIS_URL, logger);
  const jobs = createJobQueue(config.REDIS_URL, logger);
  const closeDependencies = async () => {
    await Promise.all([mongo.close(), redis.close(), jobs.close()]);
  };

  const background =
    config.PROCESS_ROLE === 'api'
      ? undefined
      : startBackground(config.REDIS_URL, { github, jobs, logger, mongoStarted: mongo.started });
  let http: Awaited<ReturnType<typeof listen>> | undefined;
  try {
    if (config.PROCESS_ROLE !== 'worker') {
      const probes = [mongo.probe, redis.probe];
      http = await listen(config, { config, logger, probes, github, jobs });
      logger.info({ url: http.url }, 'API listening');
    }
  } catch (error) {
    await background?.close();
    await closeDependencies();
    throw error;
  }

  return {
    url: http?.url,
    close: async () => {
      await Promise.all([http?.close(), background?.close()]);
      await closeDependencies();
    },
  };
}

async function listen(config: Config, dependencies: AppDependencies) {
  const server = createServer(createApp(dependencies));
  server.listen(config.PORT, config.HOST);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://${config.HOST}:${port}`,
    close: async () => {
      const closed = once(server, 'close');
      server.close();
      await closed;
    },
  };
}

interface BackgroundDependencies {
  github: GitHubClient | null;
  jobs: JobQueue;
  logger: Logger;
  mongoStarted: Promise<void>;
}

/** Starts taking jobs once MongoDB is ready, because every job needs it. */
function startBackground(
  redisUrl: string,
  { github, jobs, logger, mongoStarted }: BackgroundDependencies,
) {
  const stop = new AbortController();
  const started = mongoStarted.then(() => {
    if (stop.signal.aborted) return undefined;
    const worker = startJobWorker(redisUrl, createJobHandlers(github, jobs), logger);
    void startSchedules(jobs, logger, stop.signal);
    logger.info('Job worker started');
    return worker;
  });
  return {
    close: async () => {
      stop.abort();
      // Before MongoDB connects there is no worker yet, and waiting for one could take forever.
      const worker = await Promise.race([started, Promise.resolve(undefined)]);
      await worker?.close();
    },
  };
}

async function startSchedules(jobs: JobQueue, logger: Logger, signal: AbortSignal) {
  while (!signal.aborted) {
    try {
      await jobs.startSchedules();
      return;
    } catch {
      logger.warn('Could not schedule recurring jobs, retrying');
      await delay(SCHEDULE_RETRY_MS, undefined, { signal }).catch(() => undefined);
    }
  }
}
