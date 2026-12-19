import { auditPageSchema } from '@devsync/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button } from '../../components/button';
import { LoadError, LoadingRows } from '../../components/feedback';
import { request } from '../../lib/api-client';
import { formatDateTime } from '../../lib/dates';
import { useOrganization } from '../organizations/organization-layout';
import { organizationKey } from '../organizations/organizations-api';
import { describeEntry } from './describe-entry';

export function AuditLogPage() {
  const { organization } = useOrganization();
  const audit = useInfiniteQuery({
    queryKey: [...organizationKey(organization.id), 'audit-log'],
    queryFn: ({ signal, pageParam }) =>
      request(
        auditPageSchema,
        `/organizations/${organization.id}/audit-log${pageParam ? `?cursor=${pageParam}` : ''}`,
        { signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Audit log</h1>
      <p className="mt-1 text-muted">
        Changes to members, invitations and settings, newest first. Only admins can see this.
      </p>
      <div className="mt-6">
        {audit.data ? (
          <>
            <ol className="divide-y divide-line rounded-lg border border-line bg-surface">
              {audit.data.pages
                .flatMap((page) => page.entries)
                .map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap justify-between gap-x-6 gap-y-1 p-4 sm:px-5"
                  >
                    <span className="min-w-0 break-words">{describeEntry(entry)}</span>
                    <time dateTime={entry.createdAt} className="text-sm text-muted">
                      {formatDateTime(entry.createdAt)}
                    </time>
                  </li>
                ))}
            </ol>
            {audit.hasNextPage && (
              <Button
                variant="secondary"
                className="mt-4"
                disabled={audit.isFetchingNextPage}
                onClick={() => void audit.fetchNextPage()}
              >
                Show older changes
              </Button>
            )}
          </>
        ) : audit.error ? (
          <LoadError error={audit.error} onRetry={() => void audit.refetch()} />
        ) : (
          <LoadingRows label="Loading audit log" />
        )}
      </div>
    </>
  );
}
