import type { Request, RequestHandler } from 'express';
import { AppError } from '../../http/errors.js';
import { createRequestContext } from '../../http/request-context.js';
import { findSession, type AuthContext } from './auth.service.js';
import { readSessionCookie } from './session-cookie.js';

const authContext = createRequestContext<AuthContext>('The signed-in user');

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = readSessionCookie(req);
  const session = token ? await findSession(token) : null;
  if (!session) throw new AppError(401, 'NOT_SIGNED_IN', 'Please sign in to continue.');
  authContext.set(req, session);
  next();
};

export const getAuth = (req: Request): AuthContext => authContext.get(req);
