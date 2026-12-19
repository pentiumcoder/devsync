import { readinessSchema, type DependencyStatus } from '@devsync/shared';
import { useQuery } from '@tanstack/react-query';
import { Button } from '../../components/button';
import { request } from '../../lib/api-client';

const REFRESH_INTERVAL_MS = 15_000;

const dependencyLabels: Record<DependencyStatus['name'], { title: string; purpose: string }> = {
  mongodb: { title: 'MongoDB', purpose: 'Stores application data' },
  redis: { title: 'Redis', purpose: 'Will run background jobs' },
};

export function StatusPage() {
  const { data, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['readiness'],
    // 503 is a normal answer here: its body says which service is down.
    queryFn: ({ signal }) => request(readinessSchema, '/health/ready', { signal, accept: [503] }),
    refetchInterval: REFRESH_INTERVAL_MS,
    staleTime: 0,
    retry: false,
  });

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">System status</h1>
          <p className="mt-1 text-muted">Live checks of the services DevSync depends on.</p>
        </div>
        <Button
          variant="secondary"
          className="min-w-32"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          {isFetching ? 'Checking…' : 'Check again'}
        </Button>
      </div>

      <div className="mt-8">
        {isPending ? (
          <p role="status" className="text-muted">
            Checking services…
          </p>
        ) : isError ? (
          <div role="alert" className="rounded-lg bg-down-soft p-5 text-down">
            <p className="font-semibold">The API is not responding</p>
            <p className="mt-1">Make sure the API is running, then check again.</p>
          </div>
        ) : (
          <>
            <p role="status" className="text-lg font-medium">
              {data.status === 'ready'
                ? 'All services are running'
                : 'Some services are unavailable'}
            </p>
            <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
              {data.dependencies.map((dependency) => (
                <DependencyRow key={dependency.name} dependency={dependency} />
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted">
              Last checked at{' '}
              <time dateTime={data.checkedAt}>{new Date(data.checkedAt).toLocaleTimeString()}</time>
            </p>
          </>
        )}
      </div>
    </>
  );
}

function DependencyRow({ dependency }: { dependency: DependencyStatus }) {
  const { title, purpose } = dependencyLabels[dependency.name];
  const isUp = dependency.status === 'up';
  return (
    <li className="flex items-center justify-between gap-4 p-4 sm:px-5">
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted">{purpose}</p>
      </div>
      <div className="flex items-center gap-3">
        {dependency.latencyMs !== null && (
          <span className="text-sm text-muted tabular-nums">{dependency.latencyMs} ms</span>
        )}
        <span
          className={`rounded-full px-3 py-1 text-sm font-medium ${
            isUp ? 'bg-up-soft text-up' : 'bg-down-soft text-down'
          }`}
        >
          {isUp ? 'Running' : 'Unavailable'}
        </span>
      </div>
    </li>
  );
}
