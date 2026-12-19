import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { requestLogger } from './http/request-logger.js';
import { healthRoutes } from './modules/health/health.routes.js';
import type { DependencyProbe } from './modules/health/health.service.js';

interface AppDependencies {
  logger: Logger;
  probes: DependencyProbe[];
}

export function createApp({ logger, probes }: AppDependencies): Express {
  const app = express();

  app.use(requestLogger(logger));
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1/health', healthRoutes(probes));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
