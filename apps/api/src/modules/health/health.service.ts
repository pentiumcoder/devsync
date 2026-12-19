import type { DependencyStatus, Readiness } from '@devsync/shared';

export interface DependencyProbe {
  name: DependencyStatus['name'];
  /** Resolves when the dependency answers and rejects when it does not. */
  ping: () => Promise<unknown>;
}

export async function checkReadiness(
  probes: DependencyProbe[],
  timeoutMs = 2000,
): Promise<Readiness> {
  const dependencies = await Promise.all(probes.map((probe) => checkProbe(probe, timeoutMs)));
  return {
    status: dependencies.every(({ status }) => status === 'up') ? 'ready' : 'degraded',
    checkedAt: new Date().toISOString(),
    dependencies,
  };
}

async function checkProbe(probe: DependencyProbe, timeoutMs: number): Promise<DependencyStatus> {
  const startedAt = performance.now();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Health check timed out')), timeoutMs);
  });
  try {
    await Promise.race([probe.ping(), timeout]);
    return {
      name: probe.name,
      status: 'up',
      latencyMs: Math.round(performance.now() - startedAt),
    };
  } catch {
    return { name: probe.name, status: 'down', latencyMs: null };
  } finally {
    clearTimeout(timer);
  }
}
