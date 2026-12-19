import type { PullRequestState, ReviewState, RunOutcome } from '@devsync/shared';
import { hash } from '@node-rs/argon2';
import type { Types } from 'mongoose';
import { AuditLogModel } from '../modules/audit/audit-log.model.js';
import { UserModel } from '../modules/auth/user.model.js';
import { InvitationModel } from '../modules/invitations/invitation.model.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { MembershipModel } from '../modules/organizations/membership.model.js';
import { OrganizationModel } from '../modules/organizations/organization.model.js';
import { PullRequestModel } from '../modules/pull-requests/pull-request.model.js';
import { summarizeReviews } from '../modules/pull-requests/review-status.js';
import { ReviewModel } from '../modules/pull-requests/review.model.js';
import { deleteRepositories } from '../modules/repositories/repository-data.js';
import { RepositoryModel } from '../modules/repositories/repository.model.js';
import { WorkflowRunModel } from '../modules/workflow-runs/workflow-run.model.js';

/** A local account for trying DevSync without GitHub. It is not secret. */
export const demoLogin = { email: 'demo@example.test', password: 'devsync-sample-data' };

const ORGANIZATION = { name: 'Sample Bookshop', slug: 'sample-bookshop' };
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const teammates = [
  { displayName: 'Meera (sample)', email: 'meera@example.test', role: 'lead' },
  { displayName: 'Tomas (sample)', email: 'tomas@example.test', role: 'developer' },
  { displayName: 'Aiko (sample)', email: 'aiko@example.test', role: 'viewer' },
] as const;

const repositories = [
  { name: 'storefront', description: 'The shop that customers see' },
  { name: 'orders-api', description: 'Takes orders and payments' },
  { name: 'stock-sync', description: 'Keeps stock levels up to date' },
] as const;
type RepositoryName = (typeof repositories)[number]['name'];

interface DemoPullRequest {
  repository: RepositoryName;
  title: string;
  author: string;
  state?: PullRequestState;
  isDraft?: boolean;
  openedAgo: number;
  updatedAgo: number;
  waitingFor?: string[];
  reviews?: [reviewer: string, state: ReviewState, ago: number][];
  body: string;
}

const pullRequests: DemoPullRequest[] = [
  {
    repository: 'storefront',
    title: 'Show delivery dates on the basket page',
    author: 'sample-tomas',
    openedAgo: 5 * HOUR,
    updatedAgo: 40 * MINUTE,
    waitingFor: ['sample-meera'],
    body: 'Customers asked when their books would arrive. This adds an estimate for each item.',
  },
  {
    repository: 'storefront',
    title: 'Make search forgive small typing mistakes',
    author: 'sample-meera',
    openedAgo: 2 * DAY,
    updatedAgo: 3 * HOUR,
    reviews: [['sample-tomas', 'approved', 3 * HOUR]],
    body: 'Searching for "Tolkein" now finds Tolkien.',
  },
  {
    repository: 'orders-api',
    title: 'Retry a payment when the bank times out',
    author: 'sample-tomas',
    openedAgo: 3 * DAY,
    updatedAgo: 6 * HOUR,
    reviews: [
      ['sample-meera', 'commented', 2 * DAY],
      ['sample-meera', 'changes_requested', 6 * HOUR],
    ],
    body: 'Tries twice more before giving up.\n\nEach attempt carries the same key, so nobody pays twice.',
  },
  {
    repository: 'stock-sync',
    title: 'Try reading stock levels in batches',
    author: 'sample-aiko',
    isDraft: true,
    openedAgo: 4 * DAY,
    updatedAgo: 1 * DAY,
    body: 'An experiment. Not ready for review.',
  },
  {
    repository: 'orders-api',
    title: 'Send a receipt after each order',
    author: 'sample-meera',
    state: 'merged',
    openedAgo: 6 * DAY,
    updatedAgo: 2 * DAY,
    reviews: [['sample-tomas', 'approved', 2 * DAY + HOUR]],
    body: 'Uses the new email template.',
  },
  {
    repository: 'storefront',
    title: 'Replace the menu icon',
    author: 'sample-aiko',
    state: 'closed',
    openedAgo: 9 * DAY,
    updatedAgo: 7 * DAY,
    body: 'Closed, because the new design drops the menu.',
  },
];

interface DemoRun {
  repository: RepositoryName;
  workflow: string;
  title: string;
  branch: string;
  actor: string;
  outcome: RunOutcome;
  conclusion?: string;
  startedAgo: number;
}

const runs: DemoRun[] = [
  {
    repository: 'storefront',
    workflow: 'Tests',
    title: 'Show delivery dates on the basket page',
    branch: 'delivery-dates',
    actor: 'sample-tomas',
    outcome: 'running',
    startedAgo: 3 * MINUTE,
  },
  {
    repository: 'orders-api',
    workflow: 'Tests',
    title: 'Send a receipt after each order',
    branch: 'main',
    actor: 'sample-meera',
    outcome: 'failed',
    conclusion: 'failure',
    startedAgo: 2 * HOUR,
  },
  {
    repository: 'storefront',
    workflow: 'Tests',
    title: 'Make search forgive small typing mistakes',
    branch: 'fuzzy-search',
    actor: 'sample-meera',
    outcome: 'succeeded',
    startedAgo: 3 * HOUR,
  },
  {
    repository: 'orders-api',
    workflow: 'Tests',
    title: 'Retry a payment when the bank times out',
    branch: 'payment-retry',
    actor: 'sample-tomas',
    outcome: 'failed',
    conclusion: 'timed_out',
    startedAgo: 7 * HOUR,
  },
  {
    repository: 'stock-sync',
    workflow: 'Nightly import',
    title: 'Nightly import',
    branch: 'main',
    actor: 'sample-aiko',
    outcome: 'succeeded',
    startedAgo: 14 * HOUR,
  },
  {
    repository: 'storefront',
    workflow: 'Checks',
    title: 'Make search forgive small typing mistakes',
    branch: 'fuzzy-search',
    actor: 'sample-meera',
    outcome: 'other',
    conclusion: 'cancelled',
    startedAgo: 1 * DAY,
  },
  {
    repository: 'stock-sync',
    workflow: 'Nightly import',
    title: 'Nightly import',
    branch: 'main',
    actor: 'sample-aiko',
    outcome: 'succeeded',
    startedAgo: 38 * HOUR,
  },
  {
    repository: 'orders-api',
    workflow: 'Tests',
    title: 'Send a receipt after each order',
    branch: 'receipts',
    actor: 'sample-meera',
    outcome: 'succeeded',
    startedAgo: 3 * DAY,
  },
  {
    repository: 'storefront',
    workflow: 'Tests',
    title: 'Update the footer',
    branch: 'main',
    actor: 'sample-tomas',
    outcome: 'succeeded',
    startedAgo: 5 * DAY,
  },
];

const before = (age: number) => new Date(Date.now() - age);

/** Replaces any earlier sample data, and touches nothing else. */
export async function createDemoData(): Promise<void> {
  await deleteDemoData();

  const passwordHash = await hash(demoLogin.password);
  const owner = await saveUser('Sample Admin', demoLogin.email, passwordHash);
  const organization = await OrganizationModel.create({
    ...ORGANIZATION,
    isDemo: true,
    createdBy: owner,
  });
  const organizationId = organization._id;

  await MembershipModel.create({ organizationId, userId: owner, role: 'admin' });
  for (const { displayName, email, role } of teammates) {
    const userId = await saveUser(displayName, email, passwordHash);
    await MembershipModel.create({ organizationId, userId, role });
  }
  await AuditLogModel.create({
    organizationId,
    actorId: owner,
    actorName: 'Sample Admin',
    action: 'organization.created',
    details: { subject: ORGANIZATION.name },
  });

  const repositoryIds = await createRepositories(organizationId);
  await createPullRequests(repositoryIds);
  await createRuns(organizationId, owner, repositoryIds);
}

async function deleteDemoData(): Promise<void> {
  const organizations = await OrganizationModel.find({ isDemo: true }).select('_id').lean();
  const filter = { organizationId: { $in: organizations.map(({ _id }) => _id) } };
  const found = await RepositoryModel.find(filter).select('_id').lean();
  await deleteRepositories(found.map(({ _id }) => _id));
  await Promise.all([
    AuditLogModel.deleteMany(filter),
    InvitationModel.deleteMany(filter),
    MembershipModel.deleteMany(filter),
  ]);
  await OrganizationModel.deleteMany({ isDemo: true });
}

async function saveUser(displayName: string, email: string, passwordHash: string) {
  const user = await UserModel.findOneAndUpdate(
    { email },
    { displayName, passwordHash },
    { upsert: true, returnDocument: 'after' },
  ).lean();
  return user._id;
}

type RepositoryIds = Map<RepositoryName, Types.ObjectId>;

async function createRepositories(organizationId: Types.ObjectId): Promise<RepositoryIds> {
  const ids: RepositoryIds = new Map();
  for (const [index, { name, description }] of repositories.entries()) {
    const owner = ORGANIZATION.slug;
    const repository = await RepositoryModel.create({
      organizationId,
      githubId: index + 1,
      owner,
      name,
      fullName: `${owner}/${name}`,
      description,
      url: 'https://example.com',
      defaultBranch: 'main',
      isPrivate: false,
      isTracked: true,
      syncState: 'synced',
      lastSyncedAt: new Date(),
    });
    ids.set(name, repository._id);
  }
  return ids;
}

async function createPullRequests(repositoryIds: RepositoryIds): Promise<void> {
  for (const [index, item] of pullRequests.entries()) {
    const state = item.state ?? 'open';
    const reviews = (item.reviews ?? []).map(([reviewerLogin, reviewState, ago]) => ({
      reviewerLogin,
      state: reviewState,
      submittedAt: before(ago),
    }));
    const pullRequest = await PullRequestModel.create({
      repositoryId: repositoryIds.get(item.repository),
      githubId: index + 1,
      number: index + 11,
      title: item.title,
      bodyExcerpt: item.body,
      url: 'https://example.com',
      state,
      isDraft: item.isDraft ?? false,
      authorLogin: item.author,
      baseRef: 'main',
      headRef: `change-${index + 11}`,
      requestedReviewers: item.waitingFor ?? [],
      reviewStatus: summarizeReviews(reviews),
      githubCreatedAt: before(item.openedAgo),
      githubUpdatedAt: before(item.updatedAgo),
      ...(state === 'merged' && { mergedAt: before(item.updatedAgo) }),
      ...(state !== 'open' && { closedAt: before(item.updatedAgo) }),
      lastSyncedAt: new Date(),
    });
    await ReviewModel.create(
      reviews.map((review, reviewIndex) => ({
        ...review,
        repositoryId: pullRequest.repositoryId,
        pullRequestId: pullRequest._id,
        githubId: reviewIndex + 1,
      })),
    );
  }
}

async function createRuns(
  organizationId: Types.ObjectId,
  userId: Types.ObjectId,
  repositoryIds: RepositoryIds,
): Promise<void> {
  for (const [index, item] of runs.entries()) {
    const repositoryId = repositoryIds.get(item.repository);
    const isRunning = item.outcome === 'running';
    const run = await WorkflowRunModel.create({
      repositoryId,
      githubId: index + 1,
      workflowName: item.workflow,
      title: item.title,
      runNumber: 120 - index,
      attempt: 1,
      event: item.workflow === 'Nightly import' ? 'schedule' : 'push',
      status: isRunning ? 'in_progress' : 'completed',
      ...(!isRunning && { conclusion: item.conclusion ?? 'success' }),
      outcome: item.outcome,
      branch: item.branch,
      commitSha: (index + 1).toString(16).repeat(40).slice(0, 40),
      actorLogin: item.actor,
      url: 'https://example.com',
      startedAt: before(item.startedAgo),
      githubUpdatedAt: before(Math.max(item.startedAgo - 2 * MINUTE, 0)),
      lastSyncedAt: new Date(),
    });
    if (item.outcome === 'failed' && item.branch === 'main') {
      await NotificationModel.create({
        organizationId,
        repositoryId,
        userId,
        type: 'workflow_failed',
        eventKey: `sample:${index}`,
        details: {
          repositoryName: `${ORGANIZATION.slug}/${item.repository}`,
          title: item.workflow,
          targetId: run._id.toString(),
          number: run.runNumber,
          actorLogin: item.actor,
          branch: item.branch,
        },
      });
    }
  }
}
