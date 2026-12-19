import {
  changeRoleSchema,
  organizationInputSchema,
  pageQuerySchema,
  pullRequestQuerySchema,
  workflowRunQuerySchema,
} from '@devsync/shared';
import { Router } from 'express';
import { parseId, parseInput } from '../../http/validation.js';
import { listAuditLog } from '../audit/audit.service.js';
import { getAuth, requireAuth } from '../auth/auth.middleware.js';
import { getDashboard } from '../dashboard/dashboard.service.js';
import type { GitHubClient } from '../github/github-client.js';
import { organizationGithubRoutes } from '../github/github.routes.js';
import { organizationInvitationRoutes } from '../invitations/invitations.routes.js';
import type { JobQueue } from '../jobs/job-queue.js';
import * as pullRequestsService from '../pull-requests/pull-requests.service.js';
import { repositoryRoutes } from '../repositories/repositories.routes.js';
import * as workflowRunsService from '../workflow-runs/workflow-runs.service.js';
import * as membersService from './members.service.js';
import * as organizationsService from './organizations.service.js';
import { getTenant, loadTenant, requirePermission } from './tenant.middleware.js';

export function organizationRoutes(github: GitHubClient | null, jobs: JobQueue): Router {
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

  tenant.use(
    '/github',
    requirePermission('integrations:manage'),
    organizationGithubRoutes(github, jobs),
  );
  tenant.use('/repositories', repositoryRoutes(jobs));

  const canReadRepositories = requirePermission('repositories:read');

  tenant.get('/dashboard', canReadRepositories, async (req, res) => {
    res.json(await getDashboard(getTenant(req)));
  });

  tenant.get('/pull-requests', canReadRepositories, async (req, res) => {
    const query = parseInput(pullRequestQuerySchema, req.query);
    res.json(await pullRequestsService.listPullRequests(getTenant(req), query));
  });

  tenant.get('/pull-requests/:pullRequestId', canReadRepositories, async (req, res) => {
    const id = parseId(req.params.pullRequestId);
    res.json({ pullRequest: await pullRequestsService.getPullRequest(getTenant(req), id) });
  });

  tenant.get('/workflow-runs', canReadRepositories, async (req, res) => {
    const query = parseInput(workflowRunQuerySchema, req.query);
    res.json(await workflowRunsService.listWorkflowRuns(getTenant(req), query));
  });

  tenant.get('/workflow-runs/:workflowRunId', canReadRepositories, async (req, res) => {
    const id = parseId(req.params.workflowRunId);
    res.json({ workflowRun: await workflowRunsService.getWorkflowRun(getTenant(req), id) });
  });

  return router;
}
