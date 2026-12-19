import { Router } from 'express';
import { checkReadiness, type DependencyProbe } from './health.service.js';

export function healthRoutes(probes: DependencyProbe[]): Router {
  const router = Router();

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  /** Is the process running? Stays 200 when a dependency is down. */
  router.get('/', (_req, res) => {
    res.json({ status: 'ok' });
  });

  /** Can the process serve traffic? */
  router.get('/ready', async (_req, res) => {
    const readiness = await checkReadiness(probes);
    res.status(readiness.status === 'ready' ? 200 : 503).json(readiness);
  });

  return router;
}
