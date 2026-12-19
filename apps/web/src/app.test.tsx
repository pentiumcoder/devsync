import type { Readiness } from '@devsync/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { App } from './app';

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

function renderApp(path = '/') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function stubFetch(...responses: (() => Promise<Response>)[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const respond of responses) fetchMock.mockImplementationOnce(respond);
  vi.stubGlobal('fetch', fetchMock);
}

it('shows a loading message while checking', () => {
  stubFetch(() => new Promise(() => undefined));
  renderApp();
  expect(screen.getByText('Checking services…')).toBeInTheDocument();
});

it('shows every service as running', async () => {
  stubFetch(() => Promise.resolve(Response.json(ready)));
  renderApp();
  expect(await screen.findByText('All services are running')).toBeInTheDocument();
  expect(screen.getAllByText('Running')).toHaveLength(2);
});

it('shows which service is down when the API answers 503', async () => {
  stubFetch(() => Promise.resolve(Response.json(degraded, { status: 503 })));
  renderApp();
  expect(await screen.findByText('Some services are unavailable')).toBeInTheDocument();
  expect(screen.getByText('MongoDB').closest('li')).toHaveTextContent('Unavailable');
  expect(screen.getByText('Redis').closest('li')).toHaveTextContent('Running');
});

it('recovers from an unreachable API when checking again', async () => {
  stubFetch(
    () => Promise.reject(new TypeError('Failed to fetch')),
    () => Promise.resolve(Response.json(ready)),
  );
  renderApp();
  expect(await screen.findByRole('alert')).toHaveTextContent('The API is not responding');
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(await screen.findByText('All services are running')).toBeInTheDocument();
});

it('shows a not-found page for unknown addresses', () => {
  renderApp('/missing');
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
});
