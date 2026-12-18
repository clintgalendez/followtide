import { defineConfig, devices } from '@playwright/test';

// Ports differ from development (3000 and 5173) so a running dev server is never mistaken for the
// e2e one, and the tests use their own database. Postgres and Mailpit come from `make services`
// locally and from service containers in CI.
const apiPort = 3100;
const webPort = 4173;
const databaseUrl =
  process.env.E2E_DATABASE_URL ?? 'postgres://followtide:followtide@localhost:5432/followtide_e2e';
export const mailpitUrl = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025';

const backendEnv = {
  ...process.env,
  LOG_LEVEL: 'warn',
  PORT: String(apiPort),
  DATABASE_URL: databaseUrl,
  TEST_DATABASE_URL: databaseUrl,
  PUBLIC_BASE_URL: `http://localhost:${apiPort}`,
  UNSUBSCRIBE_SECRET: 'e2e-only-secret-0000000000000000000000000000',
  SMTP_URL: process.env.E2E_SMTP_URL ?? 'smtp://localhost:1025',
  SMS_PROVIDER: 'log',
  MEETING_PROVIDER: 'fake',
  WORKER_POLL_INTERVAL_MS: '500',
};

export default defineConfig({
  testDir: '.',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : 'list',
  use: {
    baseURL: `http://localhost:${webPort}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'backend',
      // The worker runs in the background of the same shell, so both stop together.
      command:
        'node e2e/prepare-database.ts && (node apps/api/src/worker.ts & node apps/api/src/server.ts)',
      cwd: '..',
      env: backendEnv,
      url: `http://localhost:${apiPort}/readyz`,
      reuseExistingServer: !process.env.CI,
    },
    {
      name: 'web',
      // The production build, served with the same /api proxy as development.
      command: `npm run build -w @followtide/web && npm run preview -w @followtide/web -- --port ${webPort} --strictPort`,
      cwd: '..',
      env: { ...process.env, API_URL: `http://localhost:${apiPort}` },
      url: `http://localhost:${webPort}`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
