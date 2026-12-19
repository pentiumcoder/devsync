import { repositoryQuerySchema, trackRepositorySchema } from '@devsync/shared';
import { Router } from 'express';
import { parseId, parseInput } from '../../http/validation.js';
import type { JobQueue } from '../jobs/job-queue.js';
import { getTenant, requirePermission } from '../organizations/tenant.middleware.js';
import * as repositoriesService from './repositories.service.js';

export function repositoryRoutes(jobs: JobQueue): Router {
  const router = Router({ mergeParams: true });
  const canRead = requirePermission('repositories:read');
  const canManage = requirePermission('repositories:manage');

  router.get('/', canRead, async (req, res) => {
    const query = parseInput(repositoryQuerySchema, req.query);
    res.json(await repositoriesService.listRepositories(getTenant(req), query));
  });

  router.post('/sync', canManage, async (req, res) => {
    await repositoriesService.requestRepositoryListSync(getTenant(req), jobs);
    res.status(202).end();
  });

  router.get('/:repositoryId', canRead, async (req, res) => {
    const repositoryId = parseId(req.params.repositoryId);
    res.json({ repository: await repositoriesService.getRepository(getTenant(req), repositoryId) });
  });

  router.patch('/:repositoryId', canManage, async (req, res) => {
    const { isTracked } = parseInput(trackRepositorySchema, req.body);
    const repositoryId = parseId(req.params.repositoryId);
    const tenant = getTenant(req);
    res.json({
      repository: await repositoriesService.setTracked(tenant, repositoryId, isTracked, jobs),
    });
  });

  router.post('/:repositoryId/sync', canManage, async (req, res) => {
    await repositoriesService.requestSync(getTenant(req), parseId(req.params.repositoryId), jobs);
    res.status(202).end();
  });

  return router;
}
