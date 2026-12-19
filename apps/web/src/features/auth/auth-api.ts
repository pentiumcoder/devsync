import {
  userResponseSchema,
  type ChangePasswordInput,
  type LoginInput,
  type RegisterInput,
  type UpdateProfileInput,
  type User,
} from '@devsync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, request, requestNothing } from '../../lib/api-client';
import { meKey } from '../../lib/query-client';

/** `data` is null when nobody is signed in. */
export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async ({ signal }): Promise<User | null> => {
      try {
        return (await request(userResponseSchema, '/auth/me', { signal })).user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
  });
}

async function sendUser(path: string, method: 'POST' | 'PATCH', body: unknown): Promise<User> {
  return (await request(userResponseSchema, path, { method, body })).user;
}

function useSignIn<Input>(path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => sendUser(path, 'POST', input),
    onSuccess: (user) => {
      // After an expired session, data loaded by the last user may still be cached.
      queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== meKey[0] });
      queryClient.setQueryData(meKey, user);
    },
  });
}

export const useRegister = () => useSignIn<RegisterInput>('/auth/register');
export const useLogin = () => useSignIn<LoginInput>('/auth/login');

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProfileInput) => sendUser('/auth/me', 'PATCH', input),
    onSuccess: (user) => queryClient.setQueryData(meKey, user),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      requestNothing('/auth/password', { method: 'POST', body: input }),
  });
}

/** Callers must load a page afresh afterwards, which drops everything the user saw. */
export function useLogout() {
  return useMutation({ mutationFn: () => requestNothing('/auth/logout', { method: 'POST' }) });
}
