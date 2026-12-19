import {
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  verify,
} from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express, { type Express, type Request, type Response } from 'express';

/**
 * Stands in for GitHub in tests. It speaks the same protocol over HTTP, so the real
 * client code runs, including signed app tokens, paging and error handling.
 */

const HOUR_MS = 60 * 60 * 1000;

export interface FakeAccount {
  id: number;
  login: string;
}

export interface FakeRepository {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  private: boolean;
  archived: boolean;
  description: string;
  default_branch: string;
  html_url: string;
  collaborators: FakeAccount[];
  pulls: FakePullRequest[];
  runs: FakeRun[];
}

export interface FakeReview {
  id: number;
  user: FakeAccount;
  state: string;
  submitted_at: string;
}

export interface FakePullRequest {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  draft: boolean;
  html_url: string;
  user: FakeAccount | null;
  base: { ref: string };
  head: { ref: string };
  requested_reviewers: FakeAccount[];
  created_at: string;
  updated_at: string;
  merged_at: string | null;
  closed_at: string | null;
  reviews: FakeReview[];
}

export interface FakeRun {
  id: number;
  name: string;
  display_title: string;
  run_number: number;
  run_attempt: number;
  event: string;
  status: string;
  conclusion: string | null;
  head_branch: string;
  head_sha: string;
  html_url: string;
  actor: FakeAccount;
  created_at: string;
  run_started_at: string;
  updated_at: string;
}

interface FakeInstallation {
  id: number;
  account: { login: string; type: string };
  /** People who may connect it. */
  users: string[];
  repositories: FakeRepository[];
}

interface PlannedFailure {
  path: RegExp;
  status: number;
  headers: Record<string, string>;
  times: number;
}

// Starts from the clock, because the browser tests' database keeps the IDs of earlier runs.
let nextId = Date.now();
const newId = () => nextId++;

/** A time this many minutes before now, in GitHub's format of whole seconds. */
export const minutesAgo = (minutes: number): string =>
  new Date(Date.now() - minutes * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');

export const account = (login: string): FakeAccount => ({ id: newId(), login });

export function fakeRepository(
  fullName: string,
  overrides: Partial<FakeRepository> = {},
): FakeRepository {
  const [owner = '', name = ''] = fullName.split('/');
  return {
    id: newId(),
    name,
    full_name: fullName,
    owner: { login: owner },
    private: false,
    archived: false,
    description: `About ${name}`,
    default_branch: 'main',
    html_url: `https://github.example/${fullName}`,
    collaborators: [],
    pulls: [],
    runs: [],
    ...overrides,
  };
}

export function fakePullRequest(overrides: Partial<FakePullRequest> = {}): FakePullRequest {
  const number = overrides.number ?? newId();
  return {
    id: newId(),
    number,
    title: `Change ${number}`,
    body: 'Explains the change.',
    state: 'open',
    draft: false,
    html_url: `https://github.example/pulls/${number}`,
    user: account('author'),
    base: { ref: 'main' },
    head: { ref: 'feature' },
    requested_reviewers: [],
    created_at: minutesAgo(600),
    updated_at: minutesAgo(60),
    merged_at: null,
    closed_at: null,
    reviews: [],
    ...overrides,
  };
}

export function fakeReview(state: string, overrides: Partial<FakeReview> = {}): FakeReview {
  return {
    id: newId(),
    user: account('reviewer'),
    state,
    submitted_at: minutesAgo(30),
    ...overrides,
  };
}

export function fakeRun(overrides: Partial<FakeRun> = {}): FakeRun {
  const number = newId();
  return {
    id: newId(),
    name: 'CI',
    display_title: 'Fix the build',
    run_number: number,
    run_attempt: 1,
    event: 'push',
    status: 'completed',
    conclusion: 'success',
    head_branch: 'main',
    head_sha: 'a'.repeat(40),
    html_url: `https://github.example/runs/${number}`,
    actor: account('author'),
    created_at: minutesAgo(20),
    run_started_at: minutesAgo(20),
    updated_at: minutesAgo(10),
    ...overrides,
  };
}

interface StartOptions {
  port?: number;
  privateKey?: string;
  /** Adds controls for tests that run in another process. */
  addRoutes?: (app: Express, fake: FakeGitHub) => void;
}

export function createTestKey(): string {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
}

export class FakeGitHub {
  /** Lower this to make lists span several pages. */
  pageSize = 100;
  readonly requests: string[] = [];
  readonly installations: FakeInstallation[] = [];
  /** Who is signed in to GitHub in the browser that sent a request. */
  browserUser: (req: Request) => FakeAccount = () => account('browser-user');
  /** Where sign-in returns the browser. Only needed when a real browser is used. */
  callbackUrl = '';

  private readonly users = new Map<string, FakeAccount>();
  private readonly failures: PlannedFailure[] = [];
  private tokenCount = 0;
  private url = '';
  private stop: () => Promise<void> = () => Promise.resolve();

  private constructor(private readonly privateKey: string) {}

  static async start({
    port = 0,
    privateKey = createTestKey(),
    addRoutes,
  }: StartOptions = {}): Promise<FakeGitHub> {
    const fake = new FakeGitHub(privateKey);
    const app = fake.createApp();
    addRoutes?.(app, fake);
    const server = app.listen(port, '127.0.0.1');
    await once(server, 'listening');
    fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    fake.stop = async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    };
    return fake;
  }

  close(): Promise<void> {
    return this.stop();
  }

  /** Environment variables that point DevSync at this server. */
  get env() {
    return {
      GITHUB_APP_ID: '42',
      GITHUB_APP_SLUG: 'devsync-test',
      GITHUB_APP_PRIVATE_KEY: Buffer.from(this.privateKey).toString('base64'),
      GITHUB_CLIENT_ID: 'test-client',
      GITHUB_CLIENT_SECRET: 'test-client-secret',
      GITHUB_WEBHOOK_SECRET: 'test-webhook-secret',
      GITHUB_API_URL: this.url,
      GITHUB_WEB_URL: this.url,
    };
  }

  addUser(user: FakeAccount): FakeAccount {
    this.users.set(user.login, user);
    return user;
  }

  install(login: string, users: FakeAccount[], repositories: FakeRepository[]): FakeInstallation {
    const installation = {
      id: newId(),
      account: { login, type: 'Organization' },
      users: users.map((user) => this.addUser(user).login),
      repositories,
    };
    this.installations.push(installation);
    return installation;
  }

  failNext(path: RegExp, status: number, headers: Record<string, string> = {}, times = 1): void {
    this.failures.push({ path, status, headers, times });
  }

  countRequests(path: RegExp): number {
    return this.requests.filter((request) => path.test(request)).length;
  }

  /** What GitHub would send for an event, ready to post to DevSync. */
  event(type: string, payload: object, deliveryId: string = randomUUID()) {
    const body = JSON.stringify(payload);
    const signature = createHmac('sha256', this.env.GITHUB_WEBHOOK_SECRET)
      .update(body)
      .digest('hex');
    return {
      body,
      deliveryId,
      headers: {
        'Content-Type': 'application/json',
        'X-GitHub-Event': type,
        'X-GitHub-Delivery': deliveryId,
        'X-Hub-Signature-256': `sha256=${signature}`,
      },
    };
  }

  private createApp() {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      this.requests.push(`${req.method} ${req.path}`);
      const failure = this.failures.find((item) => item.times > 0 && item.path.test(req.path));
      if (!failure) {
        next();
        return;
      }
      failure.times -= 1;
      res.status(failure.status).set(failure.headers).json({ message: 'Planned failure' });
    });

    // Pages for a browser
    app.get('/login/oauth/authorize', (req, res) => {
      res.redirect(this.returnUrl(req));
    });
    app.get('/apps/:slug/installations/new', (req, res) => {
      const user = this.browserUser(req);
      const { login } = user;
      if (!this.installations.some((item) => item.users.includes(login))) {
        this.install(`${login}-team`, [user], []);
      }
      res.redirect(this.returnUrl(req));
    });

    // Signing in. The code names the user, and works once.
    const usedCodes = new Set<string>();
    app.post('/login/oauth/access_token', (req, res) => {
      const body = req.body as { client_secret?: string; code?: string };
      const code = body.code ?? '';
      const login = /^code-(.+)~/.exec(code)?.[1] ?? '';
      const isAllowed =
        body.client_secret === this.env.GITHUB_CLIENT_SECRET && this.users.has(login);
      if (!isAllowed || usedCodes.has(code)) {
        res.json({ error: 'bad_verification_code' });
        return;
      }
      usedCodes.add(code);
      res.json({ access_token: `user-${login}`, token_type: 'bearer' });
    });
    app.get('/user', (req, res) => {
      const user = this.signedInUser(req, res);
      if (user) res.json({ ...user, email: 'private@example.test' });
    });
    app.get('/user/installations', (req, res) => {
      const user = this.signedInUser(req, res);
      if (!user) return;
      const found = this.installations.filter((item) => item.users.includes(user.login));
      this.sendPage(req, res, found, (installations) => ({ installations }));
    });

    // The app itself
    app.post('/app/installations/:id/access_tokens', (req, res) => {
      if (!this.hasValidAppToken(req)) {
        res.status(401).json({ message: 'Bad credentials' });
        return;
      }
      if (!this.installations.some((item) => String(item.id) === req.params.id)) {
        res.status(404).json({ message: 'Not Found' });
        return;
      }
      this.tokenCount += 1;
      res.status(201).json({
        token: `installation-${req.params.id}-${this.tokenCount}`,
        expires_at: new Date(Date.now() + HOUR_MS).toISOString(),
      });
    });
    app.get('/installation/repositories', (req, res) => {
      const repositories = this.installationOf(req)?.repositories;
      if (!repositories) {
        res.status(401).json({ message: 'Bad credentials' });
        return;
      }
      this.sendPage(req, res, repositories, (items) => ({ repositories: items }));
    });
    app.get('/repos/:owner/:name/collaborators', (req, res) => {
      const repository = this.repositoryOf(req, res);
      if (repository) this.sendPage(req, res, repository.collaborators, (items) => items);
    });
    app.get('/repos/:owner/:name/pulls', (req, res) => {
      const repository = this.repositoryOf(req, res);
      if (!repository) return;
      const pulls = repository.pulls
        .filter((pull) => pull.state === req.query.state)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      this.sendPage(req, res, pulls, (items) => items);
    });
    app.get('/repos/:owner/:name/pulls/:number/reviews', (req, res) => {
      const repository = this.repositoryOf(req, res);
      const pull = repository?.pulls.find((item) => String(item.number) === req.params.number);
      if (pull) this.sendPage(req, res, pull.reviews, (items) => items);
    });
    app.get('/repos/:owner/:name/actions/runs', (req, res) => {
      const repository = this.repositoryOf(req, res);
      if (repository) {
        this.sendPage(req, res, repository.runs, (items) => ({ workflow_runs: items }));
      }
    });
    return app;
  }

  signInCode(user: FakeAccount): string {
    this.addUser(user);
    return `code-${user.login}~${randomUUID()}`;
  }

  private returnUrl(req: Request): string {
    const query = new URLSearchParams({
      code: this.signInCode(this.browserUser(req)),
      state: typeof req.query.state === 'string' ? req.query.state : '',
    });
    return `${this.callbackUrl}?${query.toString()}`;
  }

  private token(req: Request): string {
    return (req.headers.authorization ?? '').replace('Bearer ', '');
  }

  private signedInUser(req: Request, res: Response): FakeAccount | undefined {
    const user = this.users.get(this.token(req).replace(/^user-/, ''));
    if (!user) res.status(401).json({ message: 'Bad credentials' });
    return user;
  }

  private installationOf(req: Request): FakeInstallation | undefined {
    const id = /^installation-(\d+)-/.exec(this.token(req))?.[1];
    return this.installations.find((item) => String(item.id) === id);
  }

  private repositoryOf(req: Request, res: Response): FakeRepository | undefined {
    const fullName = `${String(req.params.owner)}/${String(req.params.name)}`;
    const repository = this.installationOf(req)?.repositories.find(
      (item) => item.full_name === fullName,
    );
    if (!repository) res.status(404).json({ message: 'Not Found' });
    return repository;
  }

  private hasValidAppToken(req: Request): boolean {
    const [header = '', payload = '', signature = ''] = this.token(req).split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString() || '{}') as {
      iss?: string;
      exp?: number;
    };
    return (
      claims.iss === this.env.GITHUB_APP_ID &&
      (claims.exp ?? 0) * 1000 > Date.now() &&
      verify(
        'RSA-SHA256',
        Buffer.from(`${header}.${payload}`),
        createPublicKey(createPrivateKey(this.privateKey)),
        Buffer.from(signature, 'base64url'),
      )
    );
  }

  private sendPage<Item>(
    req: Request,
    res: Response,
    items: Item[],
    wrap: (page: Item[]) => unknown,
  ): void {
    const size = Math.min(Number(req.query.per_page ?? 30), this.pageSize);
    const page = Number(req.query.page ?? 1);
    if (page * size < items.length) res.set('Link', `<${this.url}/next>; rel="next"`);
    res.json(wrap(items.slice((page - 1) * size, page * size)));
  }
}
