import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '../../components/button';
import { ErrorNotice, LoadError, LoadingRows } from '../../components/feedback';
import { ApiError, errorMessage } from '../../lib/api-client';
import { useOrganization } from '../organizations/organization-layout';
import { useConnectInstallation, useConnectOptions } from './github-api';

/** Where GitHub sends an admin back to, to choose which account to connect. */
export function GitHubConnectPage() {
  const { organization } = useOrganization();
  const { signInId = '' } = useParams();
  const options = useConnectOptions(organization.id, signInId);
  const connect = useConnectInstallation(organization.id, signInId);
  const navigate = useNavigate();

  if (options.error instanceof ApiError && options.error.status === 404) {
    return (
      <>
        <h1 className="text-2xl font-semibold">This page has expired</h1>
        <p className="mt-2 text-muted">
          <Link to={`/o/${organization.slug}/github`} className="text-ink underline">
            Connect GitHub again
          </Link>{' '}
          to continue.
        </p>
      </>
    );
  }
  if (!options.data) {
    return options.error ? (
      <LoadError error={options.error} onRetry={() => void options.refetch()} />
    ) : (
      <LoadingRows label="Loading your GitHub accounts" />
    );
  }

  const { installations, installUrl } = options.data;
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold">Choose a GitHub account</h1>
      <p className="mt-1 text-muted">
        {installations.length > 0
          ? 'These accounts have the DevSync app installed.'
          : 'The DevSync app is not installed on any of your GitHub accounts yet.'}
      </p>
      {connect.error && (
        <div className="mt-5">
          <ErrorNotice>{errorMessage(connect.error)}</ErrorNotice>
        </div>
      )}
      {installations.length > 0 && (
        <ul className="mt-5 divide-y divide-line rounded-lg border border-line bg-surface">
          {installations.map(({ installationId, accountLogin, isConnected }) => (
            <li
              key={installationId}
              className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5"
            >
              <span className="font-medium break-all">{accountLogin}</span>
              {isConnected ? (
                <span className="text-muted">Already connected</span>
              ) : (
                <Button
                  aria-label={`Connect ${accountLogin}`}
                  disabled={connect.isPending}
                  onClick={() =>
                    connect.mutate(installationId, {
                      onSuccess: () => void navigate(`/o/${organization.slug}/repositories`),
                    })
                  }
                >
                  Connect
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6">
        <a href={installUrl} className="font-medium underline underline-offset-4">
          {installations.length > 0 ? 'Install on another account' : 'Install the app on GitHub'}
        </a>
      </p>
    </div>
  );
}
