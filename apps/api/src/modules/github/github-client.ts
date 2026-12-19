import { sign } from 'node:crypto';
import { z } from 'zod';
import type { GitHubConfig } from '../../config.js';
import { errorFromResponse, GitHubError } from './github-error.js';
import {
  ghInstallationSchema,
  ghPullRequestSchema,
  ghRepositorySchema,
  ghReviewSchema,
  ghUserSchema,
  ghWorkflowRunSchema,
  type GhInstallation,
  type GhPullRequest,
  type GhRepository,
  type GhReview,
  type GhWorkflowRun,
} from './github-schemas.js';

const REQUEST_TIMEOUT_MS = 15_000;
const PAGE_SIZE = 100;
/** Stops one very large repository from using up the hourly request allowance. */
const MAX_PAGES = 20;
const TOKEN_SAFETY_MARGIN_MS = 5 * 60 * 1000;

export interface RepositoryAddress {
  installationId: number;
  owner: string;
  name: string;
}

interface PageOptions<Item> {
  token: string;
  path: string;
  query?: Record<string, string>;
  /** Finds the items in a page. */
  page: z.ZodType<Item[]>;
  /** Stops after the page where this first becomes true. */
  isPastEnd?: (item: Item) => boolean;
}

/**
 * Talks to GitHub as the GitHub App. Installation tokens last an hour and are only
 * kept in memory. Nothing that grants access to GitHub is written to the database.
 */
export class GitHubClient {
  private readonly installationTokens = new Map<number, { token: string; expiresAt: number }>();

  constructor(private readonly config: GitHubConfig) {}

  // ---------------------------------------------------------------- signing in

  authorizeUrl(state: string): string {
    const query = new URLSearchParams({ client_id: this.config.clientId, state });
    return `${this.config.webUrl}/login/oauth/authorize?${query.toString()}`;
  }

  installUrl(state: string): string {
    const { webUrl, appSlug } = this.config;
    return `${webUrl}/apps/${encodeURIComponent(appSlug)}/installations/new?${new URLSearchParams({ state }).toString()}`;
  }

  manageUrl(accountLogin: string, accountType: string, installationId: number): string {
    const owner =
      accountType === 'Organization' ? `organizations/${encodeURIComponent(accountLogin)}/` : '';
    return `${this.config.webUrl}/${owner}settings/installations/${installationId}`;
  }

  /** Trades the code from a sign-in redirect for a token that acts as that person. */
  async exchangeCode(code: string): Promise<string> {
    const { webUrl, clientId, clientSecret } = this.config;
    const response = await this.fetch(`${webUrl}/login/oauth/access_token`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
    });
    const result = z.object({ access_token: z.string() }).safeParse(await response.json());
    // GitHub reports a used or expired code in the body of a successful response.
    if (!result.success) throw new GitHubError('access_denied');
    return result.data.access_token;
  }

  async getUser(userToken: string): Promise<z.infer<typeof ghUserSchema>> {
    return ghUserSchema.parse(await this.get(userToken, '/user'));
  }

  /** The installations this person can reach, which proves they may connect them. */
  listUserInstallations(userToken: string): Promise<GhInstallation[]> {
    return this.list({
      token: userToken,
      path: '/user/installations',
      page: z
        .object({ installations: z.array(ghInstallationSchema) })
        .transform((body) => body.installations),
    });
  }

  // ---------------------------------------------------------------- reading repositories

  listRepositories(installationId: number): Promise<GhRepository[]> {
    return this.withInstallation(installationId, (token) =>
      this.list({
        token,
        path: '/installation/repositories',
        page: z
          .object({ repositories: z.array(ghRepositorySchema) })
          .transform((body) => body.repositories),
      }),
    );
  }

  /** GitHub user IDs of everyone who can read the repository. */
  async listCollaboratorIds(repository: RepositoryAddress): Promise<number[]> {
    const collaborators = await this.listFor(repository, 'collaborators', {
      page: z.array(ghUserSchema),
    });
    return collaborators.map((collaborator) => collaborator.id);
  }

  listOpenPullRequests(repository: RepositoryAddress): Promise<GhPullRequest[]> {
    return this.listFor(repository, 'pulls', {
      query: { state: 'open' },
      page: z.array(ghPullRequestSchema),
    });
  }

  async listClosedPullRequests(repository: RepositoryAddress, since: Date) {
    const pullRequests = await this.listFor(repository, 'pulls', {
      query: { state: 'closed', sort: 'updated', direction: 'desc' },
      page: z.array(ghPullRequestSchema),
      isPastEnd: (pullRequest) => pullRequest.updated_at < since,
    });
    return pullRequests.filter((pullRequest) => pullRequest.updated_at >= since);
  }

  listReviews(repository: RepositoryAddress, pullRequestNumber: number): Promise<GhReview[]> {
    return this.listFor(repository, `pulls/${pullRequestNumber}/reviews`, {
      page: z.array(ghReviewSchema),
    });
  }

  listWorkflowRuns(repository: RepositoryAddress, since: Date): Promise<GhWorkflowRun[]> {
    return this.listFor(repository, 'actions/runs', {
      query: { created: `>=${since.toISOString().slice(0, 10)}` },
      page: z
        .object({ workflow_runs: z.array(ghWorkflowRunSchema) })
        .transform((body) => body.workflow_runs),
    });
  }

  // ---------------------------------------------------------------- requests

  private listFor<Item>(
    { installationId, owner, name }: RepositoryAddress,
    resource: string,
    options: Omit<PageOptions<Item>, 'token' | 'path'>,
  ): Promise<Item[]> {
    const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/${resource}`;
    return this.withInstallation(installationId, (token) => this.list({ ...options, token, path }));
  }

  private async list<Item>({ token, path, query, page, isPastEnd }: PageOptions<Item>) {
    const items: Item[] = [];
    for (let number = 1; number <= MAX_PAGES; number++) {
      const search = new URLSearchParams({
        ...query,
        per_page: String(PAGE_SIZE),
        page: String(number),
      });
      const response = await this.fetch(`${this.config.apiUrl}${path}?${search.toString()}`, {
        headers: apiHeaders(token),
      });
      const found = page.parse(await response.json());
      items.push(...found);
      const hasNext = /rel="next"/.test(response.headers.get('link') ?? '');
      if (!hasNext || (isPastEnd && found.some(isPastEnd))) break;
    }
    return items;
  }

  private async get(token: string, path: string): Promise<unknown> {
    const response = await this.fetch(`${this.config.apiUrl}${path}`, {
      headers: apiHeaders(token),
    });
    return response.json();
  }

  private async withInstallation<Result>(
    installationId: number,
    action: (token: string) => Promise<Result>,
  ): Promise<Result> {
    const cached = this.installationTokens.get(installationId);
    if (cached && cached.expiresAt > Date.now()) {
      try {
        return await action(cached.token);
      } catch (error) {
        // The token may have been revoked early. A fresh one shows whether access remains.
        if (!(error instanceof GitHubError && error.kind === 'access_denied')) throw error;
        this.installationTokens.delete(installationId);
      }
    }
    return action(await this.createInstallationToken(installationId));
  }

  private async createInstallationToken(installationId: number): Promise<string> {
    const response = await this.fetch(
      `${this.config.apiUrl}/app/installations/${installationId}/access_tokens`,
      { method: 'POST', headers: apiHeaders(this.createAppToken()) },
    );
    const { token, expires_at } = z
      .object({ token: z.string(), expires_at: z.iso.datetime({ offset: true }) })
      .parse(await response.json());
    this.installationTokens.set(installationId, {
      token,
      expiresAt: Date.parse(expires_at) - TOKEN_SAFETY_MARGIN_MS,
    });
    return token;
  }

  /** A short-lived signed token that identifies the app itself. */
  private createAppToken(): string {
    const now = Math.floor(Date.now() / 1000);
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const content = [
      encode({ alg: 'RS256', typ: 'JWT' }),
      // Starting a minute ago allows for clocks that disagree slightly.
      encode({ iat: now - 60, exp: now + 540, iss: this.config.appId }),
    ].join('.');
    const signature = sign('RSA-SHA256', Buffer.from(content), this.config.privateKey);
    return `${content}.${signature.toString('base64url')}`;
  }

  private async fetch(url: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
      throw new GitHubError('unavailable');
    }
    if (!response.ok) throw errorFromResponse(response);
    return response;
  }
}

function apiHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'User-Agent': 'DevSync',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}
