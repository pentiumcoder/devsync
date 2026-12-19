import { expect, it } from 'vitest';
import { checkReadiness } from './health.service.js';

it('treats a dependency that never answers as down', async () => {
  const readiness = await checkReadiness(
    [{ name: 'redis', ping: () => new Promise(() => undefined) }],
    20,
  );
  expect(readiness.status).toBe('degraded');
  expect(readiness.dependencies).toEqual([{ name: 'redis', status: 'down', latencyMs: null }]);
});
