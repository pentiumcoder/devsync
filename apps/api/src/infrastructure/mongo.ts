import { setTimeout as delay } from 'node:timers/promises';
import type { Logger } from 'pino';
import type { DependencyProbe } from '../modules/health/health.service.js';
import mongoose from './mongoose.js';

const RETRY_DELAY_MS = 2000;

export interface MongoService {
  probe: DependencyProbe;
  /** Settles once connected with indexes in place, or once closed. */
  started: Promise<void>;
  close: () => Promise<void>;
}

/** Connects in the background and keeps trying, so the API can start before MongoDB. */
export function startMongo(uri: string, logger: Logger): MongoService {
  const stop = new AbortController();
  let prepared = false;
  const started = connectWithRetry(uri, logger, stop.signal).then((connected) => {
    prepared = connected;
  });

  return {
    started,
    probe: {
      name: 'mongodb',
      ping: async () => {
        const { db, readyState } = mongoose.connection;
        if (!prepared || readyState !== mongoose.ConnectionStates.connected || !db) {
          throw new Error('MongoDB is not ready');
        }
        await db.admin().ping();
      },
    },
    close: async () => {
      stop.abort();
      // Disconnecting cancels an attempt in progress. Disconnect again in case
      // that attempt succeeded first.
      await mongoose.disconnect();
      await started;
      await mongoose.disconnect();
    },
  };
}

async function connectWithRetry(
  uri: string,
  logger: Logger,
  signal: AbortSignal,
): Promise<boolean> {
  while (!signal.aborted) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
      await prepareCollections();
      logger.info('MongoDB connected');
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      const reason = error instanceof Error ? error.name : 'Unknown error';
      logger.warn({ reason }, 'MongoDB connection failed, retrying');
      await delay(RETRY_DELAY_MS, undefined, { signal }).catch(() => undefined);
    }
  }
  return false;
}

/** Unique indexes enforce several rules, so they must exist before any write. */
async function prepareCollections(): Promise<void> {
  for (const model of Object.values(mongoose.models)) {
    await model.createCollection();
    await model.createIndexes();
  }
}
