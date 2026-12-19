import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from './errors.js';

interface RateLimitOptions {
  limit: number;
  /** Only count requests that end in an error. */
  failuresOnly?: boolean;
}

/** Counts per client address in this process's memory, so each API instance counts alone. */
export function limitRequests({ limit, failuresOnly = false }: RateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    skipSuccessfulRequests: failuresOnly,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Please try again later.'));
    },
  });
}
