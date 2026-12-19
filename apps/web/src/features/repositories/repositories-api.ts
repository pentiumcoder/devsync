import {
  repositoryPageSchema,
  repositoryResponseSchema,
  type Repository,
  type RepositoryPage,
} from '@devsync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request, requestNothing } from '../../lib/api-client';
import { usePages } from '../../lib/use-pages';
import { organizationKey } from '../organizations/organizations-api';

const BUSY_REFRESH_MS = 2000;
const IDLE_REFRESH_MS = 60_000;

const base = (organizationId: string) => `/organizations/${organizationId}/repositories`;

export const isBusy = ({ syncState }: Repository) =>
  syncState === 'queued' || syncState === 'syncing';

export function useRepositories(organizationId: string, tracked: string) {
  return usePages<RepositoryPage>({
    queryKey: [...organizationKey(organizationId), 'repositories'],
    path: base(organizationId),
    schema: repositoryPageSchema,
    filters: { tracked },
    // An empty list may be about to fill up, right after connecting GitHub.
    refreshEvery: (pages) => {
      const repositories = pages.flatMap((page) => page.repositories);
      const isChanging = repositories.length === 0 || repositories.some(isBusy);
      return isChanging ? BUSY_REFRESH_MS : IDLE_REFRESH_MS;
    },
  });
}

/** The first 100 tracked repositories, for choosing one in a filter. */
export function useTrackedRepositories(organizationId: string) {
  return useQuery({
    queryKey: [...organizationKey(organizationId), 'repositories', 'tracked-names'],
    queryFn: async ({ signal }) =>
      (
        await request(repositoryPageSchema, `${base(organizationId)}?tracked=true&limit=100`, {
          signal,
        })
      ).repositories,
  });
}

export function useRepository(organizationId: string, repositoryId: string) {
  return useQuery({
    queryKey: [...organizationKey(organizationId), 'repositories', repositoryId],
    queryFn: async ({ signal }) =>
      (
        await request(repositoryResponseSchema, `${base(organizationId)}/${repositoryId}`, {
          signal,
        })
      ).repository,
    refetchInterval: ({ state }) =>
      state.data && isBusy(state.data) ? BUSY_REFRESH_MS : IDLE_REFRESH_MS,
  });
}

/** Pull requests and runs depend on what is tracked, so everything is refreshed. */
function useRefresh(organizationId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: organizationKey(organizationId) });
}

export function useTrackRepository(organizationId: string) {
  const refresh = useRefresh(organizationId);
  return useMutation({
    mutationFn: ({ id, isTracked }: { id: string; isTracked: boolean }) =>
      request(repositoryResponseSchema, `${base(organizationId)}/${id}`, {
        method: 'PATCH',
        body: { isTracked },
      }),
    onSuccess: refresh,
  });
}

export function useSyncRepository(organizationId: string) {
  const refresh = useRefresh(organizationId);
  return useMutation({
    mutationFn: (id: string) =>
      requestNothing(`${base(organizationId)}/${id}/sync`, { method: 'POST' }),
    onSuccess: refresh,
  });
}

export function useSyncRepositoryList(organizationId: string) {
  const refresh = useRefresh(organizationId);
  return useMutation({
    mutationFn: () => requestNothing(`${base(organizationId)}/sync`, { method: 'POST' }),
    onSuccess: refresh,
  });
}
