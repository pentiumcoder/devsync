import type { Dashboard, Notification, Organization, Readiness, Role, User } from '@devsync/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { createQueryClient } from './lib/query-client';

const user: User = {
  id: 'u1',
  displayName: 'Asha',
  email: 'asha@example.test',
  githubLogin: null,
};
const organization = (role: Role): Organization => ({
  id: 'o1',
  name: 'Acme',
  slug: 'acme',
  isDemo: false,
  role,
});

type Reply = { status?: number; body?: unknown };
const signedOut: Reply = { status: 401, body: apiError('NOT_SIGNED_IN', 'Please sign in.') };

function apiError(code: string, message: string, fields?: { path: string; message: string }[]) {
  return { error: { code, message, requestId: 'test', ...(fields && { fields }) } };
}

/** Answers each "METHOD /path". A list gives one reply per call and then repeats the last. */
function stubApi(routes: Record<string, Reply | Reply[]>) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    const route = routes[key];
    if (!route) return Promise.reject(new TypeError(`No reply for ${key}`));
    const reply = Array.isArray(route) ? (route.length > 1 ? route.shift() : route[0]) : route;
    const { status = 200, body } = reply ?? {};
    return Promise.resolve(
      status === 204 ? new Response(null, { status }) : Response.json(body, { status }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderApp(path: string) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const member = (userId: string, displayName: string, role: Role) => ({
  userId,
  displayName,
  email: `${displayName.toLowerCase()}@example.test`,
  role,
  joinedAt: '2026-01-01T10:00:00.000Z',
});

function stubMembersPage(role: Role) {
  return stubApi({
    'GET /auth/me': { body: { user } },
    'GET /organizations': { body: { organizations: [organization(role)] } },
    'GET /organizations/o1/members': {
      body: {
        members: [member('u1', 'Asha', role), member('u2', 'Ben', 'developer')],
        nextCursor: null,
      },
    },
    'GET /organizations/o1/invitations': { body: { invitations: [] } },
    'PATCH /organizations/o1/members/u2': {
      status: 409,
      body: apiError('CONFLICT', 'That change was refused.'),
    },
  });
}

describe('signing in', () => {
  it('asks signed-out visitors to sign in, then continues to their page', async () => {
    stubApi({
      'GET /auth/me': signedOut,
      'POST /auth/login': { body: { user } },
      'GET /organizations': { body: { organizations: [] } },
    });
    renderApp('/account');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    fill('Email', 'asha@example.test');
    fill('Password', 'correct horse battery');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Your account' })).toBeInTheDocument();
  });

  it('explains a refused sign-in', async () => {
    stubApi({
      'GET /auth/me': signedOut,
      'POST /auth/login': {
        status: 401,
        body: apiError('INVALID_CREDENTIALS', 'The email or password is incorrect.'),
      },
    });
    renderApp('/login');
    fill('Email', 'asha@example.test');
    fill('Password', 'wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('email or password is incorrect');
  });

  it('validates before sending and shows server errors beside the field', async () => {
    const message = 'An account with this email already exists.';
    const fetchMock = stubApi({
      'GET /auth/me': signedOut,
      'POST /auth/register': {
        status: 409,
        body: apiError('EMAIL_TAKEN', message, [{ path: 'email', message }]),
      },
    });
    renderApp('/register');
    fill('Name', 'Asha');
    fill('Email', 'asha@example.test');
    fill('Password', 'short');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
        'Use at least 12 characters',
      ),
    );
    expect(fetchMock.mock.calls.some(([url]) => url.includes('register'))).toBe(false);

    fill('Password', 'correct horse battery');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(message),
    );
  });

  it('returns to sign-in when the session ends', async () => {
    stubApi({ 'GET /auth/me': { body: { user } }, 'GET /organizations': signedOut });
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});

describe('organization pages', () => {
  it('sends a new user to create an organization', async () => {
    stubApi({
      'GET /auth/me': { body: { user } },
      'GET /organizations': { body: { organizations: [] } },
    });
    renderApp('/');
    expect(
      await screen.findByRole('heading', { name: 'Create an organization' }),
    ).toBeInTheDocument();
  });

  it('gives admins member controls', async () => {
    stubMembersPage('admin');
    renderApp('/o/acme/members');
    expect(await screen.findByLabelText('Role of Ben')).toHaveValue('developer');
    expect(screen.getByRole('button', { name: 'Remove Ben' })).toBeInTheDocument();
    expect(await screen.findByText('Nobody is waiting to join.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Audit log' })).toBeInTheDocument();
  });

  it('only lets a viewer look around and leave', async () => {
    stubMembersPage('viewer');
    renderApp('/o/acme/members');
    const ben = (await screen.findByText('Ben')).closest('li');
    expect(ben && within(ben).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Role of Ben')).toBeNull();
    expect(screen.queryByText('Invite someone')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Audit log' })).toBeNull();
  });

  it('explains a page the role cannot use', async () => {
    stubMembersPage('developer');
    renderApp('/o/acme/audit-log');
    expect(await screen.findByText('You don’t have access to this page')).toBeInTheDocument();
  });

  it('shows why a role change failed and keeps the old role', async () => {
    stubMembersPage('admin');
    renderApp('/o/acme/members');
    const select = await screen.findByLabelText('Role of Ben');
    fireEvent.change(select, { target: { value: 'lead' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('That change was refused.');
    expect(select).toHaveValue('developer');
  });

  it('does not reveal whether an unknown organization exists', async () => {
    stubMembersPage('admin');
    renderApp('/o/other');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});

const emptyDashboard: Dashboard = {
  trackedRepositories: 0,
  failedSyncs: 0,
  oldestSyncAt: null,
  openPullRequests: 0,
  awaitingReview: 0,
  recentRuns: { succeeded: 0, failed: 0 },
  latestPullRequests: [],
  latestFailedRuns: [],
};

function stubOrganization(role: Role, routes: Record<string, Reply | Reply[]>) {
  return stubApi({
    'GET /auth/me': { body: { user } },
    'GET /organizations': { body: { organizations: [organization(role)] } },
    'GET /notifications/unread-count': { body: { count: 0 } },
    'GET /organizations/o1/repositories?tracked=true&limit=100': {
      body: { repositories: [], nextCursor: null },
    },
    ...routes,
  });
}

describe('overview', () => {
  it('guides an admin of an empty organization', async () => {
    stubOrganization('admin', { 'GET /organizations/o1/dashboard': { body: emptyDashboard } });
    renderApp('/o/acme');
    expect(await screen.findByRole('link', { name: 'Connect GitHub' })).toBeInTheDocument();
  });

  it('works out the success rate and says what it counts', async () => {
    stubOrganization('viewer', {
      'GET /organizations/o1/dashboard': {
        body: {
          ...emptyDashboard,
          trackedRepositories: 2,
          failedSyncs: 1,
          recentRuns: { succeeded: 2, failed: 1 },
        },
      },
    });
    renderApp('/o/acme');
    expect(await screen.findByText('67%')).toBeInTheDocument();
    expect(screen.getByText(/2 of 3 runs/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('1 repository could not be synced');
  });

  it('does not invent a success rate without runs', async () => {
    stubOrganization('viewer', {
      'GET /organizations/o1/dashboard': { body: { ...emptyDashboard, trackedRepositories: 1 } },
    });
    renderApp('/o/acme');
    expect(await screen.findByText('None yet')).toBeInTheDocument();
    expect(screen.queryByText(/%/)).toBeNull();
  });
});

describe('pull request filters', () => {
  it('come from the address and change the request', async () => {
    const empty = { body: { pullRequests: [], nextCursor: null } };
    const fetchMock = stubOrganization('viewer', {
      'GET /organizations/o1/pull-requests?state=open': empty,
      'GET /organizations/o1/pull-requests?state=open&review=approved': empty,
      'GET /organizations/o1/pull-requests': empty,
    });
    renderApp('/o/acme/pull-requests?state=open');
    expect(await screen.findByText('No pull requests match these filters.')).toBeInTheDocument();
    expect(screen.getByLabelText('State')).toHaveValue('open');
    fireEvent.change(screen.getByLabelText('Review'), { target: { value: 'approved' } });
    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
        '/api/v1/organizations/o1/pull-requests?state=open&review=approved',
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText(/No pull requests yet/)).toBeInTheDocument();
  });
});

describe('GitHub page', () => {
  it('explains when the server has no GitHub App', async () => {
    stubOrganization('admin', {
      'GET /organizations/o1/github': { body: { isConfigured: false, connections: [] } },
    });
    renderApp('/o/acme/github');
    expect(await screen.findByText(/GitHub is not set up on this server/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect GitHub' })).toBeNull();
  });

  it('explains a cancelled sign-in', async () => {
    stubOrganization('admin', {
      'GET /organizations/o1/github': { body: { isConfigured: true, connections: [] } },
    });
    renderApp('/o/acme/github?github=cancelled');
    expect(await screen.findByRole('alert')).toHaveTextContent('You cancelled on GitHub');
  });
});

describe('notifications page', () => {
  it('shows unread ones in the header and marks them as read', async () => {
    const notification: Notification = {
      id: 'n1',
      type: 'workflow_failed',
      organizationSlug: 'acme',
      details: {
        repositoryName: 'acme/app',
        title: 'CI',
        targetId: 'r1',
        number: 7,
        actorLogin: null,
        branch: 'main',
      },
      isRead: false,
      createdAt: '2026-01-01T10:00:00.000Z',
    };
    const page = (isRead: boolean) => ({
      body: { notifications: [{ ...notification, isRead }], nextCursor: null },
    });
    stubOrganization('viewer', {
      'GET /notifications/unread-count': [{ body: { count: 1 } }, { body: { count: 0 } }],
      'GET /notifications': [page(false), page(true)],
      'PATCH /notifications/n1/read': { status: 204 },
    });
    renderApp('/notifications');
    expect(
      await screen.findByRole('link', { name: 'Notifications, 1 unread' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Unread: CI failed on main' })).toHaveAttribute(
      'href',
      '/o/acme/workflow-runs/r1',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read: CI failed on main' }));
    expect(await screen.findByRole('link', { name: 'CI failed on main' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark all as read' })).toBeNull();
  });
});

describe('invitation page', () => {
  it('explains an invalid link', async () => {
    stubApi({
      'GET /auth/me': signedOut,
      'POST /invitations/preview': {
        status: 404,
        body: apiError('INVITATION_NOT_VALID', 'No longer valid.'),
      },
    });
    renderApp('/invite#used');
    expect(
      await screen.findByRole('heading', { name: 'This invitation is no longer valid' }),
    ).toBeInTheDocument();
  });

  it('asks someone signed in with another email to switch accounts', async () => {
    stubApi({
      'GET /auth/me': { body: { user } },
      'POST /invitations/preview': {
        body: { organizationName: 'Acme', email: 'ben@example.test', role: 'lead' },
      },
    });
    renderApp('/invite#token');
    expect(await screen.findByText(/You are signed in as asha@example.test/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join Acme' })).toBeNull();
  });
});

describe('status page', () => {
  const ready: Readiness = {
    status: 'ready',
    checkedAt: '2026-01-01T10:00:00.000Z',
    dependencies: [
      { name: 'mongodb', status: 'up', latencyMs: 3 },
      { name: 'redis', status: 'up', latencyMs: 1 },
    ],
  };
  const degraded: Readiness = {
    ...ready,
    status: 'degraded',
    dependencies: [
      { name: 'mongodb', status: 'down', latencyMs: null },
      { name: 'redis', status: 'up', latencyMs: 1 },
    ],
  };

  it('shows every service as running', async () => {
    stubApi({ 'GET /health/ready': { body: ready } });
    renderApp('/status');
    expect(screen.getByText('Checking services…')).toBeInTheDocument();
    expect(await screen.findByText('All services are running')).toBeInTheDocument();
    expect(screen.getAllByText('Running')).toHaveLength(2);
  });

  it('shows which service is down when the API answers 503', async () => {
    stubApi({ 'GET /health/ready': { status: 503, body: degraded } });
    renderApp('/status');
    expect(await screen.findByText('Some services are unavailable')).toBeInTheDocument();
    expect(screen.getByText('MongoDB').closest('li')).toHaveTextContent('Unavailable');
    expect(screen.getByText('Redis').closest('li')).toHaveTextContent('Running');
  });

  it('recovers when checking again', async () => {
    stubApi({ 'GET /health/ready': [{ status: 500, body: null }, { body: ready }] });
    renderApp('/status');
    expect(await screen.findByRole('alert')).toHaveTextContent('The API is not responding');
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('All services are running')).toBeInTheDocument();
  });
});

it('shows a not-found page for unknown addresses', () => {
  renderApp('/missing');
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
});
