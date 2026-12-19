import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { DependencyProbe } from '../modules/health/health.service.js';

export interface RedisService {
  probe: DependencyProbe;
  close: () => Promise<void>;
}

/** The client reconnects by itself. Commands fail at once while it is offline. */
export function startRedis(url: string, logger: Logger): RedisService {
  const client = new Redis(url, { enableOfflineQueue: false });
  client.on('ready', () => logger.info('Redis connected'));
  client.on('error', (error: NodeJS.ErrnoException) =>
    logger.warn({ reason: error.code ?? error.name }, 'Redis connection error'),
  );

  return {
    probe: { name: 'redis', ping: () => client.ping() },
    close: async () => {
      if (client.status === 'ready') await client.quit();
      else client.disconnect();
    },
  };
}
