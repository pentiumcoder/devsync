import type { GithubConnectOptions, GithubStatus } from '@devsync/shared';
import type { Types } from 'mongoose';
import { AppError, githubNotConfigured, notFound } from '../../http/errors.js';
import { createSecretToken } from '../../http/secret-token.js';
import mongoose, { isDuplicateKeyError } from '../../infrastructure/mongoose.js';
import { recordAudit } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.service.js';
import { UserModel } from '../auth/user.model.js';
import type { JobQueue } from '../jobs/job-queue.js';
import { OrganizationModel } from '../organizations/organization.model.js';
import type { TenantContext } from '../organizations/tenant.middleware.js';
import { deleteRepositories } from '../repositories/repository-data.js';
import { RepositoryModel } from '../repositories/repository.model.js';
import type { GitHubClient } from './github-client.js';
import { GitHubError } from './github-error.js';
import {
  GitHubInstallationModel,
  type GitHubInstallationRecord,
} from './github-installation.model.js';
import { GitHubSignInModel } from './github-sign-in.model.js';

const SIGN_IN_LIFETIME_MS = 60 * 60 * 1000;

type User = AuthContext['user'];
type InstallationChoice = Pick<
  GitHubInstallationRecord,
  'installationId' | 'accountLogin' | 'accountType'
>;
interface SignInChoices {
  state: string;
  installations: InstallationChoice[];
}
/** Null when the server has no GitHub App credentials. */
type MaybeGitHub = GitHubClient | null;

export async function getStatus(
  { organization }: TenantContext,
  github: MaybeGitHub,
): Promise<GithubStatus> {
  const installations = await GitHubInstallationModel.find({ organizationId: organization._id })
    .sort({ _id: 1 })
    .lean();
  return {
    isConfigured: github !== null,
    connections: installations.map((record) => ({
      id: record._id.toString(),
      accountLogin: record.accountLogin,
      accountType: record.accountType,
      status: record.status,
      connectedAt: record.createdAt.toISOString(),
      manageUrl:
        github?.manageUrl(record.accountLogin, record.accountType, record.installationId) ?? '',
    })),
  };
}

/** Starts a trip to GitHub and returns the address to send the browser to. */
export async function startSignIn(
  user: User,
  github: MaybeGitHub,
  organizationId?: Types.ObjectId,
): Promise<string> {
  if (!github) throw githubNotConfigured();
  const state = createSecretToken();
  await GitHubSignInModel.create({
    state,
    userId: user._id,
    ...(organizationId && { organizationId }),
    expiresAt: new Date(Date.now() + SIGN_IN_LIFETIME_MS),
  });
  return github.authorizeUrl(state);
}

/**
 * Handles the return from GitHub and gives the page to show next. GitHub also adds an
 * installation ID to the address. It is ignored, because anyone could type one there.
 * The list that GitHub gives for this person is used instead.
 */
export async function finishSignIn(
  user: User,
  github: MaybeGitHub,
  { state, code }: { state: string; code?: string | undefined },
): Promise<string> {
  if (!github) throw githubNotConfigured();
  const signIn = await GitHubSignInModel.findOne({
    state,
    userId: user._id,
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!signIn) return '/account?github=expired';

  const organization =
    signIn.organizationId && (await OrganizationModel.findById(signIn.organizationId).lean());
  const startPage = organization ? `/o/${organization.slug}/github` : '/account';
  if (!code) return `${startPage}?github=cancelled`;

  try {
    const token = await github.exchangeCode(code);
    const account = await github.getUser(token);
    await UserModel.updateOne(
      { _id: user._id },
      { githubUserId: account.id, githubLogin: account.login },
    );
    if (!organization) {
      await GitHubSignInModel.deleteOne({ _id: signIn._id });
      return '/account?github=linked';
    }
    const installations = await github.listUserInstallations(token);
    await GitHubSignInModel.updateOne(
      { _id: signIn._id },
      {
        installations: installations.map(({ id, account: owner }) => ({
          installationId: id,
          accountLogin: owner.login,
          accountType: owner.type,
        })),
      },
    );
    return `${startPage}/connect/${signIn._id.toString()}`;
  } catch (error) {
    if (isDuplicateKeyError(error)) return `${startPage}?github=taken`;
    if (error instanceof GitHubError) return `${startPage}?github=failed`;
    throw error;
  }
}

export async function unlinkAccount(user: User): Promise<void> {
  await UserModel.updateOne({ _id: user._id }, { $unset: { githubUserId: 1, githubLogin: 1 } });
}

export async function getConnectOptions(
  tenant: TenantContext,
  signInId: Types.ObjectId,
  github: MaybeGitHub,
): Promise<GithubConnectOptions> {
  if (!github) throw githubNotConfigured();
  const { state, installations } = await findSignIn(tenant, signInId);
  const ids = installations.map((installation) => installation.installationId);
  const connected = await GitHubInstallationModel.find({ installationId: { $in: ids } }).lean();
  const connectedIds = new Set(connected.map((record) => record.installationId));
  return {
    installations: installations.map(({ installationId, accountLogin, accountType }) => ({
      installationId,
      accountLogin,
      accountType,
      isConnected: connectedIds.has(installationId),
    })),
    installUrl: github.installUrl(state),
  };
}

export async function connectInstallation(
  tenant: TenantContext,
  signInId: Types.ObjectId,
  installationId: number,
  jobs: JobQueue,
): Promise<void> {
  const { actor, organization } = tenant;
  const signIn = await findSignIn(tenant, signInId);
  const installation = signIn.installations.find((item) => item.installationId === installationId);
  if (!installation) throw notFound();

  const organizationId = organization._id;
  const { accountLogin, accountType } = installation;
  try {
    await mongoose.connection.transaction(async (session) => {
      await GitHubInstallationModel.create(
        [{ organizationId, installationId, accountLogin, accountType }],
        { session },
      );
      await recordAudit(
        { organizationId, actor, action: 'github.connected', details: { subject: accountLogin } },
        session,
      );
    });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    throw new AppError(
      409,
      'ALREADY_CONNECTED',
      'This GitHub account is already connected to an organization.',
    );
  }
  await jobs.enqueue({ name: 'sync-installation', installationId });
}

/** Removes the connection and everything copied through it. The app stays installed on GitHub. */
export async function disconnect(
  { actor, organization }: TenantContext,
  connectionId: Types.ObjectId,
): Promise<void> {
  const organizationId = organization._id;
  const installation = await mongoose.connection.transaction(async (session) => {
    const record = await GitHubInstallationModel.findOneAndDelete(
      { _id: connectionId, organizationId },
      { session },
    ).lean();
    if (!record) throw notFound();
    await recordAudit(
      {
        organizationId,
        actor,
        action: 'github.disconnected',
        details: { subject: record.accountLogin },
      },
      session,
    );
    return record;
  });
  await deleteInstallationData(installation);
}

export async function deleteInstallationData({
  installationId,
}: Pick<GitHubInstallationRecord, 'installationId'>): Promise<void> {
  const repositories = await RepositoryModel.find({ installationId }).select('_id').lean();
  await deleteRepositories(repositories.map((repository) => repository._id));
}

async function findSignIn(
  { actor, organization }: TenantContext,
  signInId: Types.ObjectId,
): Promise<SignInChoices> {
  const signIn = await GitHubSignInModel.findOne({
    _id: signInId,
    userId: actor._id,
    organizationId: organization._id,
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!signIn?.installations) throw notFound();
  return { state: signIn.state, installations: [...signIn.installations] };
}
