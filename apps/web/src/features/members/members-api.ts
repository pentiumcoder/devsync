import {
  createdInvitationSchema,
  invitationListSchema,
  invitationPreviewSchema,
  memberPageSchema,
  organizationResponseSchema,
  type InvitationInput,
  type Role,
} from '@devsync/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request, requestNothing } from '../../lib/api-client';
import { organizationKey, organizationsKey } from '../organizations/organizations-api';

const base = (organizationId: string) => `/organizations/${organizationId}`;

export function useMembers(organizationId: string) {
  return useInfiniteQuery({
    queryKey: [...organizationKey(organizationId), 'members'],
    queryFn: ({ signal, pageParam }) =>
      request(
        memberPageSchema,
        `${base(organizationId)}/members${pageParam ? `?cursor=${pageParam}` : ''}`,
        { signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function useInvitations(organizationId: string) {
  return useQuery({
    queryKey: [...organizationKey(organizationId), 'invitations'],
    queryFn: async ({ signal }) =>
      (await request(invitationListSchema, `${base(organizationId)}/invitations`, { signal }))
        .invitations,
  });
}

/** Any membership change also adds to the audit log, so everything here is refreshed. */
function useRefreshOrganization(organizationId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: organizationKey(organizationId) });
}

export function useChangeRole(organizationId: string) {
  const queryClient = useQueryClient();
  const refresh = useRefreshOrganization(organizationId);
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) =>
      requestNothing(`${base(organizationId)}/members/${userId}`, {
        method: 'PATCH',
        body: { role },
      }),
    // The list of organizations holds the user's own role, which may have changed.
    onSuccess: () =>
      Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: organizationsKey })]),
  });
}

export function useRemoveMember(organizationId: string) {
  const refresh = useRefreshOrganization(organizationId);
  return useMutation({
    mutationFn: (userId: string) =>
      requestNothing(`${base(organizationId)}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
}

export function useLeaveOrganization(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      requestNothing(`${base(organizationId)}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: organizationsKey });
      queryClient.removeQueries({ queryKey: organizationKey(organizationId) });
    },
  });
}

export function useInvite(organizationId: string) {
  const refresh = useRefreshOrganization(organizationId);
  return useMutation({
    mutationFn: (input: InvitationInput) =>
      request(createdInvitationSchema, `${base(organizationId)}/invitations`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: refresh,
  });
}

export function useRevokeInvitation(organizationId: string) {
  const refresh = useRefreshOrganization(organizationId);
  return useMutation({
    mutationFn: (invitationId: string) =>
      requestNothing(`${base(organizationId)}/invitations/${invitationId}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
}

export function useInvitationPreview(token: string) {
  return useQuery({
    queryKey: ['invitation', token],
    queryFn: ({ signal }) =>
      request(invitationPreviewSchema, '/invitations/preview', {
        method: 'POST',
        body: { token },
        signal,
      }),
    enabled: token !== '',
  });
}

export function useAcceptInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (token: string) =>
      (
        await request(organizationResponseSchema, '/invitations/accept', {
          method: 'POST',
          body: { token },
        })
      ).organization,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: organizationsKey }),
  });
}
