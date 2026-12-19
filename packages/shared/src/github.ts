import { z } from 'zod';

const accountSchema = z.object({
  accountLogin: z.string(),
  accountType: z.string(),
});

/** A GitHub App installation that feeds an organization. */
export const githubConnectionSchema = accountSchema.extend({
  id: z.string(),
  status: z.enum(['active', 'suspended', 'access_lost']),
  connectedAt: z.iso.datetime(),
  /** Where the account's owner can change or remove the app's access. */
  manageUrl: z.string(),
});

export const githubStatusSchema = z.object({
  /** False when the server has no GitHub App credentials. */
  isConfigured: z.boolean(),
  connections: z.array(githubConnectionSchema),
});

export const redirectUrlSchema = z.object({ url: z.string() });

export const githubConnectOptionsSchema = z.object({
  installations: z.array(
    accountSchema.extend({ installationId: z.number(), isConnected: z.boolean() }),
  ),
  installUrl: z.string(),
});
export const chooseInstallationSchema = z.object({
  installationId: z.number().int().positive(),
});

/** An incoming GitHub event that could not be processed. */
export const failedDeliverySchema = z.object({
  id: z.string(),
  deliveryId: z.string(),
  eventType: z.string(),
  receivedAt: z.iso.datetime(),
  attempts: z.number(),
  error: z.string(),
  canRetry: z.boolean(),
});
export const failedDeliveryPageSchema = z.object({
  deliveries: z.array(failedDeliverySchema),
  nextCursor: z.string().nullable(),
});

export type GithubConnection = z.infer<typeof githubConnectionSchema>;
export type GithubStatus = z.infer<typeof githubStatusSchema>;
export type GithubConnectOptions = z.infer<typeof githubConnectOptionsSchema>;
export type FailedDelivery = z.infer<typeof failedDeliverySchema>;
export type FailedDeliveryPage = z.infer<typeof failedDeliveryPageSchema>;
