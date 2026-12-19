import { z } from 'zod';
import { pageQuerySchema } from './pagination.js';
import { reviewStateSchema } from './pull-requests.js';

export const notificationTypeSchema = z.enum([
  'review_requested',
  'pull_request_reviewed',
  'pull_request_merged',
  'workflow_failed',
]);

export const notificationDetailsSchema = z.object({
  repositoryName: z.string(),
  /** The pull request's title or the workflow's name. */
  title: z.string(),
  /** The pull request or run that the notification opens. */
  targetId: z.string(),
  number: z.number(),
  actorLogin: z.string().nullable(),
  reviewState: reviewStateSchema.optional(),
  branch: z.string().optional(),
});

export const notificationSchema = z.object({
  id: z.string(),
  type: notificationTypeSchema,
  organizationSlug: z.string(),
  details: notificationDetailsSchema,
  isRead: z.boolean(),
  createdAt: z.iso.datetime(),
});
export const notificationPageSchema = z.object({
  notifications: z.array(notificationSchema),
  nextCursor: z.string().nullable(),
});
export const notificationQuerySchema = pageQuerySchema.extend({
  unread: z.enum(['true']).optional(),
});
export const unreadCountSchema = z.object({ count: z.number() });

export type NotificationType = z.infer<typeof notificationTypeSchema>;
export type NotificationDetails = z.infer<typeof notificationDetailsSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type NotificationPage = z.infer<typeof notificationPageSchema>;
export type NotificationQuery = z.infer<typeof notificationQuerySchema>;
