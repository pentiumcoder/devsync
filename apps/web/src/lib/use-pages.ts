import { useInfiniteQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import { request } from './api-client';

interface Page {
  nextCursor: string | null;
}

interface PagesOptions<Result extends Page> {
  queryKey: readonly unknown[];
  path: string;
  schema: z.ZodType<Result>;
  /** Filters. Empty ones are left out. */
  filters?: Record<string, string | null | undefined>;
  /** How often to look for changes, which may depend on what is shown. */
  refreshEvery?: number | ((pages: Result[]) => number);
}

/** Loads a list one page at a time. */
export function usePages<Result extends Page>({
  queryKey,
  path,
  schema,
  filters = {},
  refreshEvery,
}: PagesOptions<Result>) {
  return useInfiniteQuery({
    queryKey: [...queryKey, filters],
    queryFn: ({ signal, pageParam }) => {
      const query = new URLSearchParams();
      for (const [name, value] of Object.entries({ ...filters, cursor: pageParam })) {
        if (value) query.set(name, value);
      }
      return request(schema, query.size > 0 ? `${path}?${query.toString()}` : path, { signal });
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: ({ state }) =>
      typeof refreshEvery === 'function'
        ? refreshEvery(state.data?.pages ?? [])
        : (refreshEvery ?? false),
  });
}
