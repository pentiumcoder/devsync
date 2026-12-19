import { can, type MemberPage, type PageQuery, type Role } from '@devsync/shared';
import type { ClientSession, Types } from 'mongoose';
import { AppError, forbidden, notFound } from '../../http/errors.js';
import { toPage } from '../../http/pagination.js';
import mongoose from '../../infrastructure/mongoose.js';
import { recordAudit } from '../audit/audit.service.js';
import { UserModel } from '../auth/user.model.js';
import { MembershipModel } from './membership.model.js';
import { OrganizationModel } from './organization.model.js';
import type { TenantContext } from './tenant.middleware.js';

export async function listMembers(
  { organization }: TenantContext,
  { cursor, limit }: PageQuery,
): Promise<MemberPage> {
  const memberships = await MembershipModel.find({
    organizationId: organization._id,
    ...(cursor && { _id: { $gt: cursor } }),
  })
    .sort({ _id: 1 })
    .limit(limit + 1)
    .lean();

  const { items, nextCursor } = toPage(memberships, limit);
  const users = await UserModel.find({ _id: { $in: items.map((m) => m.userId) } }).lean();
  const usersById = new Map(users.map((user) => [user._id.toString(), user]));

  return {
    members: items.flatMap((membership) => {
      const userId = membership.userId.toString();
      const user = usersById.get(userId);
      if (!user) return [];
      return [
        {
          userId,
          displayName: user.displayName,
          email: user.email,
          role: membership.role,
          joinedAt: membership.createdAt.toISOString(),
        },
      ];
    }),
    nextCursor,
  };
}

export async function changeRole(
  { actor, organization }: TenantContext,
  userId: Types.ObjectId,
  role: Role,
): Promise<void> {
  const organizationId = organization._id;
  await mongoose.connection.transaction(async (session) => {
    await lockMembership(organizationId, session);
    const { membership, subject } = await findMember(organizationId, userId, session);
    if (membership.role === role) return;
    if (membership.role === 'admin') await requireAnotherAdmin(organizationId, session);

    await MembershipModel.updateOne({ _id: membership._id }, { role }, { session });
    await recordAudit(
      {
        organizationId,
        actor,
        action: 'member.role_changed',
        details: { subject, role, previousRole: membership.role },
      },
      session,
    );
  });
}

/** Anyone may leave. Removing someone else needs permission to manage members. */
export async function removeMember(
  { actor, organization, role }: TenantContext,
  userId: Types.ObjectId,
): Promise<void> {
  const isLeaving = userId.equals(actor._id);
  if (!isLeaving && !can(role, 'members:manage')) throw forbidden();

  const organizationId = organization._id;
  await mongoose.connection.transaction(async (session) => {
    await lockMembership(organizationId, session);
    const { membership, subject } = await findMember(organizationId, userId, session);
    if (membership.role === 'admin') await requireAnotherAdmin(organizationId, session);

    await MembershipModel.deleteOne({ _id: membership._id }, { session });
    await recordAudit(
      {
        organizationId,
        actor,
        action: isLeaving ? 'member.left' : 'member.removed',
        details: { subject, previousRole: membership.role },
      },
      session,
    );
  });
}

/**
 * Makes concurrent role changes and removals take turns. Without it, two admins
 * could demote each other at the same moment and leave nobody in charge.
 */
async function lockMembership(
  organizationId: Types.ObjectId,
  session: ClientSession,
): Promise<void> {
  await OrganizationModel.updateOne(
    { _id: organizationId },
    { $inc: { membershipRevision: 1 } },
    { session },
  );
}

async function findMember(
  organizationId: Types.ObjectId,
  userId: Types.ObjectId,
  session: ClientSession,
) {
  const membership = await MembershipModel.findOne({ organizationId, userId })
    .session(session)
    .lean();
  if (!membership) throw notFound();
  const user = await UserModel.findById(userId).session(session).lean();
  return { membership, subject: user?.displayName ?? 'Unknown user' };
}

async function requireAnotherAdmin(
  organizationId: Types.ObjectId,
  session: ClientSession,
): Promise<void> {
  const admins = await MembershipModel.countDocuments({ organizationId, role: 'admin' }).session(
    session,
  );
  if (admins < 2) {
    throw new AppError(
      409,
      'LAST_ADMIN',
      'An organization needs at least one admin. Make someone else an admin first.',
    );
  }
}
