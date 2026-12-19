import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '@devsync/shared';
import { Router } from 'express';
import { limitRequests } from '../../http/rate-limit.js';
import { parseInput } from '../../http/validation.js';
import { getAuth, requireAuth } from './auth.middleware.js';
import * as authService from './auth.service.js';
import { clearSessionCookie, readSessionCookie, setSessionCookie } from './session-cookie.js';

export function authRoutes(rateLimit: number): Router {
  const router = Router();
  const limitRegistrations = limitRequests({ limit: rateLimit });
  const limitPasswordGuesses = limitRequests({ limit: rateLimit, failuresOnly: true });

  router.post('/register', limitRegistrations, async (req, res) => {
    const { user, token } = await authService.register(parseInput(registerSchema, req.body));
    setSessionCookie(req, res, token);
    res.status(201).json({ user });
  });

  router.post('/login', limitPasswordGuesses, async (req, res) => {
    const { user, token } = await authService.login(parseInput(loginSchema, req.body));
    setSessionCookie(req, res, token);
    res.json({ user });
  });

  router.post('/logout', async (req, res) => {
    const token = readSessionCookie(req);
    if (token) await authService.logout(token);
    clearSessionCookie(req, res);
    res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: authService.toUser(getAuth(req).user) });
  });

  router.patch('/me', requireAuth, async (req, res) => {
    const input = parseInput(updateProfileSchema, req.body);
    res.json({ user: await authService.updateProfile(getAuth(req), input) });
  });

  router.post('/password', requireAuth, limitPasswordGuesses, async (req, res) => {
    await authService.changePassword(getAuth(req), parseInput(changePasswordSchema, req.body));
    res.status(204).end();
  });

  return router;
}
