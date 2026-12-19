import { readinessSchema, type Readiness } from '@devsync/shared';

const API_BASE = '/api/v1';

export async function getReadiness(signal?: AbortSignal): Promise<Readiness> {
  const response = await fetch(`${API_BASE}/health/ready`, { signal: signal ?? null });
  // 503 is an expected answer here: its body says which dependency is down.
  if (!response.ok && response.status !== 503) {
    throw new Error(`The API responded with status ${response.status}`);
  }
  return readinessSchema.parse(await response.json());
}
