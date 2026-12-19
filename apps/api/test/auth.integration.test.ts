import { errorResponseSchema, userResponseSchema } from '@devsync/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import mongoose from '../src/infrastructure/mongoose.js';
import { createLogger } from '../src/logger.js';
import { SessionModel } from '../src/modules/auth/session.model.js';
import { errorCode, PASSWORD, startTestApi, type TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await startTestApi();
});
afterAll(() => api.close());

const newUser = (email: string) => ({ displayName: 'Asha', email, password: PASSWORD });

describe('registration', () => {
  it('signs the new user in with a protected cookie', async () => {
    const agent = request.agent(api.app);
    const response = await agent
      .post('/api/v1/auth/register')
      .send(newUser('  Asha@Example.test '))
      .expect(201);
    expect(userResponseSchema.parse(response.body).user.email).toBe('asha@example.test');
    expect(response.headers['set-cookie']?.[0]).toMatch(/HttpOnly/);
    expect(response.headers['set-cookie']?.[0]).toMatch(/SameSite=Lax/);
    await agent.get('/api/v1/auth/me').expect(200);
  });

  it('stores neither the password nor the session token', async () => {
    const response = await request(api.app)
      .post('/api/v1/auth/register')
      .send(newUser('stored@example.test'))
      .expect(201);
    const token = /session=([^;]+)/.exec(response.headers['set-cookie']?.[0] ?? '')?.[1];
    expect(token).toBeTruthy();

    const { db } = mongoose.connection;
    const user = await db?.collection('users').findOne({ email: 'stored@example.test' });
    const sessions = await db?.collection('sessions').find().toArray();
    expect(user?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify([user, sessions])).not.toContain(PASSWORD);
    expect(JSON.stringify(sessions)).not.toContain(token);
    expect(response.text).not.toContain('passwordHash');
  });

  it('rejects an email that differs only in case', async () => {
    await request(api.app).post('/api/v1/auth/register').send(newUser('dup@example.test'));
    const response = await request(api.app)
      .post('/api/v1/auth/register')
      .send(newUser('DUP@example.test'))
      .expect(409);
    expect(errorCode(response)).toBe('EMAIL_TAKEN');
  });

  it('names each invalid field', async () => {
    const response = await request(api.app)
      .post('/api/v1/auth/register')
      .send({ displayName: ' ', email: 'nope', password: 'short' })
      .expect(400);
    const { fields } = errorResponseSchema.parse(response.body).error;
    expect(fields?.map((field) => field.path)).toEqual(['displayName', 'email', 'password']);
  });
});

describe('login', () => {
  it('gives the same answer for a wrong password and an unknown email', async () => {
    const { user } = await api.signUp('Ben');
    const login = (email: string) =>
      request(api.app).post('/api/v1/auth/login').send({ email, password: 'wrong password' });
    const wrongPassword = await login(user.email).expect(401);
    const unknownEmail = await login('nobody@example.test').expect(401);
    const message = (response: { body: unknown }) =>
      errorResponseSchema.parse(response.body).error.message;
    expect(message(wrongPassword)).toBe(message(unknownEmail));
  });

  it('rejects database operators in place of text', async () => {
    const response = await request(api.app)
      .post('/api/v1/auth/login')
      .send({ email: { $ne: null }, password: { $ne: null } })
      .expect(400);
    expect(errorCode(response)).toBe('VALIDATION_FAILED');
  });

  it('limits repeated failures', async () => {
    const limited = createApp({
      config: { NODE_ENV: 'test', AUTH_RATE_LIMIT: 2, TRUST_PROXY: 0, github: null },
      github: null,
      jobs: api.jobs,
      logger: createLogger('silent'),
      probes: [],
    });
    const { user } = await api.signUp('Limited');
    const login = (password: string) =>
      request(limited).post('/api/v1/auth/login').send({ email: user.email, password });
    await login(PASSWORD).expect(200);
    await login('wrong').expect(401);
    await login('wrong').expect(401);
    const response = await login(PASSWORD).expect(429);
    expect(errorCode(response)).toBe('TOO_MANY_REQUESTS');
  });
});

describe('sessions', () => {
  it('stops accepting a cookie after signing out, even a saved copy', async () => {
    const { agent, user } = await api.signUp('Chen');
    const login = await request(api.app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: PASSWORD })
      .expect(200);
    const cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    await request(api.app).get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
    await request(api.app).post('/api/v1/auth/logout').set('Cookie', cookie).expect(204);
    await request(api.app).get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    // The other session belongs to another device and stays signed in.
    await agent.get('/api/v1/auth/me').expect(200);
  });

  it('rejects an expired session', async () => {
    const { agent, user } = await api.signUp('Dana');
    await SessionModel.updateMany({ userId: user.id }, { expiresAt: new Date(Date.now() - 1000) });
    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('signs out other devices when the password changes', async () => {
    const { agent, user } = await api.signUp('Esi');
    const otherDevice = request.agent(api.app);
    await otherDevice
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: PASSWORD })
      .expect(200);

    const newPassword = 'a different passphrase';
    const wrong = await agent
      .post('/api/v1/auth/password')
      .send({ currentPassword: 'not it', newPassword })
      .expect(400);
    expect(errorCode(wrong)).toBe('WRONG_PASSWORD');
    await agent
      .post('/api/v1/auth/password')
      .send({ currentPassword: PASSWORD, newPassword })
      .expect(204);

    await agent.get('/api/v1/auth/me').expect(200);
    await otherDevice.get('/api/v1/auth/me').expect(401);
    const login = (password: string) =>
      request(api.app).post('/api/v1/auth/login').send({ email: user.email, password });
    await login(PASSWORD).expect(401);
    await login(newPassword).expect(200);
  });

  it('refuses a change sent from another website', async () => {
    const { agent } = await api.signUp('Farid');
    const response = await agent
      .patch('/api/v1/auth/me')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ displayName: 'Hacked' })
      .expect(403);
    expect(errorCode(response)).toBe('CROSS_SITE_REQUEST');
  });

  it('ignores fields that users may not set', async () => {
    const { agent, user } = await api.signUp('Gita');
    const response = await agent
      .patch('/api/v1/auth/me')
      .send({ displayName: 'Gita R', email: 'other@example.test', _id: 'x' })
      .expect(200);
    expect(userResponseSchema.parse(response.body).user).toEqual({
      ...user,
      displayName: 'Gita R',
    });
  });
});
