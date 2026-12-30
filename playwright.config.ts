import { defineConfig, devices } from '@playwright/test';

const port = 8767;

export default defineConfig({
  testDir: 'test/browser',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://127.0.0.1:${port}/`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    // Playwright's WebKit only runs on some Linux distributions, so it is for CI and Macs.
    ...(process.env.CI || process.platform === 'darwin'
      ? [{ name: 'webkit', use: devices['Desktop Safari'] }]
      : []),
  ],
  webServer: { command: `node test/browser/server.mjs ${port}`, port, reuseExistingServer: !process.env.CI },
});
