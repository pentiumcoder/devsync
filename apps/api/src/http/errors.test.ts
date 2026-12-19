import { errorResponseSchema } from '@devsync/shared';
import express from 'express';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createLogger } from '../logger.js';
import { errorHandler } from './errors.js';
import { requestLogger } from './request-logger.js';

it('logs an unexpected error but hides its details from the client', async () => {
  const logs: string[] = [];
  const app = express();
  app.use(requestLogger(createLogger('info', { write: (line) => void logs.push(line) })));
  app.get('/boom', () => {
    throw new Error('internal detail');
  });
  app.use(errorHandler);

  const response = await request(app).get('/boom').expect(500);
  expect(errorResponseSchema.parse(response.body).error.code).toBe('INTERNAL_ERROR');
  expect(response.text).not.toContain('internal detail');
  expect(logs.join('')).toContain('internal detail');
});
