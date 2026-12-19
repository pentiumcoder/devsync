import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { createLogger } from '../logger.js';
import { createOpenApiDocument, operations } from './openapi.js';

const app = createApp({
  config: loadConfig({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://unused',
    REDIS_URL: 'redis://unused',
  }),
  logger: createLogger('silent'),
  probes: [],
  github: null,
  jobs: {
    enqueue: () => Promise.resolve(),
    startSchedules: () => Promise.resolve(),
    close: () => Promise.resolve(),
  },
});

describe('API documentation', () => {
  it('describes each endpoint once', () => {
    const names = operations.map(({ method, path }) => `${method} ${path}`);
    expect(new Set(names).size).toBe(names.length);
  });

  // Organization endpoints need a real member, so an integration test checks those.
  it.each(operations.filter(({ path }) => !path.startsWith('/organizations/')))(
    'matches the app for $method $path',
    async ({ method, path, isPublic }) => {
      const address = `/api/v1${path.replace(/\{\w+\}/g, 'a'.repeat(24))}`;
      const response = await request(app)[method](address).send({});
      expect(response.status).not.toBe(404);
      if (!isPublic) expect(response.status).toBe(401);
    },
  );

  it('is served with a page for reading it', async () => {
    const json = await request(app).get('/api/docs/openapi.json').expect(200);
    expect(json.body).toEqual(JSON.parse(JSON.stringify(createOpenApiDocument())));
    const page = await request(app).get('/api/docs/').expect(200);
    expect(page.text).toContain('DevSync API');
  });
});
