import { readFileSync } from 'node:fs';
import { get as httpsGet } from 'node:https';
import { parseEnv } from 'node:util';

const [hostArgument, role = 'anonymous'] = process.argv.slice(2);
const configuredProject = 'savi-smart-platform';
const requests = 15;
const hostPattern = /^https:\/\/savi-dev\.[a-z0-9-]+\.workers\.dev\/?$/;
const userAgent = 'SAVI Phase 3 validation';

async function get(url, headers = {}) {
  const response = await fetch(url, {
    headers: { 'User-Agent': userAgent, ...headers },
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20_000),
  });
  const rawRay = response.headers.get('cf-ray');
  const ray = /^[a-f0-9]+(?:-[A-Z0-9]+)?$/i.test(rawRay ?? '') ? rawRay : null;
  return { response, ray };
}

async function testAccount() {
  let web;
  let credentials;
  try {
    web = parseEnv(readFileSync(new URL('../.env.local', import.meta.url), 'utf8'));
    credentials = parseEnv(readFileSync(new URL('../.env.savi-dev-test.local', import.meta.url), 'utf8'));
  } catch {
    throw new Error('TEST_CONFIGURATION_MISSING');
  }
  const email = credentials[`${role.toUpperCase()}_TEST_EMAIL`];
  const password = credentials[`${role.toUpperCase()}_TEST_PASSWORD`];
  if (web.VITE_FIREBASE_PROJECT_ID !== configuredProject || !web.VITE_FIREBASE_API_KEY || !email || !password) {
    throw new Error('TEST_CONFIGURATION_MISSING');
  }
  const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': web.VITE_FIREBASE_API_KEY },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const data = await response.json();
  if (!response.ok || typeof data.idToken !== 'string') throw new Error('FIREBASE_SIGN_IN_FAILED');
  return { Authorization: `Bearer ${data.idToken}` };
}

function navigation(url) {
  return new Promise((resolve, reject) => {
    const request = httpsGet(url, {
      headers: { 'User-Agent': userAgent, 'Sec-Fetch-Mode': 'navigate', Accept: 'text/html' },
      signal: AbortSignal.timeout(20_000),
    }, (response) => {
      response.resume();
      resolve({ status: response.statusCode, isHtml: Boolean(response.headers['content-type']?.includes('text/html')) });
    });
    request.once('error', reject);
  });
}

async function batch(origin, path, expectedStatus, headers = {}, count = requests, validate = () => true) {
  const started = new Date().toISOString();
  const rows = [];
  for (let index = 0; index < count; index++) {
    const { response, ray } = await get(origin + path, headers);
    const envelope = await response.json().catch(() => null);
    const matches = response.status === expectedStatus && validate(envelope);
    rows.push({ status: response.status, ray, matches });
    if (index + 1 < count) await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (rows.some((row) => !row.matches)) process.exitCode = 1;
  console.log(JSON.stringify({ role, path, expectedStatus, started, finished: new Date().toISOString(), rows }));
}

async function main() {
  if (!hostPattern.test(hostArgument ?? '') || !['anonymous', 'normal', 'admin'].includes(role)) {
    throw new Error('INVALID_RUN_TARGET');
  }
  const origin = new URL(hostArgument).origin;
  const started = new Date().toISOString();
  console.log(JSON.stringify({ origin, role, started }));
  if (role === 'anonymous') {
    await batch(origin, '/api/health', 200, {}, requests, (body) => body?.data?.status === 'ok');
    for (const path of ['/api/me', '/api/admin/health']) {
      for (const headers of [{}, { Authorization: 'Bearer invalid' }]) {
        await batch(origin, path, 401, headers, 1, (body) => body?.error?.code === 'UNAUTHORIZED');
      }
    }
    for (const path of ['/login', '/c/demo-lost', '/admin']) {
      const { status, isHtml } = await navigation(origin + path);
      if (status !== 200 || !isHtml) process.exitCode = 1;
      console.log(JSON.stringify({ path, status, isHtml }));
    }
  } else {
    const headers = await testAccount();
    if (role === 'normal') {
      await batch(origin, '/api/me', 200, headers, requests,
        (body) => body?.success === true && body?.data?.emailVerified === true && body?.data?.isAdmin === false);
      await batch(origin, '/api/admin/health', 403, headers, 1, (body) => body?.error?.code === 'FORBIDDEN');
    } else {
      await batch(origin, '/api/admin/health', 200, headers, requests, (body) => body?.data?.firestore === 'reachable');
      // Keep the same-status identity control in a separate Analytics time bucket.
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await batch(origin, '/api/me', 200, headers, 1,
        (body) => body?.success === true && body?.data?.emailVerified === true && body?.data?.isAdmin === true);
    }
  }
  console.log(JSON.stringify({ role, finished: new Date().toISOString() }));
}

main().catch((error) => {
  const safe = ['INVALID_RUN_TARGET', 'TEST_CONFIGURATION_MISSING', 'FIREBASE_SIGN_IN_FAILED'];
  console.error(safe.includes(error?.message) ? error.message : 'REMOTE_SMOKE_REQUEST_FAILED');
  process.exitCode = 1;
});
