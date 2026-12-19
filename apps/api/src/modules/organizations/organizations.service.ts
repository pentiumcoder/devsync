import type { Organization, OrganizationInput } from '@devsync/shared';
import mongoose, { isDuplicateKeyError } from '../../infrastructure/mongoose.js';
import { recordAudit } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.service.js';
import { MembershipModel, type MembershipRecord } from './membership.model.js';
import { OrganizationModel, type OrganizationRecord } from './organization.model.js';
import { slugify, withRandomSuffix } from './slug.js';
import type { TenantContext } from './tenant.middleware.js';

const MAX_ORGANIZATIONS_LISTED = 100;

export function toOrganization(
  organization: Pick<OrganizationRecord, '_id' | 'name' | 'slug' | 'isDemo'>,
  role: MembershipRecord['role'],
): Organization {
  const { _id, name, slug, isDemo } = organization;
  return { id: _id.toString(), name, slug, isDemo, role };
}

export async function listOrganizations(user: AuthContext['user']): Promise<Organization[]> {
  const memberships = await MembershipModel.find({ userId: user._id })
    .sort({ _id: 1 })
    .limit(MAX_ORGANIZATIONS_LISTED)
    .lean();
  const organizations = await OrganizationModel.find({
    _id: { $in: memberships.map((membership) => membership.organizationId) },
  }).lean();

  const roles = new Map(memberships.map((m) => [m.organizationId.toString(), m.role]));
  return organizations
    .flatMap((organization) => {
      const role = roles.get(organization._id.toString());
      return role ? [toOrganization(organization, role)] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The creator becomes the first admin. */
export async function createOrganization(
  user: AuthContext['user'],
  { name }: OrganizationInput,
): Promise<Organization> {
  const slug = slugify(name);
  try {
    return await createWithSlug(user, name, slug);
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    return createWithSlug(user, name, withRandomSuffix(slug));
  }
}

function createWithSlug(
  user: AuthContext['user'],
  name: string,
  slug: string,
): Promise<Organization> {
  return mongoose.connection.transaction(async (session) => {
    const organization = new OrganizationModel({ name, slug, createdBy: user._id });
    await organization.save({ session });
    const organizationId = organization._id;
    await MembershipModel.create([{ organizationId, userId: user._id, role: 'admin' }], {
      session,
    });
    await recordAudit(
      { organizationId, actor: user, action: 'organization.created', details: { subject: name } },
      session,
    );
    return toOrganization(organization, 'admin');
  });
}

export async function renameOrganization(
  { actor, organization, role }: TenantContext,
  { name }: OrganizationInput,
): Promise<Organization> {
  if (name !== organization.name) {
    await mongoose.connection.transaction(async (session) => {
      await OrganizationModel.updateOne({ _id: organization._id }, { name }, { session });
      await recordAudit(
        {
          organizationId: organization._id,
          actor,
          action: 'organization.renamed',
          details: { subject: name, previousName: organization.name },
        },
        session,
      );
    });
  }
  return toOrganization({ ...organization, name }, role);
}
