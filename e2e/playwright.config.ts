import {defineConfig} from '@playwright/test';

// The tests run against the local stack (`scripts/app.sh start`); BASE_URL points them elsewhere.
const baseURL = process.env.BASE_URL ?? 'http://localhost:8080';

export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  // One worker: the tests share one league data set per run and the stack is a single small container.
  workers: 1,
  timeout: 60_000,
  expect: {timeout: 10_000},
  reporter: process.env.CI ? [['list'], ['html', {open: 'never'}]] : 'list',
  use: {
    baseURL,
    viewport: {width: 1400, height: 1000}, // desktop layout: page actions are in the right-hand column
    storageState: '.auth/state.json',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Only used by scripts/test-e2e.sh when the browser runs in Docker: localhost then means the host PC.
    launchOptions: {args: process.env.E2E_HOST_RESOLVER ? [`--host-resolver-rules=${process.env.E2E_HOST_RESOLVER}`] : []},
  },
});
