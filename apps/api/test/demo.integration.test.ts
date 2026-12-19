import { dashboardSchema, organizationListSchema } from '@devsync/shared';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createDemoData, demoLogin } from '../src/demo/demo-data.js';
import { OrganizationModel } from '../src/modules/organizations/organization.model.js';
import { listRepositories, startTestApi, type TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await startTestApi();
});
afterAll(() => api.close());

it('creates labelled sample data, and can replace it without touching the rest', async () => {
  const asha = await api.signUp('Asha');
  await api.createOrganization(asha, 'Real Work');
  await createDemoData();
  await createDemoData();
  expect(await OrganizationModel.countDocuments({ isDemo: true })).toBe(1);
  expect(await OrganizationModel.countDocuments({ isDemo: false })).toBe(1);

  const agent = request.agent(api.app);
  await agent.post('/api/v1/auth/login').send(demoLogin).expect(200);
  const list = await agent.get('/api/v1/organizations').expect(200);
  const [organization] = organizationListSchema.parse(list.body).organizations;
  if (!organization) throw new Error('The sample organization is missing');
  expect(organization.isDemo).toBe(true);

  const base = `/api/v1/organizations/${organization.id}`;
  const response = await agent.get(`${base}/dashboard`).expect(200);
  expect(dashboardSchema.parse(response.body)).toMatchObject({
    trackedRepositories: 3,
    openPullRequests: 4,
    awaitingReview: 1,
    recentRuns: { succeeded: 5, failed: 2 },
  });

  const user = { agent, user: { id: '', displayName: '', email: '', githubLogin: null } };
  const [repository] = await listRepositories(user, organization.id);
  await agent.post(`${base}/repositories/${repository?.id}/sync`).expect(409);
  await agent
    .patch(`${base}/repositories/${repository?.id}`)
    .send({ isTracked: false })
    .expect(409);
});
