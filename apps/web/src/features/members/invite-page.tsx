import { Link, useLocation, useNavigate } from 'react-router';
import { Button } from '../../components/button';
import { ErrorNotice, LoadError, LoadingRows } from '../../components/feedback';
import { ApiError, errorMessage } from '../../lib/api-client';
import { roleLabels } from '../../lib/roles';
import { useLogout, useMe } from '../auth/auth-api';
import type { ReturnState } from '../auth/return-to';
import { useAcceptInvitation, useInvitationPreview } from './members-api';

export function InvitePage() {
  const { pathname, hash } = useLocation();
  const token = hash.slice(1);
  const me = useMe();
  const preview = useInvitationPreview(token);
  const accept = useAcceptInvitation();
  const logout = useLogout();
  const navigate = useNavigate();

  const isInvalid =
    !token ||
    (preview.error instanceof ApiError && preview.error.status < 500 && preview.error.status > 0);
  if (isInvalid) {
    return (
      <>
        <h1 className="text-2xl font-semibold">This invitation is no longer valid</h1>
        <p className="mt-2 text-muted">
          It may have expired, been replaced or already been used. Ask an admin for a new link.
        </p>
      </>
    );
  }

  const error = preview.error ?? me.error;
  if (error) {
    return (
      <LoadError
        error={error}
        onRetry={() => void Promise.all([preview.refetch(), me.refetch()])}
      />
    );
  }
  if (!preview.data || me.data === undefined) return <LoadingRows label="Loading invitation" />;

  const { organizationName, email, role } = preview.data;
  const returnState: ReturnState = { returnTo: pathname + hash, email };

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-semibold">Join {organizationName}</h1>
      <p className="mt-2 text-muted">
        {email} has been invited to join {organizationName} on DevSync. Role: {roleLabels[role]}.
      </p>

      <div className="mt-6">
        {!me.data ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <Link
              to="/register"
              state={returnState}
              className="rounded-md bg-brand px-4 py-2 font-medium text-white hover:bg-brand-strong"
            >
              Create an account
            </Link>
            <Link
              to="/login"
              state={returnState}
              className="font-medium underline underline-offset-4"
            >
              I already have an account
            </Link>
          </div>
        ) : me.data.email !== email ? (
          <>
            <p>
              You are signed in as {me.data.email}. Sign out, then sign in as {email} to accept.
            </p>
            <Button
              className="mt-4"
              disabled={logout.isPending}
              onClick={() =>
                logout.mutate(undefined, { onSuccess: () => window.location.reload() })
              }
            >
              Sign out
            </Button>
          </>
        ) : (
          <>
            {accept.error && (
              <div className="mb-4">
                <ErrorNotice>{errorMessage(accept.error)}</ErrorNotice>
              </div>
            )}
            <Button
              disabled={accept.isPending}
              onClick={() =>
                void accept.mutateAsync(token).then(
                  ({ slug }) => navigate(`/o/${slug}`),
                  () => undefined,
                )
              }
            >
              {accept.isPending ? 'Joining…' : `Join ${organizationName}`}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
