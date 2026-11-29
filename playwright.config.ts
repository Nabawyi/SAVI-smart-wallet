import { defineConfig, devices } from '@playwright/test';

const localUrl = 'http://127.0.0.1:5175';

export default defineConfig({
  testDir: './tests',
  outputDir: 'test-results/public',
  testIgnore: '**/firebase-emulator.spec.ts',
  use: {
    baseURL: localUrl,
    launchOptions: { executablePath: process.env.SAVI_BROWSER_PATH },
  },
  projects: [{ name: 'Chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev -- --port 5175 --bypass-lock',
    url: localUrl,
    reuseExistingServer: process.env.SAVI_REUSE_TEST_SERVERS === '1',
    env: {
      SAVI_VITE_CACHE_DIR: 'node_modules/.vite-public-tests',
      VITE_FIREBASE_API_KEY: '',
      VITE_FIREBASE_AUTH_DOMAIN: '',
      VITE_FIREBASE_PROJECT_ID: '',
      VITE_FIREBASE_APP_ID: '',
    },
  },
});
