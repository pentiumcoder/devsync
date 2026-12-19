import { randomUUID } from 'node:crypto';
import {
  createdInvitationSchema,
  organizationResponseSchema,
  userResponseSchema,
  type Organization,
  type Role,
  type User,
} from '@devsync/shared';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { startMongo } from '../src/infrastructure/mongo.js';
import mongoose from '../src/infrastructure/mongoose.js';
import { createLogger } from '../src/logger.js';

const baseUri =
  process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27018/devsync_test?directConnection=true';

export const PASSWORD = 'correct horse battery';

export type Agent = ReturnType<typeof request.agent>;
export interface SignedInUser {
  agent: Agent;
  user: User;
}

/** Runs the API against a throwaway database, which `close` deletes. */
export async function startTestApi({ authRateLimit = 1000 } = {}) {
  const uri = new URL(baseUri);
  uri.pathname = `/devsync_test_${randomUUID().slice(0, 8)}`;
  const config = loadConfig({
    NODE_ENV: 'test',
    MONGODB_URI: uri.href,
    REDIS_URL: 'redis://unused',
    AUTH_RATE_LIMIT: String(authRateLimit),
  });
  const logger = createLogger('silent');
  const mongo = startMongo(config.MONGODB_URI, logger);
  await mongo.started;
  const app = createApp({ config, logger, probes: [] });

  return {
    app,
    close: async () => {
      await mongoose.connection.dropDatabase();
      await mongo.close();
    },

    async signUp(name: string): Promise<SignedInUser> {
      const agent = request.agent(app);
      const response = await agent
        .post('/api/v1/auth/register')
        .send({
          displayName: name,
          email: `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`,
          password: PASSWORD,
        })
        .expect(201);
      return { agent, user: userResponseSchema.parse(response.body).user };
    },

    async createOrganization({ agent }: SignedInUser, name = 'Acme'): Promise<Organization> {
      const response = await agent.post('/api/v1/organizations').send({ name }).expect(201);
      return organizationResponseSchema.parse(response.body).organization;
    },

    /** Signs up a new person and brings them in through a real invitation. */
    async addMember(
      admin: SignedInUser,
      organizationId: string,
      name: string,
      role: Role,
    ): Promise<SignedInUser> {
      const member = await this.signUp(name);
      const token = await invite(admin.agent, organizationId, member.user.email, role);
      await member.agent.post('/api/v1/invitations/accept').send({ token }).expect(200);
      return member;
    },
  };
}

export type TestApi = Awaited<ReturnType<typeof startTestApi>>;

/** Returns the secret token from the invitation link. */
export async function invite(
  agent: Agent,
  organizationId: string,
  email: string,
  role: Role = 'developer',
): Promise<string> {
  const response = await agent
    .post(`/api/v1/organizations/${organizationId}/invitations`)
    .send({ email, role })
    .expect(201);
  return createdInvitationSchema.parse(response.body).token;
}

export function errorCode(response: { body: unknown }): string {
  return (response.body as { error: { code: string } }).error.code;
}
