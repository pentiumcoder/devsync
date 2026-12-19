import { notificationQuerySchema } from '@devsync/shared';
import { Router } from 'express';
import { parseId, parseInput } from '../../http/validation.js';
import { getAuth, requireAuth } from '../auth/auth.middleware.js';
import * as notificationsService from './notifications.service.js';

export function notificationRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const query = parseInput(notificationQuerySchema, req.query);
    res.json(await notificationsService.listNotifications(getAuth(req).user, query));
  });

  router.get('/unread-count', async (req, res) => {
    res.json({ count: await notificationsService.countUnread(getAuth(req).user) });
  });

  router.post('/read-all', async (req, res) => {
    await notificationsService.markAllRead(getAuth(req).user);
    res.status(204).end();
  });

  router.patch('/:notificationId/read', async (req, res) => {
    await notificationsService.markRead(getAuth(req).user, parseId(req.params.notificationId));
    res.status(204).end();
  });

  return router;
}
