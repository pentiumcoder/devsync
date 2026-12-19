import { notificationPageSchema, unreadCountSchema, type NotificationPage } from '@devsync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request, requestNothing } from '../../lib/api-client';
import { usePages } from '../../lib/use-pages';

const REFRESH_MS = 30_000;
const notificationsKey = ['notifications'] as const;

export function useUnreadCount() {
  return useQuery({
    queryKey: [...notificationsKey, 'unread-count'],
    queryFn: async ({ signal }) =>
      (await request(unreadCountSchema, '/notifications/unread-count', { signal })).count,
    refetchInterval: REFRESH_MS,
  });
}

export function useNotifications(unread: string) {
  return usePages<NotificationPage>({
    queryKey: [...notificationsKey, 'list'],
    path: '/notifications',
    schema: notificationPageSchema,
    filters: { unread },
    refreshEvery: REFRESH_MS,
  });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: notificationsKey });
}

export function useMarkRead() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => requestNothing(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: refresh,
  });
}

export function useMarkAllRead() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: () => requestNothing('/notifications/read-all', { method: 'POST' }),
    onSuccess: refresh,
  });
}
