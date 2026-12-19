import { z } from 'zod';

export const dependencyStatusSchema = z.object({
  name: z.enum(['mongodb', 'redis']),
  status: z.enum(['up', 'down']),
  latencyMs: z.number().nonnegative().nullable(),
});

export const readinessSchema = z.object({
  status: z.enum(['ready', 'degraded']),
  checkedAt: z.iso.datetime(),
  dependencies: z.array(dependencyStatusSchema),
});

export type DependencyStatus = z.infer<typeof dependencyStatusSchema>;
export type Readiness = z.infer<typeof readinessSchema>;
