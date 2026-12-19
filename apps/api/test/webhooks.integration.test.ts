import {
  failedDeliveryPageSchema,
  notificationPageSchema,
  pullRequestPageSchema,
  unreadCountSchema,
  workflowRunPageSchema,
} from '@devsync/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GitHubInstallationModel } from '../src/modules/github/github-installation.model.js';
import { recoverLostWork } from '../src/modules/jobs/job-handlers.js';
import { NotificationModel } from '../src/modules/notifications/notification.model.js';
import { PullRequestModel } from '../src/modules/pull-requests/pull-request.model.js';
import { RepositoryModel } from '../src/modules/repositories/repository.model.js';
import { markDeliveryFailed } from '../src/modules/webhooks/process-delivery.js';
import { WebhookDeliveryModel } from '../src/modules/webhooks/webhook-delivery.model.js';
import { WorkflowRunModel } from '../src/modules/workflow-runs/workflow-run.model.js';
import {
  account,
  fakePullRequest,
  fakeRepository,
  fakeReview,
  fakeRun,
  FakeGitHub,
  minutesAgo,
  type FakeAccount,
  type FakeRepository,
} from './fake-github.js';
import {
  connectAndTrack,
  errorCode,
  linkGitHub,
  startTestApi,
  type SignedInUser,
  type TestApi,
} from './support.js';

let api: TestApi;
let fake: FakeGitHub;
beforeAll(async () => {
  fake = await FakeGitHub.start();
  api = await startTestApi({ fakeGitHub: fake });
});
afterAll(async () => {
  await api.close();
  await fake.close();
});

let owner: FakeAccount;
let author: FakeAccount;
let repository: FakeRepository;
let installationId: number;
let admin: SignedInUser;
let member: SignedInUser;
let organizationId: string;

beforeEach(async () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  owner = account(`owner-${suffix}`);
  author = account(`author-${suffix}`);
  repository = fakeRepository(`hooks-${suffix}/app`, {
    private: true,
    collaborators: [owner, author],
  });
  installationId = fake.install(`hooks-${suffix}`, [owner], [repository]).id;
  admin = await api.signUp('Asha');
  organizationId = (await api.createOrganization(admin)).id;
  await connectAndTrack(api, admin, organizationId, fake, { as: owner, installationId });
  member = await api.addMember(admin, organizationId, 'Ben', 'developer');
  await linkGitHub(member, fake, author);
});

const path = (rest: string) => `/api/v1/organizations/${organizationId}${rest}`;
const payload = (action: string, rest: object) => ({
  action,
  installation: { id: installationId },
  repository: { id: repository.id },
  ...rest,
});

function post({ body, headers }: ReturnType<FakeGitHub['event']>) {
  return request(api.app).post('/api/v1/webhooks/github').set(headers).send(body);
}

/** Sends an event the way GitHub does and runs the resulting jobs. */
async function deliver(type: string, action: string, rest: object, deliveryId?: string) {
  const response = await post(fake.event(type, payload(action, rest), deliveryId)).expect(202);
  await api.jobs.runAll();
  return (response.body as { status: string }).status;
}

async function notificationsOf({ agent }: SignedInUser, query = '') {
  const response = await agent.get(`/api/v1/notifications${query}`).expect(200);
  return notificationPageSchema.parse(response.body).notifications;
}

async function unreadOf({ agent }: SignedInUser) {
  return unreadCountSchema.parse((await agent.get('/api/v1/notifications/unread-count')).body)
    .count;
}

describe('receiving', () => {
  it('refuses events that GitHub did not sign', async () => {
    const event = fake.event(
      'pull_request',
      payload('opened', { pull_request: fakePullRequest() }),
    );
    const before = await WebhookDeliveryModel.countDocuments();
    const changed = await post({ ...event, body: event.body.replace('opened', 'closed') });
    expect(changed.status).toBe(401);
    expect(errorCode(changed)).toBe('INVALID_SIGNATURE');
    const { 'X-Hub-Signature-256': _signature, ...unsigned } = event.headers;
    await request(api.app)
      .post('/api/v1/webhooks/github')
      .set(unsigned)
      .send(event.body)
      .expect(401);
    expect(await WebhookDeliveryModel.countDocuments()).toBe(before);
  });

  it('stores the event and answers before doing the work', async () => {
    const pull = fakePullRequest({ title: 'Quick' });
    const event = fake.event('pull_request', payload('opened', { pull_request: pull }));
    await post(event).expect(202, { status: 'received' });
    expect(await PullRequestModel.countDocuments({ githubId: pull.id })).toBe(0);
    expect(api.jobs.waiting).toHaveLength(1);
    await api.jobs.runAll();
    expect(await PullRequestModel.countDocuments({ githubId: pull.id })).toBe(1);
    expect(await WebhookDeliveryModel.findOne({ deliveryId: event.deliveryId })).toMatchObject({
      status: 'processed',
      attempts: 1,
    });
  });

  it('keeps only the fields it needs', async () => {
    const event = fake.event(
      'pull_request',
      payload('opened', { pull_request: { ...fakePullRequest(), patch: 'private source code' } }),
    );
    await post(event).expect(202);
    const stored = await WebhookDeliveryModel.findOne({ deliveryId: event.deliveryId }).lean();
    expect(JSON.stringify(stored)).not.toContain('private source code');
    await api.jobs.runAll();
  });

  it('does the work once when GitHub sends an event twice', async () => {
    const run = fakeRun({ conclusion: 'failure', actor: author });
    const rest = { workflow_run: run };
    expect(await deliver('workflow_run', 'completed', rest, 'same-id-1')).toBe('received');
    expect(await deliver('workflow_run', 'completed', rest, 'same-id-1')).toBe('duplicate');
    // The same news under another delivery ID must not notify again either.
    expect(await deliver('workflow_run', 'completed', rest, 'same-id-2')).toBe('received');
    expect(await WorkflowRunModel.countDocuments({ githubId: run.id })).toBe(1);
    expect(await notificationsOf(member)).toHaveLength(1);
  });

  it('ignores other events and repositories that are not tracked', async () => {
    expect(await deliver('star', 'created', {})).toBe('ignored');
    const pull = fakePullRequest();
    await deliver('pull_request', 'opened', { pull_request: pull, repository: { id: 1 } });
    await deliver('pull_request', 'opened', { pull_request: pull, installation: { id: 1 } });
    expect(await PullRequestModel.countDocuments({ githubId: pull.id })).toBe(0);
  });
});

describe('order of events', () => {
  it('keeps the newest version of a pull request', async () => {
    const pull = fakePullRequest({ updated_at: minutesAgo(10) });
    const merged = {
      ...pull,
      state: 'closed' as const,
      merged_at: minutesAgo(5),
      closed_at: minutesAgo(5),
      updated_at: minutesAgo(5),
    };
    await deliver('pull_request', 'closed', { pull_request: merged, sender: owner });
    await deliver('pull_request', 'opened', { pull_request: pull, sender: author });
    const response = await admin.agent.get(path('/pull-requests')).expect(200);
    const { pullRequests } = pullRequestPageSchema.parse(response.body);
    expect(pullRequests).toMatchObject([{ state: 'merged' }]);
  });

  it('keeps a finished run finished, even within the same second', async () => {
    const time = minutesAgo(1);
    const run = fakeRun({ updated_at: time, run_started_at: time, conclusion: 'success' });
    const started = { ...run, status: 'in_progress', conclusion: null };
    const outcome = async () => {
      const response = await admin.agent.get(path('/workflow-runs')).expect(200);
      return workflowRunPageSchema.parse(response.body).workflowRuns.map((item) => item.outcome);
    };
    await deliver('workflow_run', 'completed', { workflow_run: run });
    await deliver('workflow_run', 'in_progress', { workflow_run: started });
    expect(await outcome()).toEqual(['succeeded']);
    // Running it again is a new attempt, which does replace the finished one.
    await deliver('workflow_run', 'requested', { workflow_run: { ...started, run_attempt: 2 } });
    expect(await outcome()).toEqual(['running']);
  });

  it('keeps a dismissed review dismissed', async () => {
    const pull = fakePullRequest();
    const review = fakeReview('dismissed', { user: owner });
    await deliver('pull_request_review', 'dismissed', { pull_request: pull, review });
    await deliver('pull_request_review', 'submitted', {
      pull_request: pull,
      review: { ...review, state: 'approved' },
    });
    const record = await PullRequestModel.findOne({ githubId: pull.id }).lean();
    expect(record?.reviewStatus).toBe('none');
  });
});

describe('failures', () => {
  it('lists failed events to admins, who can run them again', async () => {
    const pull = fakePullRequest({ title: 'Second chance' });
    const event = fake.event('pull_request', payload('opened', { pull_request: pull }));
    await post(event).expect(202);
    const [job] = api.jobs.waiting.splice(0);
    if (job?.name !== 'process-delivery') throw new Error('Expected a delivery job');
    await markDeliveryFailed(job.deliveryId);

    const list = async () =>
      failedDeliveryPageSchema.parse(
        (await admin.agent.get(path('/github/failed-deliveries')).expect(200)).body,
      ).deliveries;
    const [failed] = await list();
    expect(failed).toMatchObject({ eventType: 'pull_request', canRetry: true });

    // Another organization's admin cannot touch it.
    const other = await api.signUp('Mallory');
    const own = await api.createOrganization(other, 'Other');
    await other.agent
      .post(`/api/v1/organizations/${own.id}/github/failed-deliveries/${failed?.id}/retry`)
      .expect(404);

    await admin.agent.post(path(`/github/failed-deliveries/${failed?.id}/retry`)).expect(202);
    await api.jobs.runAll();
    expect(await list()).toEqual([]);
    expect(await PullRequestModel.countDocuments({ githubId: pull.id })).toBe(1);
  });

  it('records an event it cannot read, and accepts it when sent again', async () => {
    const broken = payload('opened', { pull_request: { id: 'not a number' } });
    const id = `broken-${installationId}`;
    expect((await post(fake.event('pull_request', broken, id))).body).toEqual({ status: 'failed' });
    const response = await admin.agent.get(path('/github/failed-deliveries')).expect(200);
    const { deliveries } = failedDeliveryPageSchema.parse(response.body);
    expect(deliveries).toMatchObject([{ error: 'invalid_payload', canRetry: false }]);
    await admin.agent
      .post(path(`/github/failed-deliveries/${deliveries[0]?.id}/retry`))
      .expect(409);
    expect(await deliver('pull_request', 'opened', { pull_request: fakePullRequest() }, id)).toBe(
      'received',
    );
  });

  it('finds work that never reached the queue', async () => {
    const pull = fakePullRequest();
    await post(fake.event('pull_request', payload('opened', { pull_request: pull }))).expect(202);
    api.jobs.waiting.splice(0);
    await recoverLostWork(api.jobs);
    expect(api.jobs.waiting).toEqual([]);
    await recoverLostWork(api.jobs, Date.now() + 3 * 60_000);
    await api.jobs.runAll();
    expect(await PullRequestModel.countDocuments({ githubId: pull.id })).toBe(1);
  });
});

describe('installation events', () => {
  it('follows suspension and deletes everything when uninstalled', async () => {
    await deliver('pull_request', 'opened', { pull_request: fakePullRequest() });
    await deliver('installation', 'suspend', {});
    expect(await GitHubInstallationModel.findOne({ installationId })).toMatchObject({
      status: 'suspended',
    });
    await deliver('installation', 'unsuspend', {});
    await deliver('installation', 'deleted', {});
    expect(await GitHubInstallationModel.countDocuments({ installationId })).toBe(0);
    expect(await RepositoryModel.countDocuments({ installationId })).toBe(0);
    expect((await admin.agent.get(path('/pull-requests'))).body).toMatchObject({
      pullRequests: [],
    });
  });

  it('hides a repository as soon as it becomes private', async () => {
    const outsider = await api.addMember(admin, organizationId, 'Chen', 'viewer');
    await RepositoryModel.updateOne({ githubId: repository.id }, { isPrivate: false });
    const count = async () =>
      ((await outsider.agent.get(path('/repositories'))).body as { repositories: unknown[] })
        .repositories.length;
    expect(await count()).toBe(1);
    await deliver('repository', 'privatized', {});
    expect(await count()).toBe(0);
  });
});

describe('notifications', () => {
  it('tell people about reviews and merges, but not about their own actions', async () => {
    const pull = fakePullRequest({ title: 'Add search', user: author, updated_at: minutesAgo(9) });
    await deliver('pull_request', 'review_requested', {
      pull_request: pull,
      requested_reviewer: owner,
      sender: author,
    });
    await deliver('pull_request_review', 'submitted', {
      pull_request: pull,
      review: fakeReview('approved', { user: owner }),
    });
    await deliver('pull_request_review', 'submitted', {
      pull_request: pull,
      review: fakeReview('commented', { user: author }),
    });
    const merged = { ...pull, state: 'closed', merged_at: minutesAgo(1), closed_at: minutesAgo(1) };
    await deliver('pull_request', 'closed', { pull_request: merged, sender: owner });

    expect(await notificationsOf(admin)).toMatchObject([
      { type: 'review_requested', details: { title: 'Add search', actorLogin: author.login } },
    ]);
    expect(await notificationsOf(member)).toMatchObject([
      { type: 'pull_request_merged', details: { actorLogin: owner.login } },
      { type: 'pull_request_reviewed', details: { reviewState: 'approved' } },
    ]);
  });

  it('tell everyone who can see the repository when the default branch fails', async () => {
    const outsider = await api.addMember(admin, organizationId, 'Chen', 'developer');
    await deliver('workflow_run', 'completed', {
      workflow_run: fakeRun({ conclusion: 'failure', head_branch: 'main' }),
    });
    await deliver('workflow_run', 'completed', {
      workflow_run: fakeRun({ conclusion: 'failure', head_branch: 'feature', actor: author }),
    });
    expect(await notificationsOf(admin)).toHaveLength(1);
    expect(await notificationsOf(member)).toHaveLength(2);
    // Chen cannot read this private repository on GitHub.
    expect(await notificationsOf(outsider)).toEqual([]);
    expect(await NotificationModel.countDocuments({ userId: outsider.user.id })).toBe(0);
  });

  it('can be marked as read, only by their owner', async () => {
    for (let count = 0; count < 2; count++) {
      await deliver('workflow_run', 'completed', {
        workflow_run: fakeRun({ conclusion: 'failure' }),
      });
    }
    const [first] = await notificationsOf(member);
    expect(await unreadOf(member)).toBe(2);
    await admin.agent.patch(`/api/v1/notifications/${first?.id}/read`).expect(404);
    await member.agent.patch(`/api/v1/notifications/${first?.id}/read`).expect(204);
    await member.agent.patch(`/api/v1/notifications/${first?.id}/read`).expect(204);
    expect(await unreadOf(member)).toBe(1);
    expect(await notificationsOf(member, '?unread=true')).toHaveLength(1);
    await member.agent.post('/api/v1/notifications/read-all').expect(204);
    expect(await unreadOf(member)).toBe(0);
    expect(await unreadOf(admin)).toBe(2);
  });

  it('disappear when someone leaves the organization', async () => {
    await deliver('workflow_run', 'completed', {
      workflow_run: fakeRun({ conclusion: 'failure' }),
    });
    expect(await unreadOf(member)).toBe(1);
    await admin.agent.delete(path(`/members/${member.user.id}`)).expect(204);
    expect(await unreadOf(member)).toBe(0);
    expect(await notificationsOf(member)).toEqual([]);
  });
});
