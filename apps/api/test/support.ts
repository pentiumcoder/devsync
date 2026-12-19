import { randomUUID } from 'node:crypto';
import {
  createdInvitationSchema,
  organizationResponseSchema,
  repositoryPageSchema,
  userResponseSchema,
  type Organization,
  type Repository,
  type Role,
  type User,
} from '@devsync/shared';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { startMongo } from '../src/infrastructure/mongo.js';
import mongoose from '../src/infrastructure/mongoose.js';
import { createLogger } from '../src/logger.js';
import { GitHubClient } from '../src/modules/github/github-client.js';
import { createJobHandlers } from '../src/modules/jobs/job-handlers.js';
import type { Job, JobQueue } from '../src/modules/jobs/job-queue.js';
import type { FakeAccount, FakeGitHub } from './fake-github.js';

const baseUri =
  process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27018/devsync_test?directConnection=true';

export const PASSWORD = 'correct horse battery';

export type Agent = ReturnType<typeof request.agent>;
export interface SignedInUser {
  agent: Agent;
  user: User;
}

export function testDatabaseUri(): string {
  const uri = new URL(baseUri);
  uri.pathname = `/devsync_test_${randomUUID().slice(0, 8)}`;
  return uri.href;
}

/** Holds jobs until a test runs them, so that tests control the timing. */
export interface ManualJobs extends JobQueue {
  waiting: Job[];
  /** Runs every waiting job, and the jobs that those add. */
  runAll: () => Promise<void>;
}

function createManualJobs(github: GitHubClient | null): ManualJobs {
  const jobs: ManualJobs = {
    waiting: [],
    enqueue: (job) => {
      jobs.waiting.push(job);
      return Promise.resolve();
    },
    runAll: async () => {
      for (let job = jobs.waiting.shift(); job; job = jobs.waiting.shift()) await handlers.run(job);
    },
    startSchedules: () => Promise.resolve(),
    close: () => Promise.resolve(),
  };
  const handlers = createJobHandlers(github, jobs);
  return jobs;
}

interface TestApiOptions {
  authRateLimit?: number;
  fakeGitHub?: FakeGitHub;
}

/** Runs the API against a throwaway database, which `close` deletes. */
export async function startTestApi({ authRateLimit = 1000, fakeGitHub }: TestApiOptions = {}) {
  const config = loadConfig({
    NODE_ENV: 'test',
    MONGODB_URI: testDatabaseUri(),
    REDIS_URL: 'redis://unused',
    AUTH_RATE_LIMIT: String(authRateLimit),
    ...fakeGitHub?.env,
  });
  const logger = createLogger('silent');
  const mongo = startMongo(config.MONGODB_URI, logger);
  await mongo.started;
  const github = config.github && new GitHubClient(config.github);
  const jobs = createManualJobs(github);
  const app = createApp({ config, logger, probes: [], github, jobs });

  return {
    app,
    jobs,
    github,
    close: async () => {
      await mongoose.connection.dropDatabase();
      await mongo.close();
    },

    async signUp(name: string): Promise<SignedInUser> {
      const agent = request.agent(app);
      const response = await agent
        .post('/api/v1/auth/register')
        .send({
          displayName: name,
          email: `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`,
          password: PASSWORD,
        })
        .expect(201);
      return { agent, user: userResponseSchema.parse(response.body).user };
    },

    async createOrganization({ agent }: SignedInUser, name = 'Acme'): Promise<Organization> {
      const response = await agent.post('/api/v1/organizations').send({ name }).expect(201);
      return organizationResponseSchema.parse(response.body).organization;
    },

    /** Signs up a new person and brings them in through a real invitation. */
    async addMember(
      admin: SignedInUser,
      organizationId: string,
      name: string,
      role: Role,
    ): Promise<SignedInUser> {
      const member = await this.signUp(name);
      const token = await invite(admin.agent, organizationId, member.user.email, role);
      await member.agent.post('/api/v1/invitations/accept').send({ token }).expect(200);
      return member;
    },
  };
}

export type TestApi = Awaited<ReturnType<typeof startTestApi>>;

/** Returns the secret token from the invitation link. */
export async function invite(
  agent: Agent,
  organizationId: string,
  email: string,
  role: Role = 'developer',
): Promise<string> {
  const response = await agent
    .post(`/api/v1/organizations/${organizationId}/invitations`)
    .send({ email, role })
    .expect(201);
  return createdInvitationSchema.parse(response.body).token;
}

export function errorCode(response: { body: unknown }): string {
  return (response.body as { error: { code: string } }).error.code;
}

// ---------------------------------------------------------------- GitHub

/** Presses the button and comes back from GitHub. Returns the page that opens next. */
export async function visitGitHub(
  { agent }: SignedInUser,
  fake: FakeGitHub,
  as: FakeAccount,
  startPath: string,
): Promise<string> {
  const start = await agent.post(startPath).expect(200);
  const state = new URL((start.body as { url: string }).url).searchParams.get('state') ?? '';
  const query = new URLSearchParams({ state, code: fake.signInCode(as) });
  const callback = await agent.get(`/api/v1/github/callback?${query.toString()}`).expect(303);
  return callback.headers.location ?? '';
}

export const linkGitHub = (user: SignedInUser, fake: FakeGitHub, as: FakeAccount) =>
  visitGitHub(user, fake, as, '/api/v1/github/link');

/** Connects an installation and tracks all its repositories, with the jobs run. */
export async function connectAndTrack(
  api: TestApi,
  admin: SignedInUser,
  organizationId: string,
  fake: FakeGitHub,
  { as, installationId }: { as: FakeAccount; installationId: number },
): Promise<Repository[]> {
  const base = `/api/v1/organizations/${organizationId}`;
  const page = await visitGitHub(admin, fake, as, `${base}/github/connect`);
  const signInId = page.split('/').at(-1);
  await admin.agent.post(`${base}/github/connect/${signInId}`).send({ installationId }).expect(204);
  await api.jobs.runAll();
  for (const { id } of await listRepositories(admin, organizationId)) {
    await admin.agent.patch(`${base}/repositories/${id}`).send({ isTracked: true }).expect(200);
  }
  await api.jobs.runAll();
  return listRepositories(admin, organizationId);
}

export async function listRepositories(
  { agent }: SignedInUser,
  organizationId: string,
  query = '',
): Promise<Repository[]> {
  const response = await agent
    .get(`/api/v1/organizations/${organizationId}/repositories${query}`)
    .expect(200);
  return repositoryPageSchema.parse(response.body).repositories;
}
