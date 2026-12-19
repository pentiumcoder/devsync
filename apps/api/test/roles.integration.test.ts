import { invitationListSchema } from '@devsync/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorCode, invite, startTestApi, type SignedInUser, type TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await startTestApi();
});
afterAll(() => api.close());

const path = (orgId: string, rest = '') => `/api/v1/organizations/${orgId}${rest}`;

// ─── non-admin roles ──────────────────────────────────────────────────────────

describe.each(['lead', 'developer', 'viewer'] as const)('%s', (role) => {
  let admin: SignedInUser;
  let member: SignedInUser;
  let orgId: string;
  let pendingInvitationId: string;

  beforeAll(async () => {
    admin = await api.signUp(`Admin-${role}`);
    const org = await api.createOrganization(admin, `${role} Org`);
    orgId = org.id;
    member = await api.addMember(admin, orgId, `Member-${role}`, role);

    // create a pending invitation so the revoke test has something to target
    const outside = await api.signUp(`Outside-${role}`);
    await invite(admin.agent, orgId, outside.user.email, 'developer');
    const listRes = await admin.agent.get(path(orgId, '/invitations')).expect(200);
    pendingInvitationId = invitationListSchema.parse(listRes.body).invitations[0]!.id;
  });

  // organization:read → everyone
  it('can read the organization', () => member.agent.get(path(orgId)).expect(200));

  // members:read → everyone
  it('can list members', () => member.agent.get(path(orgId, '/members')).expect(200));

  // organization:update → admin only
  it('cannot update the organization', async () => {
    const res = await member.agent.patch(path(orgId)).send({ name: 'Hijacked' }).expect(403);
    expect(errorCode(res)).toBe('FORBIDDEN');
  });

  // members:manage (role change) → admin only
  it('cannot change a member role', async () => {
    const res = await member.agent
      .patch(path(orgId, `/members/${member.user.id}`))
      .send({ role: 'admin' })
      .expect(403);
    expect(errorCode(res)).toBe('FORBIDDEN');
  });

  // members:manage (remove others) → admin only; self-leave is tested separately
  it('cannot remove another member', async () => {
    const res = await member.agent.delete(path(orgId, `/members/${admin.user.id}`)).expect(403);
    expect(errorCode(res)).toBe('FORBIDDEN');
  });

  // any member may leave their own organization
  it('can leave the organization', async () => {
    const leaver = await api.addMember(admin, orgId, `Leaver-${role}`, role);
    await leaver.agent.delete(path(orgId, `/members/${leaver.user.id}`)).expect(204);
    // after leaving, the org is invisible to them
    await leaver.agent.get(path(orgId)).expect(404);
  });

  // audit:read → admin only
  it('cannot read the audit log', async () => {
    const res = await member.agent.get(path(orgId, '/audit-log')).expect(403);
    expect(errorCode(res)).toBe('FORBIDDEN');
  });

  // members:manage (list invitations) → admin only
  it('cannot list invitations', async () => {
    const res = await member.agent.get(path(orgId, '/invitations')).expect(403);
    expect(errorCode(res)).toBe('FORBIDDEN');
  });

  // members:manage (create invitation) → admin only
  it('cannot create an invitation', async () => {
    const res = await member.agent
      .post(path(orgId, '/invitations'))
      .send({ email: `blocked-${role}@example.test`, role: 'viewer' })
      .expect(403);
    expect(errorCode(res)).toBe('FORBIDDEN');
  });

  // members:manage (revoke invitation) → admin only
  it('cannot revoke an invitation', async () => {
    const res = await member.agent
      .delete(path(orgId, `/invitations/${pendingInvitationId}`))
      .expect(403);
    expect(errorCode(res)).toBe('FORBIDDEN');
  });
});

// ─── admin role ───────────────────────────────────────────────────────────────

describe('admin', () => {
  let admin: SignedInUser;
  let member: SignedInUser;
  let orgId: string;

  beforeAll(async () => {
    admin = await api.signUp('Admin-admin');
    const org = await api.createOrganization(admin, 'Admin Org');
    orgId = org.id;
    member = await api.addMember(admin, orgId, 'Developer-admin', 'developer');
  });

  // organization:read
  it('can read the organization', () => admin.agent.get(path(orgId)).expect(200));

  // organization:update
  it('can update the organization', () =>
    admin.agent.patch(path(orgId)).send({ name: 'Admin Org Renamed' }).expect(200));

  // members:read
  it('can list members', () => admin.agent.get(path(orgId, '/members')).expect(200));

  // members:manage (role change)
  it('can change a member role', () =>
    admin.agent
      .patch(path(orgId, `/members/${member.user.id}`))
      .send({ role: 'lead' })
      .expect(204));

  // members:manage (remove)
  it('can remove a member', async () => {
    const removable = await api.addMember(admin, orgId, 'Removable', 'viewer');
    await admin.agent.delete(path(orgId, `/members/${removable.user.id}`)).expect(204);
  });

  // audit:read
  it('can read the audit log', () => admin.agent.get(path(orgId, '/audit-log')).expect(200));

  // members:manage (create invitation)
  it('can create an invitation', async () => {
    const outside = await api.signUp('Invited');
    await admin.agent
      .post(path(orgId, '/invitations'))
      .send({ email: outside.user.email, role: 'viewer' })
      .expect(201);
  });

  // members:manage (list invitations)
  it('can list invitations', () => admin.agent.get(path(orgId, '/invitations')).expect(200));

  // members:manage (revoke invitation)
  it('can revoke an invitation', async () => {
    const outside = await api.signUp('Revokable');
    await invite(admin.agent, orgId, outside.user.email, 'developer');
    const listRes = await admin.agent.get(path(orgId, '/invitations')).expect(200);
    const { invitations } = invitationListSchema.parse(listRes.body);
    await admin.agent.delete(path(orgId, `/invitations/${invitations[0]!.id}`)).expect(204);
  });
});
