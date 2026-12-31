import { defineConfig, devices } from '@playwright/test';

const PORT = 8787;
/** Set this to test with a Chromium that Playwright did not download itself. */
const executablePath = process.env['CHROMIUM_PATH'];

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  forbidOnly: process.env['CI'] !== undefined,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    ...(executablePath && { launchOptions: { executablePath } }),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // The built site in the runtime Cloudflare uses, with its local D1.
    command: 'npm run build && npm run serve',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: process.env['CI'] === undefined,
    timeout: 120_000,
  },
});
