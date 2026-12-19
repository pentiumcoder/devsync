import type { RequestHandler } from 'express';
import { AppError } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Blocks other websites from making changes with a signed-in user's cookie (CSRF).
 * Browsers describe where a request came from and pages cannot fake these headers.
 * Clients that send neither header are not browsers and carry no ambient cookie.
 */
export const blockCrossSiteWrites: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method) || isSameOrigin(req.headers)) {
    next();
    return;
  }
  throw new AppError(403, 'CROSS_SITE_REQUEST', 'Requests from other websites are not allowed.');
};

function isSameOrigin(headers: Parameters<RequestHandler>[0]['headers']): boolean {
  const fetchSite = headers['sec-fetch-site'];
  if (fetchSite !== undefined) return fetchSite === 'same-origin' || fetchSite === 'none';

  const { origin, host } = headers;
  if (origin === undefined) return true;
  return URL.canParse(origin) && new URL(origin).host === host;
}
