import { QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api-client';

export const meKey = ['me'] as const;

export function createQueryClient(): QueryClient {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Retrying only helps when the server or network was at fault.
        retry: (failures, error) =>
          failures < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
      },
    },
    queryCache: new QueryCache({
      onError: (error) => {
        // The session ended. Forgetting the user sends them to the sign-in page.
        if (error instanceof ApiError && error.status === 401) {
          queryClient.setQueryData(meKey, null);
        }
      },
    }),
  });
  return queryClient;
}
