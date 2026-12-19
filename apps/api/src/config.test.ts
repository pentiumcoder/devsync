import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const required = {
  MONGODB_URI: 'mongodb://localhost:27018/devsync',
  REDIS_URL: 'redis://localhost:6380',
};

describe('loadConfig', () => {
  it('applies defaults', () => {
    expect(loadConfig(required)).toMatchObject({
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: 4000,
      LOG_LEVEL: 'info',
    });
  });

  it('names every missing variable', () => {
    expect(() => loadConfig({})).toThrow(/MONGODB_URI[\s\S]*REDIS_URL/);
  });

  it.each([['abc'], ['70000'], ['1.5']])('rejects PORT=%s', (PORT) => {
    expect(() => loadConfig({ ...required, PORT })).toThrow(/PORT/);
  });

  it('does not reveal a rejected connection string', () => {
    const load = () => loadConfig({ ...required, MONGODB_URI: 'http://user:hunter2@db' });
    expect(load).toThrow(/MONGODB_URI/);
    expect(load).not.toThrow(/hunter2/);
  });
});

describe('GitHub settings', () => {
  const pem = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
  const github = {
    ...required,
    GITHUB_APP_ID: '1',
    GITHUB_APP_SLUG: 'devsync',
    GITHUB_APP_PRIVATE_KEY: pem,
    GITHUB_CLIENT_ID: 'id',
    GITHUB_CLIENT_SECRET: 'secret',
    GITHUB_WEBHOOK_SECRET: 'hook',
  };

  it('are optional, also when left empty', () => {
    expect(loadConfig(required).github).toBeNull();
    expect(loadConfig({ ...required, GITHUB_APP_ID: '' }).github).toBeNull();
  });

  it.each([
    ['a PEM', pem],
    ['a PEM on one line', pem.replaceAll('\n', '\\n')],
    ['base64', Buffer.from(pem).toString('base64')],
  ])('accept the private key as %s', (_name, key) => {
    expect(loadConfig({ ...github, GITHUB_APP_PRIVATE_KEY: key }).github?.privateKey).toBe(pem);
  });

  it('must be complete', () => {
    expect(() => loadConfig({ ...github, GITHUB_WEBHOOK_SECRET: '' })).toThrow(
      /GITHUB_WEBHOOK_SECRET/,
    );
  });

  it('do not reveal an invalid private key', () => {
    const load = () => loadConfig({ ...github, GITHUB_APP_PRIVATE_KEY: 'oops-private' });
    expect(load).toThrow(/GITHUB_APP_PRIVATE_KEY/);
    expect(load).not.toThrow(/oops-private/);
  });
});
