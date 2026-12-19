import * as shared from '@devsync/shared';
import { z } from 'zod';

type Method = 'get' | 'post' | 'patch' | 'delete';

interface Operation {
  method: Method;
  path: string;
  tag: string;
  summary: string;
  query?: z.ZodObject;
  body?: z.ZodType;
  /** The success status, with the shape of its body if it has one. */
  status?: number;
  response?: z.ZodType;
  isPublic?: boolean;
}

const org = '/organizations/{organizationId}';

/** Every endpoint of the API. A test checks this list against the running app. */
export const operations: Operation[] = [
  // Health
  {
    method: 'get',
    path: '/health',
    tag: 'Health',
    summary: 'Is the API running?',
    isPublic: true,
    response: z.object({ status: z.literal('ok') }),
  },
  {
    method: 'get',
    path: '/health/ready',
    tag: 'Health',
    summary: 'Are the databases reachable? Answers 503 with the same body if not.',
    isPublic: true,
    response: shared.readinessSchema,
  },
  // Account
  {
    method: 'post',
    path: '/auth/register',
    tag: 'Account',
    summary: 'Create an account and sign in',
    isPublic: true,
    body: shared.registerSchema,
    status: 201,
    response: shared.userResponseSchema,
  },
  {
    method: 'post',
    path: '/auth/login',
    tag: 'Account',
    summary: 'Sign in',
    isPublic: true,
    body: shared.loginSchema,
    response: shared.userResponseSchema,
  },
  {
    method: 'post',
    path: '/auth/logout',
    tag: 'Account',
    summary: 'Sign out',
    isPublic: true,
    status: 204,
  },
  {
    method: 'get',
    path: '/auth/me',
    tag: 'Account',
    summary: 'Get your profile',
    response: shared.userResponseSchema,
  },
  {
    method: 'patch',
    path: '/auth/me',
    tag: 'Account',
    summary: 'Change your name',
    body: shared.updateProfileSchema,
    response: shared.userResponseSchema,
  },
  {
    method: 'post',
    path: '/auth/password',
    tag: 'Account',
    summary: 'Change your password and sign out other devices',
    body: shared.changePasswordSchema,
    status: 204,
  },
  {
    method: 'post',
    path: '/github/link',
    tag: 'Account',
    summary: 'Get the address for linking your GitHub account',
    response: shared.redirectUrlSchema,
  },
  {
    method: 'delete',
    path: '/github/link',
    tag: 'Account',
    summary: 'Unlink your GitHub account',
    status: 204,
  },
  {
    method: 'get',
    path: '/github/callback',
    tag: 'Account',
    summary: 'Where GitHub returns the browser. Redirects to a page.',
    query: z.object({ state: z.string(), code: z.string().optional() }),
    status: 303,
  },
  // Organizations
  {
    method: 'get',
    path: '/organizations',
    tag: 'Organizations',
    summary: 'List your organizations',
    response: shared.organizationListSchema,
  },
  {
    method: 'post',
    path: '/organizations',
    tag: 'Organizations',
    summary: 'Create an organization',
    body: shared.organizationInputSchema,
    status: 201,
    response: shared.organizationResponseSchema,
  },
  {
    method: 'get',
    path: org,
    tag: 'Organizations',
    summary: 'Get an organization',
    response: shared.organizationResponseSchema,
  },
  {
    method: 'patch',
    path: org,
    tag: 'Organizations',
    summary: 'Rename an organization (admin)',
    body: shared.organizationInputSchema,
    response: shared.organizationResponseSchema,
  },
  {
    method: 'get',
    path: `${org}/dashboard`,
    tag: 'Organizations',
    summary: 'Get the overview figures',
    response: shared.dashboardSchema,
  },
  {
    method: 'get',
    path: `${org}/audit-log`,
    tag: 'Organizations',
    summary: 'List changes, newest first (admin)',
    query: shared.pageQuerySchema,
    response: shared.auditPageSchema,
  },
  // Members
  {
    method: 'get',
    path: `${org}/members`,
    tag: 'Members',
    summary: 'List members',
    query: shared.pageQuerySchema,
    response: shared.memberPageSchema,
  },
  {
    method: 'patch',
    path: `${org}/members/{userId}`,
    tag: 'Members',
    summary: 'Change a role (admin)',
    body: shared.changeRoleSchema,
    status: 204,
  },
  {
    method: 'delete',
    path: `${org}/members/{userId}`,
    tag: 'Members',
    summary: 'Leave, or remove someone else (admin)',
    status: 204,
  },
  {
    method: 'get',
    path: `${org}/invitations`,
    tag: 'Members',
    summary: 'List open invitations (admin)',
    response: shared.invitationListSchema,
  },
  {
    method: 'post',
    path: `${org}/invitations`,
    tag: 'Members',
    summary: 'Create an invitation. The token is only returned here (admin)',
    body: shared.invitationInputSchema,
    status: 201,
    response: shared.createdInvitationSchema,
  },
  {
    method: 'delete',
    path: `${org}/invitations/{invitationId}`,
    tag: 'Members',
    summary: 'Revoke an invitation (admin)',
    status: 204,
  },
  {
    method: 'post',
    path: '/invitations/preview',
    tag: 'Members',
    summary: 'See what an invitation is for',
    isPublic: true,
    body: shared.invitationTokenSchema,
    response: shared.invitationPreviewSchema,
  },
  {
    method: 'post',
    path: '/invitations/accept',
    tag: 'Members',
    summary: 'Accept an invitation',
    body: shared.invitationTokenSchema,
    response: shared.organizationResponseSchema,
  },
  // GitHub connection
  {
    method: 'get',
    path: `${org}/github`,
    tag: 'GitHub connection',
    summary: 'List connected GitHub accounts (admin)',
    response: shared.githubStatusSchema,
  },
  {
    method: 'post',
    path: `${org}/github/connect`,
    tag: 'GitHub connection',
    summary: 'Get the address for connecting GitHub (admin)',
    response: shared.redirectUrlSchema,
  },
  {
    method: 'get',
    path: `${org}/github/connect/{signInId}`,
    tag: 'GitHub connection',
    summary: 'List GitHub accounts you may connect (admin)',
    response: shared.githubConnectOptionsSchema,
  },
  {
    method: 'post',
    path: `${org}/github/connect/{signInId}`,
    tag: 'GitHub connection',
    summary: 'Connect one of them (admin)',
    body: shared.chooseInstallationSchema,
    status: 204,
  },
  {
    method: 'delete',
    path: `${org}/github/connections/{connectionId}`,
    tag: 'GitHub connection',
    summary: 'Disconnect and delete the copied data (admin)',
    status: 204,
  },
  {
    method: 'get',
    path: `${org}/github/failed-deliveries`,
    tag: 'GitHub connection',
    summary: 'List events that could not be processed (admin)',
    query: shared.pageQuerySchema,
    response: shared.failedDeliveryPageSchema,
  },
  {
    method: 'post',
    path: `${org}/github/failed-deliveries/{deliveryId}/retry`,
    tag: 'GitHub connection',
    summary: 'Process one of them again (admin)',
    status: 202,
  },
  {
    method: 'post',
    path: '/webhooks/github',
    tag: 'GitHub connection',
    summary: 'Receives signed events from GitHub',
    isPublic: true,
    status: 202,
    response: z.object({ status: z.string() }),
  },
  // Repositories
  {
    method: 'get',
    path: `${org}/repositories`,
    tag: 'Repositories',
    summary: 'List repositories you can see',
    query: shared.repositoryQuerySchema,
    response: shared.repositoryPageSchema,
  },
  {
    method: 'post',
    path: `${org}/repositories/sync`,
    tag: 'Repositories',
    summary: 'Look for new repositories on GitHub (admin, lead)',
    status: 202,
  },
  {
    method: 'get',
    path: `${org}/repositories/{repositoryId}`,
    tag: 'Repositories',
    summary: 'Get a repository',
    response: shared.repositoryResponseSchema,
  },
  {
    method: 'patch',
    path: `${org}/repositories/{repositoryId}`,
    tag: 'Repositories',
    summary: 'Start or stop tracking (admin, lead)',
    body: shared.trackRepositorySchema,
    response: shared.repositoryResponseSchema,
  },
  {
    method: 'post',
    path: `${org}/repositories/{repositoryId}/sync`,
    tag: 'Repositories',
    summary: 'Sync now (admin, lead)',
    status: 202,
  },
  {
    method: 'get',
    path: `${org}/pull-requests`,
    tag: 'Repositories',
    summary: 'List pull requests, latest activity first',
    query: shared.pullRequestQuerySchema,
    response: shared.pullRequestPageSchema,
  },
  {
    method: 'get',
    path: `${org}/pull-requests/{pullRequestId}`,
    tag: 'Repositories',
    summary: 'Get a pull request and its reviews',
    response: shared.pullRequestResponseSchema,
  },
  {
    method: 'get',
    path: `${org}/workflow-runs`,
    tag: 'Repositories',
    summary: 'List workflow runs, newest first',
    query: shared.workflowRunQuerySchema,
    response: shared.workflowRunPageSchema,
  },
  {
    method: 'get',
    path: `${org}/workflow-runs/{workflowRunId}`,
    tag: 'Repositories',
    summary: 'Get a workflow run',
    response: shared.workflowRunResponseSchema,
  },
  // Notifications
  {
    method: 'get',
    path: '/notifications',
    tag: 'Notifications',
    summary: 'List your notifications, newest first',
    query: shared.notificationQuerySchema,
    response: shared.notificationPageSchema,
  },
  {
    method: 'get',
    path: '/notifications/unread-count',
    tag: 'Notifications',
    summary: 'Count your unread notifications',
    response: shared.unreadCountSchema,
  },
  {
    method: 'post',
    path: '/notifications/read-all',
    tag: 'Notifications',
    summary: 'Mark all as read',
    status: 204,
  },
  {
    method: 'patch',
    path: '/notifications/{notificationId}/read',
    tag: 'Notifications',
    summary: 'Mark one as read',
    status: 204,
  },
];

const json = (schema: z.ZodType, io: 'input' | 'output') => {
  const { $schema: _omitted, ...jsonSchema } = z.toJSONSchema(schema, {
    io,
    target: 'draft-2020-12',
    unrepresentable: 'any',
  });
  return jsonSchema;
};

function describe({
  path,
  tag,
  summary,
  query,
  body,
  status = 200,
  response,
  isPublic,
}: Operation) {
  const pathParameters = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));
  const queryParameters = Object.entries(query?.shape ?? {}).map(([name, schema]) => ({
    name,
    in: 'query',
    required: !z.safeParse(schema as z.ZodType, undefined).success,
    schema: json(schema as z.ZodType, 'input'),
  }));
  return {
    tags: [tag],
    summary,
    parameters: [...pathParameters, ...queryParameters],
    ...(body && {
      requestBody: {
        required: true,
        content: { 'application/json': { schema: json(body, 'input') } },
      },
    }),
    responses: {
      [status]: {
        description: 'Success',
        ...(response && {
          content: { 'application/json': { schema: json(response, 'output') } },
        }),
      },
      default: { $ref: '#/components/responses/Error' },
    },
    security: isPublic ? [] : [{ session: [] }],
  };
}

export function createOpenApiDocument() {
  const paths: Record<string, Partial<Record<Method, ReturnType<typeof describe>>>> = {};
  for (const operation of operations) {
    (paths[operation.path] ??= {})[operation.method] = describe(operation);
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'DevSync API',
      version: '1',
      description:
        'Lists return pages. Pass nextCursor from one response as the cursor of the next request. ' +
        'Organizations, and private repositories you cannot read on GitHub, answer 404.',
    },
    servers: [{ url: '/api/v1' }],
    paths,
    components: {
      securitySchemes: {
        session: { type: 'apiKey', in: 'cookie', name: 'devsync_session' },
      },
      responses: {
        Error: {
          description: 'The request failed',
          content: { 'application/json': { schema: json(shared.errorResponseSchema, 'output') } },
        },
      },
    },
  };
}
