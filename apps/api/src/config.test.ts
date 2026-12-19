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
