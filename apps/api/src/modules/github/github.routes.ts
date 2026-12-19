import { chooseInstallationSchema, pageQuerySchema } from '@devsync/shared';
import { Router } from 'express';
import { z } from 'zod';
import { parseId, parseInput } from '../../http/validation.js';
import { getAuth, requireAuth } from '../auth/auth.middleware.js';
import type { JobQueue } from '../jobs/job-queue.js';
import { getTenant } from '../organizations/tenant.middleware.js';
import { listFailedDeliveries, retryDelivery } from '../webhooks/deliveries.service.js';
import type { GitHubClient } from './github-client.js';
import * as connectService from './github-connect.service.js';

const callbackSchema = z.object({
  state: z.string().min(1).max(200),
  /** Missing when the person pressed "Cancel" on GitHub. */
  code: z.string().min(1).max(200).optional(),
});

/** For admins. Mounted below an organization, which checks membership and permission. */
export function organizationGithubRoutes(github: GitHubClient | null, jobs: JobQueue): Router {
  const router = Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    res.json(await connectService.getStatus(getTenant(req), github));
  });

  router.post('/connect', async (req, res) => {
    const { actor, organization } = getTenant(req);
    res.json({ url: await connectService.startSignIn(actor, github, organization._id) });
  });

  router.get('/connect/:signInId', async (req, res) => {
    const signInId = parseId(req.params.signInId);
    res.json(await connectService.getConnectOptions(getTenant(req), signInId, github));
  });

  router.post('/connect/:signInId', async (req, res) => {
    const { installationId } = parseInput(chooseInstallationSchema, req.body);
    const signInId = parseId(req.params.signInId);
    await connectService.connectInstallation(getTenant(req), signInId, installationId, jobs);
    res.status(204).end();
  });

  router.delete('/connections/:connectionId', async (req, res) => {
    await connectService.disconnect(getTenant(req), parseId(req.params.connectionId));
    res.status(204).end();
  });

  router.get('/failed-deliveries', async (req, res) => {
    const page = parseInput(pageQuerySchema, req.query);
    res.json(await listFailedDeliveries(getTenant(req), page));
  });

  router.post('/failed-deliveries/:deliveryId/retry', async (req, res) => {
    await retryDelivery(getTenant(req), parseId(req.params.deliveryId), jobs);
    res.status(202).end();
  });

  return router;
}

/** For any signed-in user, about their own GitHub account. */
export function githubAccountRoutes(github: GitHubClient | null): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/link', async (req, res) => {
    res.json({ url: await connectService.startSignIn(getAuth(req).user, github) });
  });

  router.delete('/link', async (req, res) => {
    await connectService.unlinkAccount(getAuth(req).user);
    res.status(204).end();
  });

  // GitHub sends the browser here, so the answer is a page rather than JSON.
  router.get('/callback', async (req, res) => {
    const query = parseInput(callbackSchema, req.query);
    res.redirect(303, await connectService.finishSignIn(getAuth(req).user, github, query));
  });

  return router;
}
