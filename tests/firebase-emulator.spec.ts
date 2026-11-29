import { expect, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import en from '../src/locales/en.json' with { type: 'json' };
import { probeFirestore } from '../worker/src/firebase/firestore';
import { createFirestore } from '../worker/src/firebase/client';
import { generateWalletId } from '../worker/src/security/pins';
import { pinLimitKeys, recordPinFailure } from '../worker/src/security/rateLimits';

const auth = 'http://127.0.0.1:9099';
const firestore = 'http://127.0.0.1:8187';
const password = 'Emulator-Only-Pass-701!';
const updatedPassword = 'Emulator-Only-Pass-902!';
const identity = `${auth}/identitytoolkit.googleapis.com/v1`;

test.beforeAll(async ({ request }) => {
  await expect.poll(async () => {
    try {
      return (await request.get(`${auth}/emulator/v1/projects/demo-savi/oobCodes`, { timeout: 1000 })).status();
    } catch {
      return 0;
    }
  }, { timeout: 15_000 }).toBe(200);
});

async function actionCode(request: APIRequestContext, email: string, requestType: string) {
  const response = await request.get(`${auth}/emulator/v1/projects/demo-savi/oobCodes`);
  const { oobCodes } = await response.json() as { oobCodes: { email: string; requestType: string; oobCode: string }[] };
  const code = oobCodes.filter((item) => item.email === email && item.requestType === requestType).at(-1)?.oobCode;
  if (!code) throw new Error('Expected an emulator email action');
  return code;
}

test('registers, verifies, persists, signs out, rejects incorrect credentials and resets password', async ({ page, request, browser }) => {
  test.setTimeout(45_000);
  const email = `${randomUUID()}@example.test`;
  await page.clock.install();
  const emailRequests: { type: string; hasContinueUrl: boolean }[] = [];
  page.on('request', (request) => {
    if (!request.url().includes('accounts:sendOobCode')) return;
    const body = request.postDataJSON() as { requestType: string; continueUrl?: string };
    emailRequests.push({ type: body.requestType, hasContinueUrl: Object.hasOwn(body, 'continueUrl') });
  });
  await page.goto('/register?next=%2Factivate%2Fdemo-welcome');
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password).fill(password);
  await page.getByRole('button', { name: en.auth.register }).click();
  await expect(page).toHaveURL(/verify-email\?next=/);
  await expect(page.getByText(en.auth.verificationEmulated)).toBeVisible();
  const countdown = page.getByRole('button', { name: /^Resend in/ });
  await expect(countdown).toBeDisabled();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/verify-email$/);
  await expect(countdown).toBeDisabled();
  await page.clock.fastForward(60_000);
  await page.getByRole('button', { name: en.auth.resendVerification }).click();
  await expect(page.getByText(en.auth.verificationEmulated)).toBeVisible();
  await expect(countdown).toBeDisabled();
  const verifyCode = await actionCode(request, email, 'VERIFY_EMAIL');
  const actionPage = await browser.newPage();
  try {
    await actionPage.goto(new URL(`/auth/action?mode=verifyEmail&oobCode=${encodeURIComponent(verifyCode)}`, page.url()).href);
    await actionPage.getByRole('button', { name: en.auth.verifyAction }).click();
    await expect(actionPage.getByText(en.auth.emailVerified)).toBeVisible();
  } finally {
    await actionPage.close();
  }
  await page.getByRole('button', { name: en.auth.checkVerification }).click();
  await expect(page).toHaveURL(/dashboard$/);
  await expect(page.getByRole('heading', { name: en.auth.accountTitle })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: en.auth.accountTitle })).toBeVisible();
  await page.getByRole('button', { name: en.auth.logout }).click();
  await expect(page).toHaveURL(/login$/);

  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password).fill('incorrect-emulator-password');
  await page.getByRole('main').getByRole('button', { name: en.common.signIn }).click();
  await expect(page.getByRole('alert')).toContainText(en.auth.errorCredentials);
  await page.getByRole('link', { name: en.auth.forgot }).click();
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByRole('button', { name: en.auth.sendReset }).click();
  await expect(page.getByText(en.auth.resetEmulated)).toBeVisible();
  const resetCode = await actionCode(request, email, 'PASSWORD_RESET');
  await page.goto(`/auth/action?mode=resetPassword&oobCode=${encodeURIComponent(resetCode)}`);
  await page.getByLabel(en.auth.newPassword, { exact: true }).fill(updatedPassword);
  await page.getByRole('button', { name: en.auth.updatePassword }).click();
  await expect(page.getByText(en.auth.passwordChanged)).toBeVisible();
  await page.goto('/login?next=%2Factivate%2Fdemo-welcome');
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password).fill(updatedPassword);
  await page.getByRole('main').getByRole('button', { name: en.common.signIn }).click();
  await expect(page).toHaveURL(/activate\/demo-welcome$/);
  await expect(page.getByLabel(en.card.pinLabel)).toBeDisabled();
  expect(emailRequests).toEqual([
    { type: 'VERIFY_EMAIL', hasContinueUrl: false },
    { type: 'VERIFY_EMAIL', hasContinueUrl: false },
    { type: 'PASSWORD_RESET', hasContinueUrl: false },
  ]);

  let adminRequests = 0;
  const denyAdmin = async (route: import('@playwright/test').Route) => {
    expect(route.request().headers().authorization?.startsWith('Bearer ')).toBe(true);
    const first = ++adminRequests === 1;
    await route.fulfill({ status: first ? 401 : 403, json: {
      success: false, error: { code: first ? 'UNAUTHORIZED' : 'FORBIDDEN' },
    } });
  };
  await page.route('**/api/admin/health', denyAdmin);
  await page.goto('/admin');
  await expect(page.getByRole('alert')).toHaveText(en.auth.adminDenied);
  expect(adminRequests).toBe(2);
  await page.unroute('**/api/admin/health', denyAdmin);
  await page.route('**/api/admin/health', (route) => route.fulfill({ json: {
    success: true, data: { status: 'ok', firestore: 'reachable' },
  } }));
  await page.reload();
  await expect(page.getByText(en.auth.adminReady)).toBeVisible();
});

test('reports a rejected Firebase email request without claiming it was sent', async ({ page }) => {
  await page.route('**/accounts:sendOobCode?*', (route) => route.fulfill({
    status: 400,
    json: { error: { code: 400, message: 'TOO_MANY_ATTEMPTS_TRY_LATER' } },
  }), { times: 1 });
  await page.goto('/register');
  await page.getByLabel(en.auth.email).fill(`${randomUUID()}@example.test`);
  await page.getByLabel(en.auth.password).fill(password);
  await page.getByRole('button', { name: en.auth.register }).click();
  await expect(page.getByRole('alert')).toContainText(en.auth.errorRate);
  await expect(page.getByRole('alert')).toContainText('auth/too-many-requests');
  await expect(page.getByText(en.auth.verificationEmulated)).toHaveCount(0);
  await expect(page.getByText(en.auth.verificationSent)).toHaveCount(0);
  await page.getByRole('button', { name: en.auth.resendVerification }).click();
  await expect(page.getByText(en.auth.verificationEmulated)).toBeVisible();
});

test('Firestore rules reject anonymous and signed-in clients across all managed collections', async ({ request }) => {
  const account = await request.post(`${identity}/accounts:signUp?key=demo-api-key`, {
    data: { email: `${randomUUID()}@example.test`, password, returnSecureToken: true },
  });
  expect(account.status()).toBe(200);
  const { idToken } = await account.json() as { idToken: string };
  const base = `${firestore}/v1/projects/demo-savi/databases/(default)/documents`;
  for (const collection of ['users', 'wallets', 'activationSecrets', 'admins', 'rateLimits', '_saviFeasibility']) {
    for (const headers of [undefined, { Authorization: `Bearer ${idToken}` }]) {
      expect((await request.get(`${base}/${collection}/fixture`, { headers })).status()).toBe(403);
      expect((await request.patch(`${base}/${collection}/fixture`, {
        headers, data: { fields: { fixture: { booleanValue: true } } },
      })).status()).toBe(403);
    }
  }
});

test('Firestore REST probe writes, reads, commits a transaction and cleans up in the emulator', async () => {
  const results = { write: false, read: false, transaction: false, cleanup: false };
  let recordPath: string | undefined;
  await probeFirestore('demo-savi', 'owner', results, (url, options) => {
    const remote = new URL(String(url));
    if (options?.method === 'DELETE') recordPath = remote.pathname;
    return fetch(`${firestore}${remote.pathname}${remote.search}`, options);
  });
  expect(results).toEqual({ write: true, read: true, transaction: true, cleanup: true });
  expect(recordPath).toBeDefined();
  const record = await fetch(`${firestore}${recordPath}`, { headers: { Authorization: 'Bearer owner' } });
  expect(record.status).toBe(404);
});

test('Phase 3 Firestore client persists PIN failures atomically across client instances', async () => {
  const client = () => createFirestore('demo-savi', async () => 'owner', (input, options) => {
    const remote = new URL(String(input));
    return fetch(`${firestore}${remote.pathname}${remote.search}`, options);
  });
  const walletId = generateWalletId();
  const user = `fixture-${randomUUID()}`;
  const [walletKey, accountKey] = await pinLimitKeys(walletId, user);
  for (let attempt = 1; attempt <= 5; attempt++) {
    const result = await recordPinFailure(client(), walletId, user);
    expect(result.locked).toBe(attempt === 5);
  }
  const db = client();
  expect(await db.read('rateLimits', walletKey)).toMatchObject({ count: 5, lockedUntil: expect.any(String) });
  expect(await db.read('rateLimits', accountKey)).toMatchObject({ count: 5, windowStartedAt: expect.any(String) });
  expect(await recordPinFailure(client(), walletId, user)).toMatchObject({ locked: true });
  expect(await db.read('rateLimits', walletKey)).toMatchObject({ count: 5 });

  await db.create({ collection: 'wallets', id: walletId, data: {
    publicId: walletId, ownerUid: user, lifecycleStatus: 'activated', isEnabled: true, mode: 'personal',
  }, serverTimes: ['createdAt', 'updatedAt'] });
  await db.update({ collection: 'wallets', id: walletId, data: { mode: 'lost' }, serverTimes: ['updatedAt'] });
  expect(await db.query('wallets', { field: 'ownerUid', value: user }, 2)).toMatchObject([{
    publicId: walletId, ownerUid: user, mode: 'lost', createdAt: expect.any(String),
  }]);
});
