import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));

async function browserDenial(project, apiKey, runId) {
  const browser = await chromium.launch({ executablePath: process.env.SAVI_BROWSER_PATH });
  try {
    const page = await browser.newPage();
    await page.route('http://127.0.0.1:8799/phase3-browser-fixture', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Disposable Firestore browser fixture</title>' }));
    await page.goto('http://127.0.0.1:8799/phase3-browser-fixture');
    const path = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/_phase3_validation/${runId}-main`;
    return await page.evaluate(async ({ path, apiKey }) => {
      const headers = { 'x-goog-api-key': apiKey };
      const statuses = [];
      for (const method of ['GET', 'PATCH']) {
        try {
          const options = method === 'GET' ? { method, headers } : {
            method, headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: { validationFixture: { booleanValue: true } } }),
          };
          const response = await fetch(method === 'PATCH' ? path + '?currentDocument.exists=true' : path,
            { ...options, signal: AbortSignal.timeout(7000), credentials: 'omit' });
          statuses.push(response.status);
        } catch {
          statuses.push('BROWSER_BLOCKED');
        }
      }
      return { read: statuses[0], write: statuses[1] };
    }, { path, apiKey });
  } finally {
    await browser.close();
  }
}

async function main() {
  const env = parseEnv(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8'));
  const web = parseEnv(readFileSync(new URL('../.env.local', import.meta.url), 'utf8'));
  const project = env.FIREBASE_PROJECT_ID;
  const [approval, namedProject] = process.argv.slice(2);
  if (approval !== '--approved-development-project' || project !== namedProject
    || project !== web.VITE_FIREBASE_PROJECT_ID || !/^[a-z][a-z0-9-]{4,29}$/.test(project ?? '')
    || web.VITE_FIREBASE_AUTH_EMULATOR === '1' || !web.VITE_FIREBASE_API_KEY
    || !env.FIREBASE_CLIENT_EMAIL?.endsWith(`@${project}.iam.gserviceaccount.com`) || !env.FIREBASE_PRIVATE_KEY
    || process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST) {
    console.error('Refusing live validation. Verify the approved project, matching bindings, and live configuration.');
    process.exitCode = 1;
    return;
  }

  const runId = `phase3-${randomUUID()}`;
  const gate = randomBytes(32).toString('hex');
  const { outputFiles } = await build({
    absWorkingDir: root, entryPoints: ['scripts/phase3-validation-worker.ts'],
    bundle: true, platform: 'browser', format: 'esm', write: false, logLevel: 'silent',
  });
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: outputFiles[0].text, compatibilityDate: '2026-11-28', host: '127.0.0.1',
    bindings: {
      FIREBASE_PROJECT_ID: project, FIREBASE_CLIENT_EMAIL: env.FIREBASE_CLIENT_EMAIL,
      FIREBASE_PRIVATE_KEY: env.FIREBASE_PRIVATE_KEY, WEB_API_KEY: web.VITE_FIREBASE_API_KEY,
      RUN_ID: runId, RUN_GATE: gate,
    },
  }));
  try {
    console.log(JSON.stringify({ project, database: '(default)', runId, runtime: 'local workerd' }));
    const response = await worker.dispatchFetch('http://127.0.0.1/validate', {
      method: 'POST', headers: { Authorization: `Bearer ${gate}` },
    });
    const result = await response.json();
    console.log(JSON.stringify(result, null, 2));
    const browser = await browserDenial(project, web.VITE_FIREBASE_API_KEY, runId);
    console.log(JSON.stringify({ signedOutBrowser: browser }));
    const denied = (status) => [401, 403, 'BROWSER_BLOCKED'].includes(status);
    if (!response.ok || !denied(browser.read) || !denied(browser.write)) process.exitCode = 1;
  } finally {
    await worker.dispose();
  }
}

main().catch(() => {
  console.error('Phase 3 local runner failed to start or complete. See the preceding sanitized result.');
  process.exitCode = 1;
});
