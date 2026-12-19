import type {
  CreatedInvitation,
  Invitation,
  InvitationInput,
  InvitationPreview,
  Organization,
} from '@devsync/shared';
import type { Types } from 'mongoose';
import { AppError, notFound } from '../../http/errors.js';
import { createSecretToken, hashToken } from '../../http/secret-token.js';
import mongoose from '../../infrastructure/mongoose.js';
import { recordAudit } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.service.js';
import { UserModel } from '../auth/user.model.js';
import { MembershipModel } from '../organizations/membership.model.js';
import { OrganizationModel } from '../organizations/organization.model.js';
import { toOrganization } from '../organizations/organizations.service.js';
import type { TenantContext } from '../organizations/tenant.middleware.js';
import { InvitationModel, type InvitationRecord } from './invitation.model.js';

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_INVITATIONS_LISTED = 100;

function toInvitation({ _id, email, role, expiresAt }: InvitationRecord): Invitation {
  return { id: _id.toString(), email, role, expiresAt: expiresAt.toISOString() };
}

export async function listInvitations({ organization }: TenantContext): Promise<Invitation[]> {
  const invitations = await InvitationModel.find({
    organizationId: organization._id,
    expiresAt: { $gt: new Date() },
  })
    .sort({ _id: -1 })
    .limit(MAX_INVITATIONS_LISTED)
    .lean();
  return invitations.map(toInvitation);
}

/** Inviting the same address again replaces the old invitation, so its link stops working. */
export async function createInvitation(
  { actor, organization }: TenantContext,
  { email, role }: InvitationInput,
): Promise<CreatedInvitation> {
  const organizationId = organization._id;
  const user = await UserModel.findOne({ email }).lean();
  if (user && (await MembershipModel.exists({ organizationId, userId: user._id }))) {
    const message = 'This person is already a member.';
    throw new AppError(409, 'ALREADY_MEMBER', message, [{ path: 'email', message }]);
  }

  const token = createSecretToken();
  const invitation = await mongoose.connection.transaction(async (session) => {
    const record = await InvitationModel.findOneAndUpdate(
      { organizationId, email },
      {
        role,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + INVITATION_LIFETIME_MS),
      },
      { upsert: true, returnDocument: 'after', session },
    ).lean();
    await recordAudit(
      { organizationId, actor, action: 'invitation.created', details: { subject: email, role } },
      session,
    );
    return toInvitation(record);
  });
  return { invitation, token };
}

export async function revokeInvitation(
  { actor, organization }: TenantContext,
  invitationId: Types.ObjectId,
): Promise<void> {
  const organizationId = organization._id;
  await mongoose.connection.transaction(async (session) => {
    const invitation = await InvitationModel.findOneAndDelete(
      { _id: invitationId, organizationId },
      { session },
    ).lean();
    if (!invitation) throw notFound();
    await recordAudit(
      {
        organizationId,
        actor,
        action: 'invitation.revoked',
        details: { subject: invitation.email, role: invitation.role },
      },
      session,
    );
  });
}

export async function previewInvitation(token: string): Promise<InvitationPreview> {
  const invitation = await InvitationModel.findOne(openInvitation(token)).lean();
  const organization =
    invitation && (await OrganizationModel.findById(invitation.organizationId).lean());
  if (!organization) throw invitationNotValid();
  return {
    organizationName: organization.name,
    email: invitation.email,
    role: invitation.role,
  };
}

export async function acceptInvitation(
  user: AuthContext['user'],
  token: string,
): Promise<Organization> {
  return mongoose.connection.transaction(async (session) => {
    const invitation = await InvitationModel.findOneAndDelete(openInvitation(token), {
      session,
    }).lean();
    if (!invitation) throw invitationNotValid();
    // Throwing undoes the deletion, so the right person can still use the link.
    if (invitation.email !== user.email) {
      throw new AppError(
        403,
        'WRONG_ACCOUNT',
        'This invitation was sent to a different email address.',
      );
    }

    const { organizationId, role } = invitation;
    const organization = await OrganizationModel.findById(organizationId).session(session).lean();
    if (!organization) throw invitationNotValid();

    const existing = await MembershipModel.findOne({ organizationId, userId: user._id })
      .session(session)
      .lean();
    if (existing) return toOrganization(organization, existing.role);

    await MembershipModel.create([{ organizationId, userId: user._id, role }], { session });
    await recordAudit(
      {
        organizationId,
        actor: user,
        action: 'member.joined',
        details: { subject: user.displayName, role },
      },
      session,
    );
    return toOrganization(organization, role);
  });
}

function openInvitation(token: string) {
  return { tokenHash: hashToken(token), expiresAt: { $gt: new Date() } };
}

function invitationNotValid(): AppError {
  return new AppError(
    404,
    'INVITATION_NOT_VALID',
    'This invitation is no longer valid. Ask an admin for a new link.',
  );
}
