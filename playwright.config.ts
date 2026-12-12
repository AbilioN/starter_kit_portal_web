import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests of the customer portal against the real stack: the CRM,
 * the platform and Mailpit.
 *
 * Run them with `npm run test:e2e` (scripts/e2e.sh), not `npx playwright
 * test` directly: the script first gives the CRM's "e2e" tenant a fresh
 * database, then runs the browser in Docker. See tests/e2e/README.md.
 */
export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',

  // One worker, in file order: every test shares the CRM's e2e tenant.
  fullyParallel: false,
  workers: 1,

  forbidOnly: !!process.env.CI,
  retries: 0,

  // The dev server compiles a page the first time it is visited, and a
  // platform webhook can wait for the CRM's next outbox sweep.
  timeout: 120_000,
  expect: { timeout: 15_000 },

  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],

  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3005',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      // Customers open the portal from an e-mail, on a phone.
      name: 'phone',
      testMatch: /inquiry\.spec\.ts/,
      use: { ...devices['Pixel 7'], locale: 'en-US' },
    },
    {
      name: 'desktop',
      testIgnore: /inquiry\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 }, locale: 'en-US' },
    },
  ],
});
