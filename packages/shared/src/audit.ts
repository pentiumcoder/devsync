import { z } from 'zod';
import { roleSchema } from './permissions.js';

export const auditActionSchema = z.enum([
  'organization.created',
  'organization.renamed',
  'member.joined',
  'member.role_changed',
  'member.removed',
  'member.left',
  'invitation.created',
  'invitation.revoked',
  'github.connected',
  'github.disconnected',
  'repository.tracked',
  'repository.untracked',
]);

/** The only extra facts an entry may hold, so nothing sensitive can be logged by accident. */
export const auditDetailsSchema = z.object({
  /** The person, organization or repository affected, as named at the time. */
  subject: z.string().optional(),
  role: roleSchema.optional(),
  previousRole: roleSchema.optional(),
  previousName: z.string().optional(),
});

export const auditEntrySchema = z.object({
  id: z.string(),
  action: auditActionSchema,
  actorName: z.string(),
  details: auditDetailsSchema,
  createdAt: z.iso.datetime(),
});
export const auditPageSchema = z.object({
  entries: z.array(auditEntrySchema),
  nextCursor: z.string().nullable(),
});

export type AuditAction = z.infer<typeof auditActionSchema>;
export type AuditDetails = z.infer<typeof auditDetailsSchema>;
export type AuditEntry = z.infer<typeof auditEntrySchema>;
export type AuditPage = z.infer<typeof auditPageSchema>;
