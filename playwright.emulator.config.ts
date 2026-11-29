import { defineConfig } from '@playwright/test';
import base from './playwright.config';

const url = 'http://127.0.0.1:5174';

export default defineConfig({
  ...base,
  testIgnore: [],
  outputDir: 'test-results/emulator',
  testMatch: '**/firebase-emulator.spec.ts',
  use: { ...base.use, baseURL: url },
  webServer: {
    command: 'npm run dev -- --port 5174 --bypass-lock',
    url,
    reuseExistingServer: process.env.SAVI_REUSE_TEST_SERVERS === '1',
    env: {
      SAVI_VITE_CACHE_DIR: 'node_modules/.vite-emulator-tests',
      VITE_FIREBASE_AUTH_EMULATOR: '1',
      VITE_FIREBASE_API_KEY: 'demo-api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-savi.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo-savi',
      VITE_FIREBASE_STORAGE_BUCKET: 'demo-savi.appspot.com',
      VITE_FIREBASE_MESSAGING_SENDER_ID: '123456789',
      VITE_FIREBASE_APP_ID: '1:123456789:web:demo',
    },
  },
});
