import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, '');
const IS_CI = Boolean(process.env.CI);
const USE_EXTERNAL_SERVER = Boolean(process.env.BASE_URL);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: IS_CI ? 2 : 1,
  forbidOnly: IS_CI,
  retries: IS_CI ? 2 : 0,
  timeout: 45_000,
  expect: {
    timeout: 12_000,
  },
  reporter: IS_CI
    ? [
        ['github'],
        ['html', { open: 'never', outputFolder: 'playwright-report' }],
        ['list'],
      ]
    : [
        ['list'],
        ['html', { open: 'never', outputFolder: 'playwright-report' }],
      ],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 12_000,
    navigationTimeout: 20_000,
  },
  projects: [
    {
      name: 'desktop-1440',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'laptop-1280',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 720 },
      },
    },
    {
      name: 'tablet-768',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 768, height: 1024 },
        isMobile: false,
        hasTouch: true,
      },
    },
    {
      name: 'mobile-390',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: USE_EXTERNAL_SERVER
    ? undefined
    : {
        command: 'npx tsx server.ts',
        url: `${BASE_URL}/api/health`,
        reuseExistingServer: !IS_CI,
        timeout: 60_000,
        env: {
          NODE_ENV: 'test',
          PORT: String(PORT),
          ENABLE_SIMULATOR: 'true',
          SIMULATOR_INTERVAL_MS: '1200',
          MAX_OVERS_PER_INNINGS: '5',
          DATABASE_URL: '',
          DIRECT_URL: '',
          REDIS_URL: '',
          GEMINI_API_KEY: '',
          JWT_SECRET: process.env.JWT_SECRET || 'ci-e2e-test-secret-only-not-for-prod',
        },
      },
});
