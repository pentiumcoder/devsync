import {
  auditPageSchema,
  dashboardSchema,
  githubConnectOptionsSchema,
  githubStatusSchema,
  pullRequestPageSchema,
  pullRequestResponseSchema,
  repositoryPageSchema,
  workflowRunPageSchema,
} from '@devsync/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import mongoose from '../src/infrastructure/mongoose.js';
import { operations } from '../src/openapi/openapi.js';
import { GitHubError } from '../src/modules/github/github-error.js';
import { PullRequestModel } from '../src/modules/pull-requests/pull-request.model.js';
import { RepositoryModel } from '../src/modules/repositories/repository.model.js';
import { WorkflowRunModel } from '../src/modules/workflow-runs/workflow-run.model.js';
import {
  account,
  fakePullRequest,
  fakeRepository,
  fakeReview,
  fakeRun,
  FakeGitHub,
  minutesAgo,
  type FakeRepository,
} from './fake-github.js';
import {
  connectAndTrack,
  errorCode,
  linkGitHub,
  listRepositories,
  startTestApi,
  visitGitHub,
  type SignedInUser,
  type TestApi,
} from './support.js';

let api: TestApi;
let fake: FakeGitHub;
beforeAll(async () => {
  fake = await FakeGitHub.start();
  api = await startTestApi({ fakeGitHub: fake });
});
afterEach(() => {
  fake.pageSize = 100;
});
afterAll(async () => {
  await api.close();
  await fake.close();
});

const base = (organizationId: string, rest = '') =>
  `/api/v1/organizations/${organizationId}${rest}`;

/** An admin whose organization tracks the given repositories. */
async function setUp(repositories: FakeRepository[], name = 'Acme') {
  const owner = account(`owner-${Math.random().toString(36).slice(2, 8)}`);
  for (const repository of repositories) repository.collaborators.push(owner);
  const installation = fake.install(`${owner.login}-org`, [owner], repositories);
  const admin = await api.signUp('Asha');
  const { id: organizationId } = await api.createOrganization(admin, name);
  const tracked = await connectAndTrack(api, admin, organizationId, fake, {
    as: owner,
    installationId: installation.id,
  });
  return { owner, installation, admin, organizationId, tracked };
}

async function listPullRequests({ agent }: SignedInUser, organizationId: string, query = '') {
  const response = await agent.get(base(organizationId, `/pull-requests${query}`)).expect(200);
  return pullRequestPageSchema.parse(response.body);
}

async function listRuns({ agent }: SignedInUser, organizationId: string, query = '') {
  const response = await agent.get(base(organizationId, `/workflow-runs${query}`)).expect(200);
  return workflowRunPageSchema.parse(response.body);
}

describe('connecting', () => {
  it('offers only the installations that GitHub lists for the person', async () => {
    const [owner, stranger] = [account('asha-gh'), account('stranger')];
    const own = fake.install('asha-org', [owner], []);
    const foreign = fake.install('foreign-org', [stranger], []);
    const admin = await api.signUp('Asha');
    const { id, slug } = await api.createOrganization(admin);

    const page = await visitGitHub(admin, fake, owner, base(id, '/github/connect'));
    expect(page).toMatch(new RegExp(`^/o/${slug}/github/connect/[0-9a-f]{24}$`));
    const choose = base(id, `/github/connect/${page.split('/').at(-1)}`);
    const response = await admin.agent.get(choose).expect(200);
    const options = githubConnectOptionsSchema.parse(response.body);
    expect(options.installations.map((item) => item.accountLogin)).toEqual(['asha-org']);

    await admin.agent.post(choose).send({ installationId: foreign.id }).expect(404);
    await admin.agent.post(choose).send({ installationId: own.id }).expect(204);
    const status = await admin.agent.get(base(id, '/github')).expect(200);
    expect(githubStatusSchema.parse(status.body)).toMatchObject({
      isConfigured: true,
      connections: [{ accountLogin: 'asha-org', status: 'active' }],
    });
    const again = await admin.agent.post(choose).send({ installationId: own.id }).expect(409);
    expect(errorCode(again)).toBe('ALREADY_CONNECTED');
  });

  it("cannot be finished with another person's sign-in", async () => {
    const owner = account('victim-gh');
    fake.install('victim-org', [owner], []);
    const [admin, mallory] = await Promise.all([api.signUp('Asha'), api.signUp('Mallory')]);
    const { id } = await api.createOrganization(admin);
    const own = await api.createOrganization(mallory);

    const start = await mallory.agent.post(base(own.id, '/github/connect')).expect(200);
    const state = new URL((start.body as { url: string }).url).searchParams.get('state') ?? '';
    const query = new URLSearchParams({ state, code: fake.signInCode(owner) });
    const callback = await admin.agent
      .get(`/api/v1/github/callback?${query.toString()}`)
      .expect(303);
    expect(callback.headers.location).toBe('/account?github=expired');

    const page = await visitGitHub(admin, fake, owner, base(id, '/github/connect'));
    const signInId = page.split('/').at(-1);
    await mallory.agent.get(base(own.id, `/github/connect/${signInId}`)).expect(404);
  });

  it('explains a cancelled or refused sign-in', async () => {
    const admin = await api.signUp('Asha');
    const { id, slug } = await api.createOrganization(admin);
    const start = async () => {
      const response = await admin.agent.post(base(id, '/github/connect')).expect(200);
      return new URL((response.body as { url: string }).url).searchParams.get('state') ?? '';
    };
    const finish = async (query: Record<string, string>) =>
      (await admin.agent.get(`/api/v1/github/callback?${new URLSearchParams(query).toString()}`))
        .headers.location;
    expect(await finish({ state: await start(), error: 'access_denied' })).toBe(
      `/o/${slug}/github?github=cancelled`,
    );
    expect(await finish({ state: await start(), code: 'made-up' })).toBe(
      `/o/${slug}/github?github=failed`,
    );
  });

  it('links each GitHub account to one user', async () => {
    const github = account('shared-gh');
    const [ben, chen] = await Promise.all([api.signUp('Ben'), api.signUp('Chen')]);
    expect(await linkGitHub(ben, fake, github)).toBe('/account?github=linked');
    expect((await ben.agent.get('/api/v1/auth/me')).body).toMatchObject({
      user: { githubLogin: 'shared-gh' },
    });
    expect(await linkGitHub(chen, fake, github)).toBe('/account?github=taken');
    await ben.agent.delete('/api/v1/github/link').expect(204);
    expect(await linkGitHub(chen, fake, github)).toBe('/account?github=linked');
  });

  it('stores no GitHub tokens', async () => {
    await setUp([fakeRepository('tokens/app')]);
    const collections = (await mongoose.connection.db?.collections()) ?? [];
    for (const collection of collections) {
      const content = JSON.stringify(await collection.find().toArray());
      expect(content).not.toMatch(/installation-\d+-\d+|user-owner-|code-owner-/);
    }
  });

  it('deletes copied data when disconnected', async () => {
    const { admin, organizationId } = await setUp([
      fakeRepository('gone/app', { pulls: [fakePullRequest()], runs: [fakeRun()] }),
    ]);
    const [repository] = await RepositoryModel.find({ organizationId }).lean();
    const status = await admin.agent.get(base(organizationId, '/github'));
    const { connections } = githubStatusSchema.parse(status.body);
    await admin.agent
      .delete(base(organizationId, `/github/connections/${connections[0]?.id}`))
      .expect(204);

    const filter = { repositoryId: repository?._id };
    expect(await RepositoryModel.countDocuments({ organizationId })).toBe(0);
    expect(await PullRequestModel.countDocuments(filter)).toBe(0);
    expect(await WorkflowRunModel.countDocuments(filter)).toBe(0);
    const audit = await admin.agent.get(base(organizationId, '/audit-log')).expect(200);
    expect(auditPageSchema.parse(audit.body).entries.map((entry) => entry.action)).toEqual([
      'github.disconnected',
      'repository.tracked',
      'github.connected',
      'organization.created',
    ]);
  });
});

describe('repositories', () => {
  it('reads every page from GitHub and lists them alphabetically in pages', async () => {
    fake.pageSize = 2;
    const names = ['many/e', 'many/b', 'many/d', 'many/a', 'many/c'];
    const { admin, organizationId } = await setUp(names.map((name) => fakeRepository(name)));
    const get = async (query: string) =>
      repositoryPageSchema.parse(
        (await admin.agent.get(base(organizationId, `/repositories?${query}`)).expect(200)).body,
      );
    const first = await get('limit=3');
    const second = await get(`limit=3&cursor=${first.nextCursor}`);
    expect([...first.repositories, ...second.repositories].map((r) => r.fullName)).toEqual(
      [...names].sort(),
    );
    expect(second.nextCursor).toBeNull();
    await admin.agent.get(base(organizationId, '/repositories?cursor=nonsense')).expect(400);
  });

  it('copies nothing from repositories that are not tracked', async () => {
    const owner = account('quiet-owner');
    const installation = fake.install(
      'quiet-org',
      [owner],
      [fakeRepository('quiet/app', { pulls: [fakePullRequest()] })],
    );
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    const page = await visitGitHub(admin, fake, owner, base(id, '/github/connect'));
    await admin.agent
      .post(base(id, `/github/connect/${page.split('/').at(-1)}`))
      .send({ installationId: installation.id })
      .expect(204);
    await api.jobs.runAll();

    const [repository] = await listRepositories(admin, id);
    expect(repository).toMatchObject({ isTracked: false, syncState: 'idle' });
    expect(fake.countRequests(/\/repos\/quiet\/app\/pulls/)).toBe(0);
    await admin.agent.post(base(id, `/repositories/${repository?.id}/sync`)).expect(409);
  });

  it('deletes copied data when tracking stops', async () => {
    const { admin, organizationId, tracked } = await setUp([
      fakeRepository('stop/app', { pulls: [fakePullRequest()] }),
    ]);
    const repositoryId = tracked[0]?.id;
    expect((await listPullRequests(admin, organizationId)).pullRequests).toHaveLength(1);
    await admin.agent
      .patch(base(organizationId, `/repositories/${repositoryId}`))
      .send({ isTracked: false })
      .expect(200);
    expect(await PullRequestModel.countDocuments({ repositoryId })).toBe(0);
  });

  it('follows renames and forgets removed repositories', async () => {
    const [kept, removed] = [fakeRepository('move/old'), fakeRepository('move/removed')];
    const { admin, organizationId, installation } = await setUp([kept, removed]);
    kept.full_name = 'move/new';
    kept.name = 'new';
    installation.repositories.splice(1, 1);
    await admin.agent.post(base(organizationId, '/repositories/sync')).expect(202);
    await api.jobs.runAll();
    const repositories = await listRepositories(admin, organizationId);
    expect(repositories.map((r) => [r.fullName, r.isTracked])).toEqual([['move/new', true]]);
  });

  it('reports lost access and recovers', async () => {
    const { admin, organizationId, tracked } = await setUp([fakeRepository('lost/app')]);
    const sync = base(organizationId, `/repositories/${tracked[0]?.id}/sync`);
    // A refused request is tried once more with a new token before giving up.
    fake.failNext(/\/repos\/lost\/app\/pulls/, 403, {}, 2);
    await admin.agent.post(sync).expect(202);
    await api.jobs.runAll();
    expect((await listRepositories(admin, organizationId))[0]).toMatchObject({
      syncState: 'failed',
      syncError: 'access_denied',
    });
    await admin.agent.post(sync).expect(202);
    await api.jobs.runAll();
    expect((await listRepositories(admin, organizationId))[0]).toMatchObject({
      syncState: 'synced',
      syncError: null,
    });
  });

  it('waits for a rate limit to end', async () => {
    const { admin, organizationId, tracked } = await setUp([fakeRepository('limit/app')]);
    const reset = Math.floor(Date.now() / 1000) + 600;
    fake.failNext(/\/repos\/limit\/app\/pulls/, 403, {
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': String(reset),
    });
    await admin.agent
      .post(base(organizationId, `/repositories/${tracked[0]?.id}/sync`))
      .expect(202);
    const error = await api.jobs.runAll().catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(GitHubError);
    expect((error as GitHubError).retryAt).toEqual(new Date(reset * 1000));
    expect((await listRepositories(admin, organizationId))[0]).toMatchObject({
      syncState: 'queued',
      syncError: 'rate_limited',
    });
  });
});

describe('private repositories', () => {
  it('are hidden from members who cannot read them on GitHub', async () => {
    const reader = account('reader-gh');
    const secret = fakeRepository('mixed/secret', {
      private: true,
      collaborators: [reader],
      pulls: [fakePullRequest({ title: 'Secret plan' })],
      runs: [fakeRun({ conclusion: 'failure' })],
    });
    const { admin, organizationId, tracked } = await setUp([
      fakeRepository('mixed/open', { pulls: [fakePullRequest({ title: 'Public plan' })] }),
      secret,
    ]);
    const member = await api.addMember(admin, organizationId, 'Ben', 'developer');
    const secretId = tracked.find((r) => r.fullName === 'mixed/secret')?.id;
    const secretPull = (await listPullRequests(admin, organizationId)).pullRequests.find(
      (pull) => pull.title === 'Secret plan',
    );
    const secretRun = (await listRuns(admin, organizationId)).workflowRuns[0];
    expect(secretId && secretPull && secretRun).toBeTruthy();

    const visibleNames = async () =>
      (await listRepositories(member, organizationId)).map((r) => r.fullName);
    const expectHidden = async () => {
      expect(await visibleNames()).toEqual(['mixed/open']);
      const { pullRequests } = await listPullRequests(member, organizationId);
      expect(pullRequests.map((pull) => pull.title)).toEqual(['Public plan']);
      expect((await listRuns(member, organizationId)).workflowRuns).toEqual([]);
      const { pullRequests: filtered } = await listPullRequests(
        member,
        organizationId,
        `?repositoryId=${secretId}`,
      );
      expect(filtered).toEqual([]);
      for (const path of [
        `/repositories/${secretId}`,
        `/pull-requests/${secretPull?.id}`,
        `/workflow-runs/${secretRun?.id}`,
      ]) {
        await member.agent.get(base(organizationId, path)).expect(404);
      }
      const dashboard = await member.agent.get(base(organizationId, '/dashboard')).expect(200);
      expect(dashboardSchema.parse(dashboard.body)).toMatchObject({
        trackedRepositories: 1,
        openPullRequests: 1,
        recentRuns: { failed: 0 },
      });
      expect(dashboard.text).not.toContain('Secret');
    };

    // Not linked, then linked as someone without access, then as someone with access.
    await expectHidden();
    await linkGitHub(member, fake, account('outsider-gh'));
    await expectHidden();
    await linkGitHub(member, fake, reader);
    expect(await visibleNames()).toEqual(['mixed/open', 'mixed/secret']);
    await member.agent.get(base(organizationId, `/pull-requests/${secretPull?.id}`)).expect(200);

    // Access removed on GitHub ends with the next sync.
    secret.collaborators = secret.collaborators.filter((person) => person.id !== reader.id);
    await admin.agent.post(base(organizationId, `/repositories/${secretId}/sync`)).expect(202);
    await api.jobs.runAll();
    await expectHidden();
  });

  it('stay inside their organization', async () => {
    const { admin, organizationId, tracked, owner } = await setUp([
      fakeRepository('tenant/app', {
        private: true,
        pulls: [fakePullRequest()],
        runs: [fakeRun()],
      }),
    ]);
    const { pullRequests } = await listPullRequests(admin, organizationId);
    const { workflowRuns } = await listRuns(admin, organizationId);
    const outsider = await api.signUp('Mallory');
    const own = await api.createOrganization(outsider, 'Elsewhere');
    const paths = [
      '/repositories',
      `/repositories/${tracked[0]?.id}`,
      '/pull-requests',
      `/pull-requests/${pullRequests[0]?.id}`,
      '/workflow-runs',
      `/workflow-runs/${workflowRuns[0]?.id}`,
      '/dashboard',
      '/github',
      '/github/failed-deliveries',
    ];
    for (const path of paths) await outsider.agent.get(base(organizationId, path)).expect(404);
    // Nor can they be reached by naming them inside another organization.
    for (const path of paths.filter((item) => /[0-9a-f]{24}/.test(item))) {
      await outsider.agent.get(base(own.id, path)).expect(404);
    }
    expect(owner.login).toBeTruthy();
  });
});

describe('roles', () => {
  it.each([
    ['lead', { connect: 403, track: 200, sync: 202 }],
    ['developer', { connect: 403, track: 403, sync: 403 }],
    ['viewer', { connect: 403, track: 403, sync: 403 }],
  ] as const)('gives a %s the right access', async (role, expected) => {
    const { admin, organizationId, tracked } = await setUp([fakeRepository(`roles-${role}/app`)]);
    const member = await api.addMember(admin, organizationId, 'Ben', role);
    const repository = base(organizationId, `/repositories/${tracked[0]?.id}`);
    await member.agent.get(repository).expect(200);
    await member.agent.get(base(organizationId, '/dashboard')).expect(200);
    await member.agent.patch(repository).send({ isTracked: true }).expect(expected.track);
    await member.agent.post(`${repository}/sync`).expect(expected.sync);
    await member.agent.post(base(organizationId, '/repositories/sync')).expect(expected.sync);
    await member.agent.get(base(organizationId, '/github')).expect(expected.connect);
    await member.agent.post(base(organizationId, '/github/connect')).expect(expected.connect);
    await member.agent.get(base(organizationId, '/github/failed-deliveries')).expect(403);
    await api.jobs.runAll();
  });
});

describe('pull requests', () => {
  it('copies state, reviews and review status, and filters by them', async () => {
    const ana = account('Ana');
    const { admin, organizationId, tracked } = await setUp([
      fakeRepository('pulls/app', {
        pulls: [
          fakePullRequest({ title: 'Needs review', updated_at: minutesAgo(1), user: ana }),
          fakePullRequest({
            title: 'Approved',
            updated_at: minutesAgo(2),
            reviews: [
              fakeReview('CHANGES_REQUESTED', { user: ana, submitted_at: minutesAgo(9) }),
              fakeReview('APPROVED', { user: ana, submitted_at: minutesAgo(5) }),
              fakeReview('PENDING', { submitted_at: minutesAgo(4) }),
            ],
          }),
          fakePullRequest({
            title: 'Merged',
            state: 'closed',
            merged_at: minutesAgo(3),
            closed_at: minutesAgo(3),
            updated_at: minutesAgo(3),
            user: null,
          }),
          fakePullRequest({
            title: 'Closed long ago',
            state: 'closed',
            closed_at: minutesAgo(60 * 24 * 200),
            updated_at: minutesAgo(60 * 24 * 200),
          }),
        ],
      }),
    ]);
    const titles = async (query: string) =>
      (await listPullRequests(admin, organizationId, query)).pullRequests.map((p) => p.title);
    expect(await titles('')).toEqual(['Needs review', 'Approved', 'Merged']);
    expect(await titles('?state=open')).toEqual(['Needs review', 'Approved']);
    expect(await titles('?state=merged')).toEqual(['Merged']);
    expect(await titles('?review=approved')).toEqual(['Approved']);
    expect(await titles('?author=ana')).toEqual(['Needs review']);
    expect(await titles(`?repositoryId=${tracked[0]?.id}&state=closed`)).toEqual([]);
    await admin.agent.get(base(organizationId, '/pull-requests?state=odd')).expect(400);

    const { pullRequests } = await listPullRequests(admin, organizationId, '?review=approved');
    const response = await admin.agent
      .get(base(organizationId, `/pull-requests/${pullRequests[0]?.id}`))
      .expect(200);
    const { pullRequest } = pullRequestResponseSchema.parse(response.body);
    expect(pullRequest.reviews.map((r) => [r.reviewerLogin, r.state])).toEqual([
      ['Ana', 'changes_requested'],
      ['Ana', 'approved'],
    ]);
    const [merged] = (await listPullRequests(admin, organizationId, '?state=merged')).pullRequests;
    expect(merged?.authorLogin).toBe('ghost');
  });

  it('pages without gaps when several changed at the same moment', async () => {
    const updated_at = minutesAgo(5);
    const { admin, organizationId } = await setUp([
      fakeRepository('paging/app', {
        pulls: Array.from({ length: 5 }, () => fakePullRequest({ updated_at })),
      }),
    ]);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `?limit=2&cursor=${cursor}` : '?limit=2';
      const page = await listPullRequests(admin, organizationId, query);
      seen.push(...page.pullRequests.map((pull) => pull.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it('only asks for reviews again when a pull request has changed', async () => {
    const pull = fakePullRequest({ number: 7 });
    const { admin, organizationId, tracked } = await setUp([
      fakeRepository('cheap/app', { pulls: [pull] }),
    ]);
    const reviewRequests = () => fake.countRequests(/\/repos\/cheap\/app\/pulls\/7\/reviews/);
    const sync = async () => {
      await admin.agent
        .post(base(organizationId, `/repositories/${tracked[0]?.id}/sync`))
        .expect(202);
      await api.jobs.runAll();
    };
    expect(reviewRequests()).toBe(1);
    await sync();
    expect(reviewRequests()).toBe(1);
    pull.updated_at = minutesAgo(1);
    pull.reviews.push(fakeReview('APPROVED'));
    await sync();
    expect(reviewRequests()).toBe(2);
    const { pullRequests } = await listPullRequests(admin, organizationId);
    expect(pullRequests[0]?.reviewStatus).toBe('approved');
  });
});

describe('API documentation', () => {
  it('only lists organization endpoints that exist', async () => {
    const admin = await api.signUp('Asha');
    const { id } = await api.createOrganization(admin);
    const viewer = await api.addMember(admin, id, 'Victor', 'viewer');
    const documented = operations.filter(({ path }) => path.startsWith('/organizations/'));
    expect(documented.length).toBeGreaterThan(20);
    for (const { method, path } of documented) {
      const address = path.replace('{organizationId}', id).replace(/\{\w+\}/g, 'a'.repeat(24));
      const { status } = await viewer.agent[method](`/api/v1${address}`).send({});
      // A viewer is refused or answered by real endpoints. Only reading one item by a
      // made-up ID is "not found", and other tests read real items at those addresses.
      const isItem =
        method === 'get' && path.endsWith('}') && path !== '/organizations/{organizationId}';
      expect([method, path, status === 404]).toEqual([
        method,
        path,
        isItem && !path.includes('/github/'),
      ]);
    }
  });
});

describe('dashboard', () => {
  it('matches the figures worked out by hand', async () => {
    const { admin, organizationId } = await setUp([
      fakeRepository('numbers/app', {
        pulls: [
          fakePullRequest(),
          fakePullRequest({ draft: true }),
          fakePullRequest({ reviews: [fakeReview('APPROVED')] }),
          fakePullRequest({ state: 'closed', closed_at: minutesAgo(5) }),
        ],
        runs: [
          fakeRun(),
          fakeRun(),
          fakeRun({ conclusion: 'timed_out' }),
          fakeRun({ conclusion: 'cancelled' }),
          fakeRun({ status: 'in_progress', conclusion: null }),
          // Failed, but more than 7 days ago.
          fakeRun({ conclusion: 'failure', run_started_at: minutesAgo(60 * 24 * 8) }),
        ],
      }),
    ]);
    const response = await admin.agent.get(base(organizationId, '/dashboard')).expect(200);
    const dashboard = dashboardSchema.parse(response.body);
    expect(dashboard).toMatchObject({
      trackedRepositories: 1,
      failedSyncs: 0,
      openPullRequests: 3,
      awaitingReview: 1,
      recentRuns: { succeeded: 2, failed: 1 },
    });
    expect(dashboard.latestPullRequests).toHaveLength(3);
    expect(dashboard.latestFailedRuns).toHaveLength(2);
    expect(dashboard.oldestSyncAt).not.toBeNull();
  });
});
