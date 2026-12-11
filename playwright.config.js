import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/ui',
  workers: 1,
  timeout: 18000,
  expect: { timeout: 4000 },
  use: {
    browserName: 'chromium',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    viewport: { width: 1376, height: 768 },
    actionTimeout: 4500,
    screenshot: 'only-on-failure',
  },
});
