import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { Config } from './config.js';
import { blockCrossSiteWrites } from './http/cross-site.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { requestLogger } from './http/request-logger.js';
import { webAppRoutes } from './http/web-app.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import type { GitHubClient } from './modules/github/github-client.js';
import { githubAccountRoutes } from './modules/github/github.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import type { DependencyProbe } from './modules/health/health.service.js';
import { invitationRoutes } from './modules/invitations/invitations.routes.js';
import type { JobQueue } from './modules/jobs/job-queue.js';
import { notificationRoutes } from './modules/notifications/notifications.routes.js';
import { organizationRoutes } from './modules/organizations/organizations.routes.js';
import { webhookRoutes } from './modules/webhooks/webhooks.routes.js';
import { apiDocsRoutes } from './openapi/openapi.routes.js';

export interface AppDependencies {
  config: Pick<Config, 'NODE_ENV' | 'AUTH_RATE_LIMIT' | 'TRUST_PROXY' | 'WEB_DIST' | 'github'>;
  logger: Logger;
  probes: DependencyProbe[];
  github: GitHubClient | null;
  jobs: JobQueue;
}

export function createApp({ config, logger, probes, github, jobs }: AppDependencies): Express {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY);
  app.set('secure cookies', config.NODE_ENV === 'production');

  app.use(requestLogger(logger));
  // Plain http stays usable for running the production build on one's own computer.
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  app.use('/api/v1/health', healthRoutes(probes));
  app.use(
    '/api/v1/webhooks',
    webhookRoutes({ secret: config.github?.webhookSecret, jobs, logger }),
  );
  app.use('/api/docs', apiDocsRoutes());

  app.use('/api', blockCrossSiteWrites);
  app.use('/api', express.json({ limit: '100kb' }));
  app.use('/api', cookieParser());
  app.use('/api', (_req, res, next) => {
    // Responses are private to the signed-in user.
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use('/api/v1/auth', authRoutes(config.AUTH_RATE_LIMIT));
  app.use('/api/v1/organizations', organizationRoutes(github, jobs));
  app.use('/api/v1/invitations', invitationRoutes());
  app.use('/api/v1/github', githubAccountRoutes(github));
  app.use('/api/v1/notifications', notificationRoutes());

  if (config.WEB_DIST) app.use(webAppRoutes(config.WEB_DIST));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
