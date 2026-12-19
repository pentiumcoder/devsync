import { auditPageSchema, type AuditPage } from '@devsync/shared';
import { PagedList } from '../../components/paged-list';
import { formatDateTime } from '../../lib/dates';
import { usePages } from '../../lib/use-pages';
import { useOrganization } from '../organizations/organization-layout';
import { organizationKey } from '../organizations/organizations-api';
import { describeEntry } from './describe-entry';

export function AuditLogPage() {
  const { organization } = useOrganization();
  const audit = usePages<AuditPage>({
    queryKey: [...organizationKey(organization.id), 'audit-log'],
    path: `/organizations/${organization.id}/audit-log`,
    schema: auditPageSchema,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Audit log</h1>
      <p className="mt-1 text-muted">
        Changes to members, GitHub access and settings, newest first. Only admins can see this.
      </p>
      <div className="mt-6">
        <PagedList
          query={audit}
          items={(page) => page.entries}
          loadingLabel="Loading audit log"
          moreLabel="Show older changes"
          empty="Nothing has changed yet."
        >
          {(entry) => (
            <li
              key={entry.id}
              className="flex flex-wrap justify-between gap-x-6 gap-y-1 p-4 sm:px-5"
            >
              <span className="min-w-0 break-words">{describeEntry(entry)}</span>
              <time dateTime={entry.createdAt} className="text-sm text-muted">
                {formatDateTime(entry.createdAt)}
              </time>
            </li>
          )}
        </PagedList>
      </div>
    </>
  );
}
