import {
  auditDetailsSchema,
  type AuditAction,
  type AuditDetails,
  type AuditPage,
  type PageQuery,
} from '@devsync/shared';
import type { ClientSession, Types } from 'mongoose';
import { toPage } from '../../http/pagination.js';
import type { AuthContext } from '../auth/auth.service.js';
import { AuditLogModel } from './audit-log.model.js';

interface AuditEvent {
  organizationId: Types.ObjectId;
  actor: AuthContext['user'];
  action: AuditAction;
  details?: AuditDetails;
}

/** Takes the transaction of the change it describes, so neither is saved without the other. */
export async function recordAudit(
  { organizationId, actor, action, details = {} }: AuditEvent,
  session: ClientSession,
): Promise<void> {
  const entry = {
    organizationId,
    actorId: actor._id,
    actorName: actor.displayName,
    action,
    details,
  };
  await AuditLogModel.create([entry], { session });
}

export async function listAuditLog(
  organizationId: Types.ObjectId,
  { cursor, limit }: PageQuery,
): Promise<AuditPage> {
  const records = await AuditLogModel.find({
    organizationId,
    ...(cursor && { _id: { $lt: cursor } }),
  })
    .sort({ _id: -1 })
    .limit(limit + 1)
    .lean();

  const { items, nextCursor } = toPage(records, limit);
  return {
    entries: items.map((record) => ({
      id: record._id.toString(),
      action: record.action,
      actorName: record.actorName,
      details: auditDetailsSchema.parse(record.details ?? {}),
      createdAt: record.createdAt.toISOString(),
    })),
    nextCursor,
  };
}
