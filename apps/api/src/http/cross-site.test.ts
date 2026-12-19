import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../logger.js';
import { blockCrossSiteWrites } from './cross-site.js';
import { errorHandler } from './errors.js';
import { requestLogger } from './request-logger.js';

const app = express();
app.use(requestLogger(createLogger('silent')));
app.use(blockCrossSiteWrites);
app.use((_req, res) => void res.status(204).end());
app.use(errorHandler);

describe('blockCrossSiteWrites', () => {
  it.each<[string, Record<string, string>]>([
    ['another site', { 'Sec-Fetch-Site': 'cross-site' }],
    ['a sibling subdomain', { 'Sec-Fetch-Site': 'same-site' }],
    ['a foreign origin', { Origin: 'https://evil.example', Host: 'devsync.example' }],
    ['an opaque origin', { Origin: 'null', Host: 'devsync.example' }],
  ])('blocks a write from %s', async (_name, headers) => {
    const response = await request(app).post('/').set(headers);
    expect(response.status).toBe(403);
  });

  it.each<[string, Record<string, string>]>([
    ['the same origin', { 'Sec-Fetch-Site': 'same-origin' }],
    ['a matching origin', { Origin: 'https://devsync.example', Host: 'devsync.example' }],
    ['a client that is not a browser', {}],
  ])('allows a write from %s', async (_name, headers) => {
    const response = await request(app).post('/').set(headers);
    expect(response.status).toBe(204);
  });

  it('allows reading from a link on another site', async () => {
    const response = await request(app).get('/').set('Sec-Fetch-Site', 'cross-site');
    expect(response.status).toBe(204);
  });
});
