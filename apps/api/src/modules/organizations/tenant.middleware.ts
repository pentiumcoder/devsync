import { can, type Permission } from '@devsync/shared';
import type { Request, RequestHandler } from 'express';
import { forbidden, notFound } from '../../http/errors.js';
import { createRequestContext } from '../../http/request-context.js';
import { parseId } from '../../http/validation.js';
import { getAuth } from '../auth/auth.middleware.js';
import type { AuthContext } from '../auth/auth.service.js';
import { MembershipModel, type MembershipRecord } from './membership.model.js';
import { OrganizationModel, type OrganizationRecord } from './organization.model.js';

/** Proof that the signed-in user belongs to the organization. Services require it. */
export interface TenantContext {
  actor: AuthContext['user'];
  organization: OrganizationRecord;
  role: MembershipRecord['role'];
}

const tenantContext = createRequestContext<TenantContext>('The organization');

/**
 * Loads the organization named in the address if the user is a member of it.
 * Outsiders get "not found" so they cannot tell which organizations exist.
 */
export const loadTenant: RequestHandler = async (req, _res, next) => {
  const organizationId = parseId(req.params.organizationId);
  const { user } = getAuth(req);
  const membership = await MembershipModel.findOne({ organizationId, userId: user._id }).lean();
  const organization = membership && (await OrganizationModel.findById(organizationId).lean());
  if (!organization) throw notFound();

  tenantContext.set(req, { actor: user, organization, role: membership.role });
  next();
};

export function requirePermission(permission: Permission): RequestHandler {
  return (req, _res, next) => {
    if (!can(getTenant(req).role, permission)) throw forbidden();
    next();
  };
}

export const getTenant = (req: Request): TenantContext => tenantContext.get(req);
