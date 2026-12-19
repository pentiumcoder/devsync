import { readinessSchema } from '@devsync/shared';
import { afterEach, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/logger.js';
import { startServer, type RunningServer } from '../src/server.js';

const env = {
  NODE_ENV: 'test',
  PORT: '0',
  MONGODB_URI:
    process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27018/devsync_test?directConnection=true',
  // Database 2, because this starts a job worker that would take an open app's jobs.
  REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6380/2',
};
// Port 1 is reserved, so nothing answers there.
const unreachable = {
  MONGODB_URI: 'mongodb://127.0.0.1:1/devsync_test',
  REDIS_URL: 'redis://127.0.0.1:1',
};

let server: RunningServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function start(overrides: Partial<typeof env> = {}) {
  server = await startServer(loadConfig({ ...env, ...overrides }), createLogger('silent'));
  if (!server.url) throw new Error('The server is not listening');
  return { ...server, url: server.url };
}

async function getReadiness(url: string) {
  const response = await fetch(`${url}/api/v1/health/ready`);
  return { status: response.status, body: readinessSchema.parse(await response.json()) };
}

it('becomes ready with real MongoDB and Redis', async () => {
  const { url } = await start();
  await vi.waitFor(async () => expect((await getReadiness(url)).status).toBe(200), {
    timeout: 10_000,
    interval: 100,
  });
  const { body } = await getReadiness(url);
  expect(body.dependencies).toMatchObject([
    { name: 'mongodb', status: 'up' },
    { name: 'redis', status: 'up' },
  ]);
});

it('starts, reports 503 and shuts down when both dependencies are unreachable', async () => {
  const running = await start(unreachable);
  const { status, body } = await getReadiness(running.url);
  expect(status).toBe(503);
  expect(body.dependencies.map((d) => d.status)).toEqual(['down', 'down']);

  await running.close();
  server = undefined;
  await expect(fetch(`${running.url}/api/v1/health`)).rejects.toThrow();
});
