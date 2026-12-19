import type { NotificationPage, NotificationQuery } from '@devsync/shared';
import type { Types } from 'mongoose';
import { notFound } from '../../http/errors.js';
import { toPage } from '../../http/pagination.js';
import type { AuthContext } from '../auth/auth.service.js';
import { MembershipModel } from '../organizations/membership.model.js';
import { OrganizationModel } from '../organizations/organization.model.js';
import { visibleTo } from '../repositories/repository-access.js';
import { RepositoryModel } from '../repositories/repository.model.js';
import { NotificationModel } from './notification.model.js';

type User = AuthContext['user'];

/**
 * Checks access again each time, so someone who leaves an organization or loses access
 * to a repository also stops seeing its old notifications.
 */
async function ownVisible(user: User) {
  const organizationIds = await MembershipModel.distinct('organizationId', {
    userId: user._id,
  });
  const repositories = await RepositoryModel.find({
    $and: [{ organizationId: { $in: organizationIds }, isTracked: true }, await visibleTo(user)],
  })
    .select('_id')
    .lean();
  return {
    userId: user._id,
    repositoryId: { $in: repositories.map((repository) => repository._id) },
  };
}

export async function listNotifications(
  user: User,
  { unread, cursor, limit }: NotificationQuery,
): Promise<NotificationPage> {
  const records = await NotificationModel.find({
    ...(await ownVisible(user)),
    ...(unread && { readAt: null }),
    ...(cursor && { _id: { $lt: cursor } }),
  })
    .sort({ _id: -1 })
    .limit(limit + 1)
    .lean();
  const { items, nextCursor } = toPage(records, limit);

  const organizations = await OrganizationModel.find({
    _id: { $in: items.map((item) => item.organizationId) },
  })
    .select('slug')
    .lean();
  const slugs = new Map(organizations.map(({ _id, slug }) => [_id.toString(), slug]));

  return {
    notifications: items.map(({ _id, type, organizationId, details, readAt, createdAt }) => ({
      id: _id.toString(),
      type,
      organizationSlug: slugs.get(organizationId.toString()) ?? '',
      details: {
        repositoryName: details.repositoryName,
        title: details.title,
        targetId: details.targetId,
        number: details.number,
        actorLogin: details.actorLogin ?? null,
        ...(details.reviewState && { reviewState: details.reviewState }),
        ...(details.branch && { branch: details.branch }),
      },
      isRead: readAt != null,
      createdAt: createdAt.toISOString(),
    })),
    nextCursor,
  };
}

export async function countUnread(user: User): Promise<number> {
  return NotificationModel.countDocuments({ ...(await ownVisible(user)), readAt: null });
}

export async function markRead(user: User, notificationId: Types.ObjectId): Promise<void> {
  const filter = { _id: notificationId, userId: user._id };
  if (!(await NotificationModel.exists(filter))) throw notFound();
  await NotificationModel.updateOne({ ...filter, readAt: null }, { readAt: new Date() });
}

export async function markAllRead(user: User): Promise<void> {
  await NotificationModel.updateMany({ userId: user._id, readAt: null }, { readAt: new Date() });
}
