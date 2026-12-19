import type { CookieOptions, Request, Response } from 'express';
import { SESSION_LIFETIME_MS } from './auth.service.js';

// The __Host- prefix makes browsers insist on HTTPS and ignore copies set by subdomains.
const SECURE_NAME = '__Host-devsync_session';
const PLAIN_NAME = 'devsync_session';

const isSecure = (req: Request): boolean => req.app.get('secure cookies') === true;

function cookieOptions(req: Request): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: isSecure(req), path: '/' };
}

const cookieName = (req: Request): string => (isSecure(req) ? SECURE_NAME : PLAIN_NAME);

export function readSessionCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown>;
  const value = cookies[cookieName(req)];
  return typeof value === 'string' ? value : undefined;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  res.cookie(cookieName(req), token, { ...cookieOptions(req), maxAge: SESSION_LIFETIME_MS });
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(cookieName(req), cookieOptions(req));
}
