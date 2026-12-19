import { invitationInputSchema, invitationTokenSchema } from '@devsync/shared';
import { Router } from 'express';
import { parseId, parseInput } from '../../http/validation.js';
import { getAuth, requireAuth } from '../auth/auth.middleware.js';
import { getTenant } from '../organizations/tenant.middleware.js';
import * as invitationsService from './invitations.service.js';

/** For admins. Mounted below an organization, which checks membership and permission. */
export function organizationInvitationRoutes(): Router {
  const router = Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    res.json({ invitations: await invitationsService.listInvitations(getTenant(req)) });
  });

  router.post('/', async (req, res) => {
    const input = parseInput(invitationInputSchema, req.body);
    res.status(201).json(await invitationsService.createInvitation(getTenant(req), input));
  });

  router.delete('/:invitationId', async (req, res) => {
    await invitationsService.revokeInvitation(getTenant(req), parseId(req.params.invitationId));
    res.status(204).end();
  });

  return router;
}

/** For the invited person. The token travels in the body to keep it out of logs. */
export function invitationRoutes(): Router {
  const router = Router();

  router.post('/preview', async (req, res) => {
    const { token } = parseInput(invitationTokenSchema, req.body);
    res.json(await invitationsService.previewInvitation(token));
  });

  router.post('/accept', requireAuth, async (req, res) => {
    const { token } = parseInput(invitationTokenSchema, req.body);
    const organization = await invitationsService.acceptInvitation(getAuth(req).user, token);
    res.json({ organization });
  });

  return router;
}
