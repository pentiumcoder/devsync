import type { User } from '@devsync/shared';
import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router';
import { AppLayout } from '../../components/app-layout';
import { LoadError, LoadingRows } from '../../components/feedback';
import { useMe } from './auth-api';
import { useReturnState, type ReturnState } from './return-to';

/** Pages inside are only shown to signed-in users. The API checks access by itself. */
export function RequireUser() {
  const { data: user, isPending, error, refetch } = useMe();
  const { pathname, hash } = useLocation();

  if (isPending || user === undefined) {
    return (
      <AppLayout>
        {error ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : (
          <LoadingRows label="Loading your account" />
        )}
      </AppLayout>
    );
  }
  if (!user) {
    const state: ReturnState = { returnTo: pathname + hash };
    return <Navigate to="/login" state={state} replace />;
  }
  return <Outlet context={user} />;
}

export const useUser = () => useOutletContext<User>();

/** Sends people who are already signed in, or have just done so, to where they were going. */
export function GuestOnly() {
  const { data: user } = useMe();
  const { returnTo } = useReturnState();
  return user ? <Navigate to={returnTo} replace /> : <Outlet />;
}
