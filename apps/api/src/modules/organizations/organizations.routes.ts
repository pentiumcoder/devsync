import { changeRoleSchema, organizationInputSchema, pageQuerySchema } from '@devsync/shared';
import { Router } from 'express';
import { parseId, parseInput } from '../../http/validation.js';
import { listAuditLog } from '../audit/audit.service.js';
import { getAuth, requireAuth } from '../auth/auth.middleware.js';
import { organizationInvitationRoutes } from '../invitations/invitations.routes.js';
import * as membersService from './members.service.js';
import * as organizationsService from './organizations.service.js';
import { getTenant, loadTenant, requirePermission } from './tenant.middleware.js';

export function organizationRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json({ organizations: await organizationsService.listOrganizations(getAuth(req).user) });
  });

  router.post('/', async (req, res) => {
    const input = parseInput(organizationInputSchema, req.body);
    const organization = await organizationsService.createOrganization(getAuth(req).user, input);
    res.status(201).json({ organization });
  });

  // Everything below belongs to one organization and needs membership of it.
  const tenant = Router({ mergeParams: true });
  router.use('/:organizationId', loadTenant, tenant);

  tenant.get('/', requirePermission('organization:read'), (req, res) => {
    const { organization, role } = getTenant(req);
    res.json({ organization: organizationsService.toOrganization(organization, role) });
  });

  tenant.patch('/', requirePermission('organization:update'), async (req, res) => {
    const input = parseInput(organizationInputSchema, req.body);
    const organization = await organizationsService.renameOrganization(getTenant(req), input);
    res.json({ organization });
  });

  tenant.get('/members', requirePermission('members:read'), async (req, res) => {
    const page = parseInput(pageQuerySchema, req.query);
    res.json(await membersService.listMembers(getTenant(req), page));
  });

  tenant.patch('/members/:userId', requirePermission('members:manage'), async (req, res) => {
    const { role } = parseInput(changeRoleSchema, req.body);
    await membersService.changeRole(getTenant(req), parseId(req.params.userId), role);
    res.status(204).end();
  });

  // The service decides, because members may always remove themselves.
  tenant.delete('/members/:userId', async (req, res) => {
    await membersService.removeMember(getTenant(req), parseId(req.params.userId));
    res.status(204).end();
  });

  tenant.get('/audit-log', requirePermission('audit:read'), async (req, res) => {
    const page = parseInput(pageQuerySchema, req.query);
    res.json(await listAuditLog(getTenant(req).organization._id, page));
  });

  tenant.use('/invitations', requirePermission('members:manage'), organizationInvitationRoutes());

  return router;
}
