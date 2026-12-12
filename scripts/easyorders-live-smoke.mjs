// Read-only release checks. Credentials stay in ignored local files and memory.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = 'https://savi-dev.savi-smart-platform.workers.dev';
const web = parseEnv(readFileSync('.env.local', 'utf8'));
const credentials = parseEnv(readFileSync('.env.savi-dev-test.local', 'utf8'));
assert.equal(web.VITE_FIREBASE_PROJECT_ID, 'savi-smart-platform');
const browser = await chromium.launch({ executablePath: process.env.SAVI_BROWSER_PATH });
try {
  const page = await browser.newPage();
  await page.goto(origin + '/admin/settings');
  await page.getByLabel('Email address', { exact: true }).fill(credentials.ADMIN_TEST_EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(credentials.ADMIN_TEST_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Easy Orders integration', exact: true }).waitFor();
  assert(await page.getByText('Configured', { exact: true }).first().isVisible());
  assert(await page.getByText(origin + '/api/webhooks/easyorders', { exact: true }).isVisible());
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  assert((await page.request.get(origin + '/api/health')).ok());
  assert.equal((await page.request.get(origin + '/api/admin/integrations/easyorders')).status(), 401);
  const webhook = await page.request.post(origin + '/api/webhooks/easyorders', { data: {} });
  assert.equal(webhook.status(), 403);
  const card = await page.request.get(origin + '/c/invalid', { headers: { Accept: 'text/html', 'Sec-Fetch-Mode': 'navigate' } });
  assert.equal(card.status(), 200);
  const html = await (await page.request.get(origin + '/')).text();
  const local = readFileSync('dist-savi-dev/index.html', 'utf8');
  const entry = local.match(/src="(\/assets\/index-[^"]+\.js)"/)[1];
  assert(html.includes(entry));
  console.log(JSON.stringify({ origin, dashboard: 'authenticated', layout: [320, 1440], health: 200,
    signedOutSettings: 401, webhook: 403, integration: 'configured', deployedAssetsMatch: true }));
} finally { await browser.close(); }
