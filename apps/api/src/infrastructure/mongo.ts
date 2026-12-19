import { setTimeout as delay } from 'node:timers/promises';
import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type { DependencyProbe } from '../modules/health/health.service.js';

const RETRY_DELAY_MS = 2000;

export interface MongoService {
  probe: DependencyProbe;
  close: () => Promise<void>;
}

/** Connects in the background and keeps trying, so the API can start before MongoDB. */
export function startMongo(uri: string, logger: Logger): MongoService {
  const stop = new AbortController();
  const connecting = connectWithRetry(uri, logger, stop.signal);

  return {
    probe: {
      name: 'mongodb',
      ping: async () => {
        const { db, readyState } = mongoose.connection;
        if (readyState !== mongoose.ConnectionStates.connected || !db) {
          throw new Error('MongoDB is not connected');
        }
        await db.admin().ping();
      },
    },
    close: async () => {
      stop.abort();
      // Disconnecting cancels an attempt in progress. Disconnect again in case
      // that attempt succeeded first.
      await mongoose.disconnect();
      await connecting;
      await mongoose.disconnect();
    },
  };
}

async function connectWithRetry(uri: string, logger: Logger, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
      logger.info('MongoDB connected');
      return;
    } catch (error) {
      if (signal.aborted) return;
      const reason = error instanceof Error ? error.name : 'Unknown error';
      logger.warn({ reason }, 'MongoDB connection failed, retrying');
      await delay(RETRY_DELAY_MS, undefined, { signal }).catch(() => undefined);
    }
  }
}
