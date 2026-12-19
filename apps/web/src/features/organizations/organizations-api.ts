import {
  organizationListSchema,
  organizationResponseSchema,
  type OrganizationInput,
} from '@devsync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../lib/api-client';

export const organizationsKey = ['organizations'] as const;
/** Everything cached for one organization sits under this key. */
export const organizationKey = (organizationId: string) =>
  ['organization', organizationId] as const;

export function useOrganizations() {
  return useQuery({
    queryKey: organizationsKey,
    queryFn: async ({ signal }) =>
      (await request(organizationListSchema, '/organizations', { signal })).organizations,
  });
}

export function useCreateOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: OrganizationInput) =>
      (await request(organizationResponseSchema, '/organizations', { method: 'POST', body: input }))
        .organization,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: organizationsKey }),
  });
}

export function useRenameOrganization(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: OrganizationInput) =>
      (
        await request(organizationResponseSchema, `/organizations/${organizationId}`, {
          method: 'PATCH',
          body: input,
        })
      ).organization,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: organizationsKey }),
        queryClient.invalidateQueries({ queryKey: organizationKey(organizationId) }),
      ]),
  });
}
