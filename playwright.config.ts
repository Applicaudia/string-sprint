import { defineConfig, devices } from '@playwright/test';

// fakepiano e2e (M4 D19): prod-like build + preview server, because the
// service worker (offline-Grand specs) and the capability probe only behave
// in a production build. Port 4173 (vite preview default).
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // shared preview server + SW state
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173/fakepiano/',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'bun run build && bun run preview --port 4173 --strictPort',
    url: 'http://localhost:4173/fakepiano/',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
