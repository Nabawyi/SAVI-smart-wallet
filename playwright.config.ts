import { defineConfig, devices } from '@playwright/test';

const localUrl = 'http://127.0.0.1:5173';

export default defineConfig({
  testDir: './tests',
  use: {
    baseURL: localUrl,
    launchOptions: { executablePath: process.env.SAVI_BROWSER_PATH },
  },
  projects: [{ name: 'Chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: localUrl,
    reuseExistingServer: !process.env.CI,
  },
});
