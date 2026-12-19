import { generateKeyPairSync } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

const API_PORT = 4100;
const WEB_PORT = 4173;
const GITHUB_PORT = 4200;
const GITHUB_URL = `http://127.0.0.1:${GITHUB_PORT}`;

// Made up for each test run, and shared by the API and the simulated GitHub.
const githubKey = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString();

// Runs the production builds, so run `pnpm build` first.
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://127.0.0.1:${WEB_PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'mobile', use: devices['Pixel 7'] },
  ],
  webServer: [
    {
      command: 'node ../apps/api/node_modules/tsx/dist/cli.mjs fake-github-server.ts',
      cwd: 'e2e',
      url: `${GITHUB_URL}/control/health`,
      env: {
        PORT: String(GITHUB_PORT),
        PRIVATE_KEY: githubKey,
        DEVSYNC_URL: `http://127.0.0.1:${WEB_PORT}`,
      },
    },
    {
      command: 'node dist/main.js',
      cwd: 'apps/api',
      url: `http://127.0.0.1:${API_PORT}/api/v1/health/ready`,
      env: {
        NODE_ENV: 'production',
        PORT: String(API_PORT),
        // Every test signs up new users from the same address.
        AUTH_RATE_LIMIT: '1000',
        MONGODB_URI:
          process.env.TEST_MONGODB_URI ??
          'mongodb://127.0.0.1:27018/devsync_e2e?directConnection=true',
        // Database 1, so that an app running on this computer does not take the tests' jobs.
        REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6380/1',
        GITHUB_APP_ID: '42',
        GITHUB_APP_SLUG: 'devsync-test',
        GITHUB_APP_PRIVATE_KEY: githubKey,
        GITHUB_CLIENT_ID: 'test-client',
        GITHUB_CLIENT_SECRET: 'test-client-secret',
        GITHUB_WEBHOOK_SECRET: 'test-webhook-secret',
        GITHUB_API_URL: GITHUB_URL,
        GITHUB_WEB_URL: GITHUB_URL,
      },
    },
    {
      command: 'node node_modules/vite/bin/vite.js preview',
      cwd: 'apps/web',
      url: `http://127.0.0.1:${WEB_PORT}`,
      env: { API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
