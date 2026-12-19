import { defineConfig, devices } from '@playwright/test';

const API_PORT = 4100;
const WEB_PORT = 4173;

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
        REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6380',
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
