import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Logger } from 'pino';
import { createApp } from './app.js';
import type { Config } from './config.js';
import { startMongo } from './infrastructure/mongo.js';
import { startRedis } from './infrastructure/redis.js';

export interface RunningServer {
  url: string;
  /** Finishes open requests, then closes the database connections. */
  close: () => Promise<void>;
}

export async function startServer(config: Config, logger: Logger): Promise<RunningServer> {
  const mongo = startMongo(config.MONGODB_URI, logger);
  const redis = startRedis(config.REDIS_URL, logger);
  const closeDependencies = () => Promise.all([mongo.close(), redis.close()]);

  const server = createServer(createApp({ config, logger, probes: [mongo.probe, redis.probe] }));
  try {
    server.listen(config.PORT, config.HOST);
    await once(server, 'listening');
  } catch (error) {
    await closeDependencies();
    throw error;
  }

  const { port } = server.address() as AddressInfo;
  const url = `http://${config.HOST}:${port}`;
  logger.info({ url }, 'API listening');

  return {
    url,
    close: async () => {
      const closed = once(server, 'close');
      server.close();
      await closed;
      await closeDependencies();
    },
  };
}
