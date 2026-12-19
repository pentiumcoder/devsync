import { errorResponseSchema, readinessSchema } from '@devsync/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import type { DependencyProbe } from './modules/health/health.service.js';

const config = loadConfig({
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://unused',
  REDIS_URL: 'redis://unused',
});
const idleJobs = {
  enqueue: () => Promise.resolve(),
  startSchedules: () => Promise.resolve(),
  close: () => Promise.resolve(),
};
const up = () => Promise.resolve();
const down = () => Promise.reject(new Error('connect ECONNREFUSED secret-host:27017'));

function setup(probes: DependencyProbe[] = []) {
  const logs: string[] = [];
  const logger = createLogger('info', { write: (line) => void logs.push(line) });
  return { app: createApp({ config, logger, probes, github: null, jobs: idleJobs }), logs };
}

describe('health endpoints', () => {
  it('reports ready when every dependency answers', async () => {
    const { app } = setup([
      { name: 'mongodb', ping: up },
      { name: 'redis', ping: up },
    ]);
    const response = await request(app).get('/api/v1/health/ready').expect(200);
    const readiness = readinessSchema.parse(response.body);
    expect(readiness.status).toBe('ready');
    expect(readiness.dependencies.map((d) => d.status)).toEqual(['up', 'up']);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns 503 and names the failed dependency without leaking the cause', async () => {
    const { app } = setup([
      { name: 'mongodb', ping: down },
      { name: 'redis', ping: up },
    ]);
    const response = await request(app).get('/api/v1/health/ready').expect(503);
    expect(readinessSchema.parse(response.body)).toMatchObject({
      status: 'degraded',
      dependencies: [
        { name: 'mongodb', status: 'down', latencyMs: null },
        { name: 'redis', status: 'up' },
      ],
    });
    expect(response.text).not.toContain('secret-host');
  });

  it('stays live when a dependency is down', async () => {
    const { app } = setup([{ name: 'mongodb', ping: down }]);
    await request(app).get('/api/v1/health').expect(200, { status: 'ok' });
  });
});

describe('error responses', () => {
  it('uses the standard shape for unknown routes', async () => {
    const response = await request(setup().app).get('/api/v1/nope').expect(404);
    const { error } = errorResponseSchema.parse(response.body);
    expect(error.code).toBe('NOT_FOUND');
    expect(error.requestId).toBe(response.headers['x-request-id']);
  });

  it('rejects malformed JSON', async () => {
    const response = await request(setup().app)
      .post('/api/v1/nope')
      .set('Content-Type', 'application/json')
      .send('{bad')
      .expect(400);
    expect(errorResponseSchema.parse(response.body).error.code).toBe('INVALID_JSON');
  });

  it('rejects oversized bodies', async () => {
    const response = await request(setup().app)
      .post('/api/v1/nope')
      .send({ text: 'x'.repeat(101 * 1024) })
      .expect(413);
    expect(errorResponseSchema.parse(response.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('request logging', () => {
  it('keeps a safe incoming request ID and replaces an unsafe one', async () => {
    const { app } = setup();
    const safe = await request(app).get('/api/v1/health').set('X-Request-Id', 'abc-12345');
    expect(safe.headers['x-request-id']).toBe('abc-12345');
    const unsafe = await request(app).get('/api/v1/health').set('X-Request-Id', 'bad id {}');
    expect(unsafe.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('does not log credentials or query strings', async () => {
    const { app, logs } = setup();
    await request(app)
      .get('/api/v1/health?token=query-secret')
      .set('Authorization', 'Bearer header-secret')
      .set('Cookie', 'session=cookie-secret');
    expect(logs.join('')).toContain('/api/v1/health');
    expect(logs.join('')).not.toMatch(/query-secret|header-secret|cookie-secret/);
  });
});
