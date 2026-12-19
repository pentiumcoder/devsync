import {
  failedDeliveryPageSchema,
  githubConnectOptionsSchema,
  githubStatusSchema,
  redirectUrlSchema,
  type FailedDeliveryPage,
} from '@devsync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request, requestNothing } from '../../lib/api-client';
import { meKey } from '../../lib/query-client';
import { usePages } from '../../lib/use-pages';
import { organizationKey } from '../organizations/organizations-api';

const base = (organizationId: string) => `/organizations/${organizationId}/github`;

export function useGitHubStatus(organizationId: string) {
  return useQuery({
    queryKey: [...organizationKey(organizationId), 'github'],
    queryFn: ({ signal }) => request(githubStatusSchema, base(organizationId), { signal }),
  });
}

/** Leaves DevSync for GitHub, which later sends the browser back. */
function useVisitGitHub(path: string) {
  return useMutation({
    mutationFn: () => request(redirectUrlSchema, path, { method: 'POST' }),
    onSuccess: ({ url }) => window.location.assign(url),
  });
}

export const useStartConnecting = (organizationId: string) =>
  useVisitGitHub(`${base(organizationId)}/connect`);

export const useLinkAccount = () => useVisitGitHub('/github/link');

export function useUnlinkAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => requestNothing('/github/link', { method: 'DELETE' }),
    // Private repositories disappear, so nothing cached can be trusted.
    onSuccess: async () => {
      queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== meKey[0] });
      await queryClient.invalidateQueries({ queryKey: meKey });
    },
  });
}

export function useConnectOptions(organizationId: string, signInId: string) {
  return useQuery({
    queryKey: [...organizationKey(organizationId), 'github', 'connect', signInId],
    queryFn: ({ signal }) =>
      request(githubConnectOptionsSchema, `${base(organizationId)}/connect/${signInId}`, {
        signal,
      }),
  });
}

function useRefresh(organizationId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: organizationKey(organizationId) });
}

export function useConnectInstallation(organizationId: string, signInId: string) {
  const refresh = useRefresh(organizationId);
  return useMutation({
    mutationFn: (installationId: number) =>
      requestNothing(`${base(organizationId)}/connect/${signInId}`, {
        method: 'POST',
        body: { installationId },
      }),
    onSuccess: refresh,
  });
}

export function useDisconnect(organizationId: string) {
  const refresh = useRefresh(organizationId);
  return useMutation({
    mutationFn: (connectionId: string) =>
      requestNothing(`${base(organizationId)}/connections/${connectionId}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
}

export function useFailedDeliveries(organizationId: string) {
  return usePages<FailedDeliveryPage>({
    queryKey: [...organizationKey(organizationId), 'failed-deliveries'],
    path: `${base(organizationId)}/failed-deliveries`,
    schema: failedDeliveryPageSchema,
  });
}

export function useRetryDelivery(organizationId: string) {
  const refresh = useRefresh(organizationId);
  return useMutation({
    mutationFn: (id: string) =>
      requestNothing(`${base(organizationId)}/failed-deliveries/${id}/retry`, { method: 'POST' }),
    onSuccess: refresh,
  });
}
