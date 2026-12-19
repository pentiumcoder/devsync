import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { Config } from './config.js';
import { blockCrossSiteWrites } from './http/cross-site.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { requestLogger } from './http/request-logger.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import type { DependencyProbe } from './modules/health/health.service.js';
import { invitationRoutes } from './modules/invitations/invitations.routes.js';
import { organizationRoutes } from './modules/organizations/organizations.routes.js';

interface AppDependencies {
  config: Pick<Config, 'NODE_ENV' | 'AUTH_RATE_LIMIT' | 'TRUST_PROXY'>;
  logger: Logger;
  probes: DependencyProbe[];
}

export function createApp({ config, logger, probes }: AppDependencies): Express {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY);
  app.set('secure cookies', config.NODE_ENV === 'production');

  app.use(requestLogger(logger));
  app.use(helmet());
  app.use('/api/v1/health', healthRoutes(probes));

  app.use(blockCrossSiteWrites);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use((_req, res, next) => {
    // Responses are private to the signed-in user.
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use('/api/v1/auth', authRoutes(config.AUTH_RATE_LIMIT));
  app.use('/api/v1/organizations', organizationRoutes());
  app.use('/api/v1/invitations', invitationRoutes());

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
