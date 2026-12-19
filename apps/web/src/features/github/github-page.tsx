import type { FailedDelivery, GithubConnection } from '@devsync/shared';
import { useState } from 'react';
import { Badge } from '../../components/badge';
import { Button } from '../../components/button';
import { ConfirmDialog } from '../../components/confirm-dialog';
import { ErrorNotice, LoadError, LoadingRows } from '../../components/feedback';
import { PagedList } from '../../components/paged-list';
import { TimeAgo } from '../../components/time-ago';
import { errorMessage } from '../../lib/api-client';
import { formatDate } from '../../lib/dates';
import { useOrganization } from '../organizations/organization-layout';
import {
  useDisconnect,
  useFailedDeliveries,
  useGitHubStatus,
  useRetryDelivery,
  useStartConnecting,
} from './github-api';
import { GitHubReturnNotice } from './return-notice';

export function GitHubPage() {
  const { organization } = useOrganization();
  const status = useGitHubStatus(organization.id);
  const connect = useStartConnecting(organization.id);

  return (
    <>
      <h1 className="text-2xl font-semibold">GitHub</h1>
      <p className="mt-1 max-w-2xl text-muted">
        DevSync reads repositories, pull requests, reviews and workflow runs. It cannot change
        anything on GitHub.
      </p>
      <div className="mt-6 space-y-5">
        <GitHubReturnNotice />
        {organization.isDemo ? (
          <p className="text-muted">
            This organization holds sample data. Create a new organization to connect GitHub.
          </p>
        ) : !status.data ? (
          status.error ? (
            <LoadError error={status.error} onRetry={() => void status.refetch()} />
          ) : (
            <LoadingRows label="Loading GitHub connections" />
          )
        ) : !status.data.isConfigured ? (
          <p className="max-w-2xl rounded-lg border border-line bg-surface p-5">
            GitHub is not set up on this server yet. Whoever runs it needs to create a GitHub App
            and add its details to the server’s settings. The README explains how.
          </p>
        ) : (
          <>
            {status.data.connections.length > 0 && (
              <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
                {status.data.connections.map((connection) => (
                  <ConnectionRow key={connection.id} connection={connection} />
                ))}
              </ul>
            )}
            {connect.error && <ErrorNotice>{errorMessage(connect.error)}</ErrorNotice>}
            <Button
              variant={status.data.connections.length > 0 ? 'secondary' : 'primary'}
              disabled={connect.isPending || connect.isSuccess}
              onClick={() => connect.mutate()}
            >
              {status.data.connections.length > 0 ? 'Connect another account' : 'Connect GitHub'}
            </Button>
            {status.data.connections.length > 0 && <FailedDeliveries />}
          </>
        )}
      </div>
    </>
  );
}

const statusLabels: Record<GithubConnection['status'], string> = {
  active: 'Connected',
  suspended: 'Suspended on GitHub',
  access_lost: 'Access lost',
};

function ConnectionRow({ connection }: { connection: GithubConnection }) {
  const { organization } = useOrganization();
  const disconnect = useDisconnect(organization.id);
  const [isConfirming, setIsConfirming] = useState(false);

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 sm:px-5">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium break-all">{connection.accountLogin}</span>
          <Badge tone={connection.status === 'active' ? 'good' : 'bad'}>
            {statusLabels[connection.status]}
          </Badge>
        </p>
        <p className="mt-0.5 text-sm text-muted">Connected {formatDate(connection.connectedAt)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={connection.manageUrl}
          target="_blank"
          rel="noreferrer"
          className="px-2 font-medium underline underline-offset-4"
        >
          Manage on GitHub<span className="sr-only"> (opens in a new tab)</span>
        </a>
        <Button
          variant="quiet"
          aria-label={`Disconnect ${connection.accountLogin}`}
          onClick={() => setIsConfirming(true)}
        >
          Disconnect
        </Button>
      </div>
      {isConfirming && (
        <ConfirmDialog
          title={`Disconnect ${connection.accountLogin}?`}
          description="DevSync deletes everything it copied from this account. Nothing is deleted on GitHub, where the app stays installed until you remove it."
          confirmLabel="Disconnect"
          isPending={disconnect.isPending}
          error={disconnect.error}
          onConfirm={() =>
            disconnect.mutate(connection.id, { onSuccess: () => setIsConfirming(false) })
          }
          onClose={() => setIsConfirming(false)}
        />
      )}
    </li>
  );
}

const errorLabels: Record<string, string> = {
  invalid_payload: 'DevSync could not read this event.',
  processing_failed: 'Processing failed after several attempts.',
};

function FailedDeliveries() {
  const { organization } = useOrganization();
  const deliveries = useFailedDeliveries(organization.id);
  return (
    <section className="pt-6">
      <h2 className="text-lg font-semibold">Events that failed</h2>
      <p className="mt-1 mb-3 max-w-2xl text-sm text-muted">
        GitHub tells DevSync about changes as they happen. Missed changes are also picked up by an
        hourly sync.
      </p>
      <PagedList
        query={deliveries}
        items={(page) => page.deliveries}
        loadingLabel="Loading failed events"
        moreLabel="Show older events"
        empty="Every event in the last 30 days was handled."
      >
        {(delivery) => <DeliveryRow key={delivery.id} delivery={delivery} />}
      </PagedList>
    </section>
  );
}

function DeliveryRow({ delivery }: { delivery: FailedDelivery }) {
  const { organization } = useOrganization();
  const retry = useRetryDelivery(organization.id);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 sm:px-5">
      <div className="min-w-0">
        <p className="font-medium">
          {delivery.eventType.replaceAll('_', ' ')}, <TimeAgo iso={delivery.receivedAt} />
        </p>
        <p className="mt-0.5 text-sm break-all text-muted">
          {errorLabels[delivery.error] ?? 'Unknown problem.'} GitHub delivery {delivery.deliveryId}
        </p>
        {retry.error && <p className="mt-1 text-sm text-down">{errorMessage(retry.error)}</p>}
      </div>
      {delivery.canRetry && (
        <Button
          variant="secondary"
          aria-label={`Try delivery ${delivery.deliveryId} again`}
          disabled={retry.isPending}
          onClick={() => retry.mutate(delivery.id)}
        >
          Try again
        </Button>
      )}
    </li>
  );
}
