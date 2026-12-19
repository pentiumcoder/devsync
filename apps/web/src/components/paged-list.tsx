import type { ReactNode } from 'react';
import { Button } from './button';
import { LoadError, LoadingRows } from './feedback';

interface PagedListProps<Page, Item> {
  query: {
    data: { pages: Page[] } | undefined;
    error: unknown;
    refetch: () => unknown;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => unknown;
  };
  items: (page: Page) => Item[];
  /** Renders one item as a list entry with a key. */
  children: (item: Item) => ReactNode;
  empty: ReactNode;
  loadingLabel: string;
  moreLabel: string;
}

export function PagedList<Page, Item>({
  query,
  items,
  children,
  empty,
  loadingLabel,
  moreLabel,
}: PagedListProps<Page, Item>) {
  if (!query.data) {
    return query.error ? (
      <LoadError error={query.error} onRetry={() => void query.refetch()} />
    ) : (
      <LoadingRows label={loadingLabel} />
    );
  }
  const all = query.data.pages.flatMap(items);
  if (all.length === 0) return <div className="text-muted">{empty}</div>;
  return (
    <>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {all.map(children)}
      </ul>
      {query.hasNextPage && (
        <Button
          variant="secondary"
          className="mt-4"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {moreLabel}
        </Button>
      )}
    </>
  );
}
