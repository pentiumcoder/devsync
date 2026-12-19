import {
  auditPageSchema,
  invitationListSchema,
  memberPageSchema,
  organizationListSchema,
  organizationResponseSchema,
} from '@devsync/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InvitationModel } from '../src/modules/invitations/invitation.model.js';
import { errorCode, invite, startTestApi, type SignedInUser, type TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await startTestApi();
});
afterAll(() => api.close());

const path = (organizationId: string, rest = '') =>
  `/api/v1/organizations/${organizationId}${rest}`;

async function getMembers({ agent }: SignedInUser, organizationId: string) {
  const response = await agent.get(path(organizationId, '/members')).expect(200);
  return memberPageSchema.parse(response.body).members;
}

async function getAudit({ agent }: SignedInUser, organizationId: string, query = '') {
  const response = await agent.get(path(organizationId, `/audit-log${query}`)).expect(200);
  return auditPageSchema.parse(response.body);
}

describe('organizations', () => {
  it('makes the creator an admin', async () => {
    const asha = await api.signUp('Asha');
    const organization = await api.createOrganization(asha, 'Asha Labs');
    expect(organization).toMatchObject({ name: 'Asha Labs', slug: 'asha-labs', role: 'admin' });
    const members = await getMembers(asha, organization.id);
    expect(members).toMatchObject([{ userId: asha.user.id, role: 'admin' }]);
  });

  it('gives organizations with the same name different addresses', async () => {
    const asha = await api.signUp('Asha');
    const first = await api.createOrganization(asha, 'Same Name');
    const second = await api.createOrganization(asha, 'Same Name');
    expect(first.slug).toBe('same-name');
    expect(second.slug).toMatch(/^same-name-[0-9a-f]{6}$/);
  });

  it('keeps the address when renamed', async () => {
    const asha = await api.signUp('Asha');
    const { id, slug } = await api.createOrganization(asha, 'Old Name');
    const response = await asha.agent.patch(path(id)).send({ name: 'New Name' }).expect(200);
    const { organization } = organizationResponseSchema.parse(response.body);
    expect(organization).toMatchObject({ name: 'New Name', slug });
  });
});

describe('tenant isolation', () => {
  it('requires signing in', async () => {
    await request(api.app).get('/api/v1/organizations').expect(401);
  });

  it('hides every part of an organization from outsiders', async () => {
    const [asha, mallory] = await Promise.all([api.signUp('Asha'), api.signUp('Mallory')]);
    const target = await api.createOrganization(asha, 'Private');
    // Being an admin elsewhere must not help.
    await api.createOrganization(mallory, 'Elsewhere');
    await invite(asha.agent, target.id, 'guest@example.test');
    const [invitation] = await InvitationModel.find({ organizationId: target.id });

    const { agent } = mallory;
    const attempts = [
      agent.get(path(target.id)),
      agent.patch(path(target.id)).send({ name: 'Taken over' }),
      agent.get(path(target.id, '/members')),
      agent.patch(path(target.id, `/members/${asha.user.id}`)).send({ role: 'viewer' }),
      agent.delete(path(target.id, `/members/${asha.user.id}`)),
      agent.delete(path(target.id, `/members/${mallory.user.id}`)),
      agent.get(path(target.id, '/audit-log')),
      agent.get(path(target.id, '/invitations')),
      agent.post(path(target.id, '/invitations')).send({ email: 'm@x.test', role: 'admin' }),
      agent.delete(path(target.id, `/invitations/${invitation?.id}`)),
    ];
    for (const attempt of attempts) expect((await attempt).status).toBe(404);

    const list = await agent.get('/api/v1/organizations').expect(200);
    const { organizations } = organizationListSchema.parse(list.body);
    expect(organizations.map((o) => o.name)).toEqual(['Elsewhere']);
    expect(await getMembers(asha, target.id)).toHaveLength(1);
    expect(await InvitationModel.countDocuments({ organizationId: target.id })).toBe(1);
  });

  it("does not let an admin reach another organization's records through their own", async () => {
    const [asha, mallory] = await Promise.all([api.signUp('Asha'), api.signUp('Mallory')]);
    const target = await api.createOrganization(asha, 'Target');
    const own = await api.createOrganization(mallory, 'Own');
    await invite(asha.agent, target.id, 'guest@example.test');
    const [invitation] = await InvitationModel.find({ organizationId: target.id });

    await mallory.agent.delete(path(own.id, `/invitations/${invitation?.id}`)).expect(404);
    await mallory.agent.delete(path(own.id, `/members/${asha.user.id}`)).expect(404);
    expect(await InvitationModel.countDocuments({ organizationId: target.id })).toBe(1);
  });

  it('treats a malformed ID as unknown', async () => {
    const { agent } = await api.signUp('Asha');
    await agent.get(path('not-an-id')).expect(404);
  });
});

describe('members', () => {
  it('stops a viewer from changing anything, but lets them leave', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    const viewer = await api.addMember(admin, id, 'Victor', 'viewer');

    const self = path(id, `/members/${viewer.user.id}`);
    const promotion = await viewer.agent.patch(self).send({ role: 'admin' }).expect(403);
    expect(errorCode(promotion)).toBe('FORBIDDEN');
    await viewer.agent.delete(path(id, `/members/${admin.user.id}`)).expect(403);
    await viewer.agent.patch(path(id)).send({ name: 'Mine' }).expect(403);

    await viewer.agent.delete(self).expect(204);
    await viewer.agent.get(path(id)).expect(404);
    expect(await getMembers(admin, id)).toHaveLength(1);
  });

  it('applies a role change to the next request', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    const ben = await api.addMember(admin, id, 'Ben', 'developer');
    await ben.agent.get(path(id, '/audit-log')).expect(403);
    await admin.agent
      .patch(path(id, `/members/${ben.user.id}`))
      .send({ role: 'admin' })
      .expect(204);
    await ben.agent.get(path(id, '/audit-log')).expect(200);
  });

  it('keeps the last admin', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    const self = path(id, `/members/${admin.user.id}`);
    const demotion = await admin.agent.patch(self).send({ role: 'viewer' }).expect(409);
    expect(errorCode(demotion)).toBe('LAST_ADMIN');
    expect(errorCode(await admin.agent.delete(self).expect(409))).toBe('LAST_ADMIN');
  });

  it('keeps one admin when two step down at the same moment', async () => {
    for (let round = 0; round < 5; round++) {
      const first = await api.signUp('Asha');
      const { id } = await api.createOrganization(first);
      const second = await api.addMember(first, id, 'Ben', 'admin');
      const responses = await Promise.all(
        [first, second].map(({ agent, user }) =>
          agent.patch(path(id, `/members/${user.id}`)).send({ role: 'viewer' }),
        ),
      );
      expect(responses.map((response) => response.status).sort()).toEqual([204, 409]);
      const members = await getMembers(first, id);
      expect(members.filter((member) => member.role === 'admin')).toHaveLength(1);
    }
  });

  it('pages through members without gaps or repeats', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    for (const name of ['Ben', 'Chen']) await api.addMember(admin, id, name, 'developer');

    const get = async (query: string) =>
      memberPageSchema.parse(
        (await admin.agent.get(path(id, `/members?${query}`)).expect(200)).body,
      );
    const first = await get('limit=2');
    const second = await get(`limit=2&cursor=${first.nextCursor}`);
    const names = [...first.members, ...second.members].map((m) => m.displayName);
    expect(names).toEqual(['Asha', 'Ben', 'Chen']);
    expect(second.nextCursor).toBeNull();
    await admin.agent.get(path(id, '/members?limit=1000')).expect(400);
  });
});

describe('invitations', () => {
  const accept = ({ agent }: SignedInUser, token: string) =>
    agent.post('/api/v1/invitations/accept').send({ token });

  it('can be previewed without an account and accepted once', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin, 'Inviting Co');
    const ben = await api.signUp('Ben');
    const token = await invite(admin.agent, id, ben.user.email, 'lead');

    const preview = await request(api.app).post('/api/v1/invitations/preview').send({ token });
    expect(preview.body).toEqual({
      organizationName: 'Inviting Co',
      email: ben.user.email,
      role: 'lead',
    });
    const accepted = await accept(ben, token).expect(200);
    expect(organizationResponseSchema.parse(accepted.body).organization.role).toBe('lead');
    expect(errorCode(await accept(ben, token).expect(404))).toBe('INVITATION_NOT_VALID');
  });

  it('only works for the invited email, and survives a wrong attempt', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    const [ben, mallory] = await Promise.all([api.signUp('Ben'), api.signUp('Mallory')]);
    const token = await invite(admin.agent, id, ben.user.email);
    expect(errorCode(await accept(mallory, token).expect(403))).toBe('WRONG_ACCOUNT');
    await accept(ben, token).expect(200);
  });

  it('stops working when revoked, expired or replaced', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    const ben = await api.signUp('Ben');

    const replaced = await invite(admin.agent, id, ben.user.email);
    const expired = await invite(admin.agent, id, ben.user.email);
    await accept(ben, replaced).expect(404);

    await InvitationModel.updateOne({ organizationId: id }, { expiresAt: new Date(0) });
    await accept(ben, expired).expect(404);

    const revoked = await invite(admin.agent, id, ben.user.email);
    const list = await admin.agent.get(path(id, '/invitations')).expect(200);
    const { invitations } = invitationListSchema.parse(list.body);
    expect(invitations).toHaveLength(1);
    expect(list.text).not.toContain('token');
    await admin.agent.delete(path(id, `/invitations/${invitations[0]?.id}`)).expect(204);
    await accept(ben, revoked).expect(404);
  });

  it('refuses to invite an existing member', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    const response = await admin.agent
      .post(path(id, '/invitations'))
      .send({ email: admin.user.email, role: 'viewer' })
      .expect(409);
    expect(errorCode(response)).toBe('ALREADY_MEMBER');
  });
});

describe('audit log', () => {
  it('records each change, newest first, and pages through them', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin, 'Audited');
    const ben = await api.addMember(admin, id, 'Ben', 'developer');
    const benPath = path(id, `/members/${ben.user.id}`);
    await admin.agent.patch(benPath).send({ role: 'lead' }).expect(204);
    await admin.agent.patch(benPath).send({ role: 'lead' }).expect(204);
    await admin.agent.patch(path(id)).send({ name: 'Audited Ltd' }).expect(200);
    await admin.agent.delete(benPath).expect(204);

    const { entries } = await getAudit(admin, id);
    expect(entries.map((entry) => entry.action)).toEqual([
      'member.removed',
      'organization.renamed',
      'member.role_changed',
      'member.joined',
      'invitation.created',
      'organization.created',
    ]);
    expect(entries[2]).toMatchObject({
      actorName: 'Asha',
      details: { subject: 'Ben', role: 'lead', previousRole: 'developer' },
    });

    const first = await getAudit(admin, id, '?limit=4');
    const second = await getAudit(admin, id, `?limit=4&cursor=${first.nextCursor}`);
    expect([...first.entries, ...second.entries]).toEqual(entries);
    expect(second.nextCursor).toBeNull();
  });

  it('records nothing when a change is refused', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    await admin.agent.delete(path(id, `/members/${admin.user.id}`)).expect(409);
    expect((await getAudit(admin, id)).entries).toHaveLength(1);
  });
});
