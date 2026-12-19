import type { ErrorResponse } from '@devsync/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { isDatabaseUnavailable } from '../infrastructure/mongoose.js';

/** An expected failure whose message is safe to show to the client. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: ErrorResponse['error']['fields'],
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function notFound(): AppError {
  return new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
}

export function forbidden(): AppError {
  return new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.');
}

/** For operations that need GitHub on a server without GitHub App credentials. */
export function githubNotConfigured(): AppError {
  return new AppError(503, 'GITHUB_NOT_CONFIGURED', 'GitHub is not set up on this server yet.');
}

export const notFoundHandler: RequestHandler = () => {
  throw notFound();
};

export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const appError = toAppError(error);
  if (appError.status >= 500) req.log.error({ err: error }, 'Request failed');

  const body: ErrorResponse = {
    error: {
      code: appError.code,
      message: appError.message,
      requestId: typeof req.id === 'string' ? req.id : 'unknown',
      ...(appError.fields && { fields: appError.fields }),
    },
  };
  res.status(appError.status).json(body);
};

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  // Express's JSON body parser reports bad input through these error types.
  const type = error instanceof Error && 'type' in error ? error.type : undefined;
  if (type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
  }
  if (type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');
  }
  if (isDatabaseUnavailable(error)) {
    return new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'The service is temporarily unavailable. Please try again shortly.',
    );
  }
  return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
}
