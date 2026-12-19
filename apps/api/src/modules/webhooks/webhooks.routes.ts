import express, { Router } from 'express';
import type { Logger } from 'pino';
import { AppError, githubNotConfigured } from '../../http/errors.js';
import type { JobQueue } from '../jobs/job-queue.js';
import { receiveDelivery } from './deliveries.service.js';
import { isValidSignature } from './signature.js';

interface WebhookOptions {
  /** Undefined when GitHub is not configured. */
  secret: string | undefined;
  jobs: JobQueue;
  logger: Logger;
}

/**
 * Receives events from GitHub. The signature covers the exact bytes sent, so this must
 * be mounted before anything that parses the body.
 */
export function webhookRoutes({ secret, jobs, logger }: WebhookOptions): Router {
  const router = Router();

  // GitHub never sends more than 25 MB.
  router.post('/github', express.raw({ type: () => true, limit: '25mb' }), async (req, res) => {
    if (!secret) throw githubNotConfigured();
    const body: unknown = req.body;
    if (
      !Buffer.isBuffer(body) ||
      !isValidSignature(body, req.headers['x-hub-signature-256'], secret)
    ) {
      throw new AppError(401, 'INVALID_SIGNATURE', 'The signature does not match.');
    }
    const deliveryId = req.headers['x-github-delivery'];
    const eventType = req.headers['x-github-event'];
    if (
      typeof deliveryId !== 'string' ||
      typeof eventType !== 'string' ||
      !/^[\w-]{1,100}$/.test(deliveryId) ||
      !/^\w{1,100}$/.test(eventType)
    ) {
      throw new AppError(400, 'INVALID_HEADERS', 'The GitHub event headers are missing.');
    }

    const status = await receiveDelivery({ deliveryId, eventType, body }, jobs);
    logger.info({ deliveryId, eventType, status }, 'Webhook received');
    res.status(202).json({ status });
  });

  return router;
}
