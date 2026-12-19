import { Link, Outlet, useNavigate, useParams } from 'react-router';
import { AppLayout } from '../../components/app-layout';
import { errorMessage } from '../../lib/api-client';
import { useLogout } from '../auth/auth-api';
import { useUser } from '../auth/auth-guards';
import { NotificationsLink } from '../notifications/notifications-link';
import { useOrganizations } from './organizations-api';

const NEW_ORGANIZATION = 'new';

export function UserLayout() {
  const user = useUser();
  const logout = useLogout();

  return (
    <AppLayout
      header={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-5">
          <OrganizationSwitcher />
          <NotificationsLink />
          <Link
            to="/account"
            className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-white"
          >
            {user.displayName}
          </Link>
          <button
            type="button"
            disabled={logout.isPending}
            onClick={() =>
              logout.mutate(undefined, { onSuccess: () => window.location.assign('/login') })
            }
            className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-white"
          >
            Sign out
          </button>
          {logout.error && <p role="alert">{errorMessage(logout.error)}</p>}
        </div>
      }
    >
      <Outlet context={user} />
    </AppLayout>
  );
}

function OrganizationSwitcher() {
  const { data: organizations } = useOrganizations();
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  if (!organizations?.length) return null;

  return (
    <select
      aria-label="Organization"
      value={slug}
      onChange={({ target }) =>
        void navigate(
          target.value === NEW_ORGANIZATION ? '/organizations/new' : `/o/${target.value}`,
        )
      }
      className="max-w-36 sm:max-w-48 rounded-md border border-white/40 bg-brand px-2 py-1.5 focus-visible:outline-white"
    >
      {!slug && (
        <option value="" disabled>
          Choose an organization
        </option>
      )}
      {organizations.map((organization) => (
        <option key={organization.id} value={organization.slug}>
          {organization.name}
        </option>
      ))}
      <option value={NEW_ORGANIZATION}>New organization…</option>
    </select>
  );
}
