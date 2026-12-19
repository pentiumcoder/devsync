import { z } from 'zod';

export const roleSchema = z.enum(['admin', 'lead', 'developer', 'viewer']);
export type Role = z.infer<typeof roleSchema>;

const everyone: readonly Role[] = roleSchema.options;

/** Which roles may do what inside an organization. The API enforces this table. */
export const permissions = {
  'organization:read': everyone,
  'organization:update': ['admin'],
  'members:read': everyone,
  'members:manage': ['admin'],
  'audit:read': ['admin'],
  'integrations:manage': ['admin'],
  'repositories:read': everyone,
  'repositories:manage': ['admin', 'lead'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof permissions;

export function can(role: Role, permission: Permission): boolean {
  const allowed: readonly Role[] = permissions[permission];
  return allowed.includes(role);
}
