import { z } from 'zod';
import { emailSchema } from './auth.js';
import { roleSchema } from './permissions.js';

export const organizationInputSchema = z.object({
  name: z.string().trim().min(2, 'Use at least 2 characters').max(60, 'Use 60 characters or fewer'),
});

export const organizationSchema = z.object({
  id: z.string(),
  /** True when the organization holds made-up sample data instead of real GitHub data. */
  isDemo: z.boolean(),
  name: z.string(),
  slug: z.string(),
  /** The signed-in user's role in this organization. */
  role: roleSchema,
});
export const organizationResponseSchema = z.object({ organization: organizationSchema });
export const organizationListSchema = z.object({ organizations: z.array(organizationSchema) });

export const memberSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  email: z.string(),
  role: roleSchema,
  joinedAt: z.iso.datetime(),
});
export const memberPageSchema = z.object({
  members: z.array(memberSchema),
  nextCursor: z.string().nullable(),
});
export const changeRoleSchema = z.object({ role: roleSchema });

export const invitationInputSchema = z.object({ email: emailSchema, role: roleSchema });
export const invitationSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: roleSchema,
  expiresAt: z.iso.datetime(),
});
export const invitationListSchema = z.object({ invitations: z.array(invitationSchema) });
/** The token is only ever returned here, when the invitation is created. */
export const createdInvitationSchema = z.object({
  invitation: invitationSchema,
  token: z.string(),
});

export const invitationTokenSchema = z.object({ token: z.string().min(1).max(100) });
export const invitationPreviewSchema = z.object({
  organizationName: z.string(),
  email: z.string(),
  role: roleSchema,
});

export type OrganizationInput = z.infer<typeof organizationInputSchema>;
export type Organization = z.infer<typeof organizationSchema>;
export type Member = z.infer<typeof memberSchema>;
export type MemberPage = z.infer<typeof memberPageSchema>;
export type InvitationInput = z.infer<typeof invitationInputSchema>;
export type Invitation = z.infer<typeof invitationSchema>;
export type CreatedInvitation = z.infer<typeof createdInvitationSchema>;
export type InvitationPreview = z.infer<typeof invitationPreviewSchema>;
