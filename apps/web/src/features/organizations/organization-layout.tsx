import { can, type Organization, type Permission, type User } from '@devsync/shared';
import { NavLink, Outlet, useOutletContext, useParams } from 'react-router';
import { LoadError, LoadingRows } from '../../components/feedback';
import { NotFoundPage } from '../../components/not-found-page';
import { useUser } from '../auth/auth-guards';
import { useOrganizations } from './organizations-api';

interface OrganizationContext {
  user: User;
  organization: Organization;
}

const pages: { to: string; label: string; permission: Permission }[] = [
  { to: '.', label: 'Overview', permission: 'repositories:read' },
  { to: 'pull-requests', label: 'Pull requests', permission: 'repositories:read' },
  { to: 'workflow-runs', label: 'Workflow runs', permission: 'repositories:read' },
  { to: 'repositories', label: 'Repositories', permission: 'repositories:read' },
  { to: 'members', label: 'Members', permission: 'members:read' },
  { to: 'github', label: 'GitHub', permission: 'integrations:manage' },
  { to: 'audit-log', label: 'Audit log', permission: 'audit:read' },
  { to: 'settings', label: 'Settings', permission: 'organization:update' },
];

export function OrganizationLayout() {
  const { slug } = useParams();
  const user = useUser();
  const { data: organizations, error, isFetching, refetch } = useOrganizations();
  const organization = organizations?.find((candidate) => candidate.slug === slug);

  if (!organization) {
    if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
    // A new organization may still be on its way into the list.
    if (isFetching) return <LoadingRows label="Loading organization" />;
    return <NotFoundPage />;
  }

  const context: OrganizationContext = { user, organization };
  return (
    <>
      <p className="text-lg font-semibold">{organization.name}</p>
      {organization.isDemo && (
        <p className="mt-2 rounded-md bg-busy-soft px-4 py-2.5 text-busy">
          This is sample data for trying DevSync. None of it is real.
        </p>
      )}
      <nav
        aria-label="Organization"
        className="mt-3 flex gap-6 overflow-x-auto border-b border-line"
      >
        {pages
          .filter(({ permission }) => can(organization.role, permission))
          .map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '.'}
              className="border-b-2 border-transparent px-0.5 py-2 whitespace-nowrap text-muted -outline-offset-2 hover:text-ink aria-[current=page]:border-brand aria-[current=page]:font-medium aria-[current=page]:text-ink"
            >
              {label}
            </NavLink>
          ))}
      </nav>
      {/* The key discards page state, such as a half-filled form, when switching. */}
      <div key={organization.id} className="mt-8">
        <Outlet context={context} />
      </div>
    </>
  );
}

export const useOrganization = () => useOutletContext<OrganizationContext>();

/** Hides a page from roles that cannot use it. The API enforces the same rule. */
export function RequirePermission({ permission }: { permission: Permission }) {
  const context = useOrganization();
  return can(context.organization.role, permission) ? (
    <Outlet context={context} />
  ) : (
    <>
      <h1 className="text-2xl font-semibold">You don’t have access to this page</h1>
      <p className="mt-2 text-muted">Ask an admin of {context.organization.name} if you need it.</p>
    </>
  );
}
