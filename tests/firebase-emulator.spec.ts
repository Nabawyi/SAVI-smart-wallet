import { expect, test } from '@playwright/test';
import type { APIRequestContext, Locator } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import jsQR from 'jsqr';
import { decodeJwt } from 'jose';
import en from '../src/locales/en.json' with { type: 'json' };
import ar from '../src/locales/ar.json' with { type: 'json' };
import { probeFirestore } from '../worker/src/firebase/firestore';
import { createFirestore } from '../worker/src/firebase/client';
import type { Write } from '../worker/src/firebase/client';
import { createPinSecurity, generateWalletId } from '../worker/src/security/pins';
import { pinLimitKeys, profileWriteKey, recordPinFailure } from '../worker/src/security/rateLimits';
import { createApi } from '../worker/src/index';
import type { DashboardView, ProfileView } from '../shared/profile';
import { walletIdPattern } from '../shared/wallets';
import type { AdminWallet, OwnedWalletPage, WalletPage, WalletStats } from '../shared/wallets';

const auth = 'http://127.0.0.1:9099';
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8187';
if (!/^127\.0\.0\.1:[0-9]{2,5}$/.test(emulatorHost)) throw new Error('Expected a loopback Firestore emulator');
const firestore = `http://${emulatorHost}`;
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
  await expect(page.getByRole('heading', { name: en.dashboard.personal })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: en.dashboard.personal })).toBeVisible();
  await page.getByRole('link', { name: en.ux.settings }).click();
  await page.getByRole('button', { name: en.auth.logout }).click();
  await expect(page).toHaveURL(/login(?:\?next=.*)?$/);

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
  await page.route('**/api/admin/stats', (route) => route.fulfill({ json: { success: true,
    data: { total: 0, activated: 0, unactivated: 0, lost: 0, disabled: 0, pinsIssued: 0 } } }));
  await page.route('**/api/admin/wallets?limit=5', (route) => route.fulfill({ json: { success: true,
    data: { wallets: [], nextCursor: null } } }));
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
  for (const collection of ['users', 'wallets', 'walletGenerations', 'activationSecrets', 'admins', 'rateLimits', '_saviFeasibility', 'orders', 'orderTotals', 'orderReleases']) {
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

const phase4Env = { PUBLIC_CARD_LIMIT: { limit: async () => ({ success: true }) }, FIREBASE_PROJECT_ID: 'demo-savi', ACTIVATION_PIN_SECRET: '11'.repeat(32) };
const emulatorDb = (beforeRequest?: (url: URL, options?: RequestInit) => Promise<void> | void) => createFirestore('demo-savi', async () => 'owner', async (input, options) => {
  const remote = new URL(String(input));
  await beforeRequest?.(remote, options);
  return fetch(`${firestore}${remote.pathname}${remote.search}`, options);
});

async function emulatorAdmin(uid: string) {
  const response = await fetch(`${firestore}/v1/projects/demo-savi/databases/(default)/documents/admins/${uid}`, {
    method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { uid: { stringValue: uid } } }),
  });
  expect(response.status).toBe(200);
}

const activationFixturePin = '00000007';
const wrongActivationPin = '00000008';

async function activationWallet(db: ReturnType<typeof emulatorDb>, issue = true, pin = activationFixturePin) {
  const id = generateWalletId();
  const writes: Write[] = [{
    kind: 'create', collection: 'wallets', id,
    data: { publicId: id, ownerUid: null, lifecycleStatus: 'unactivated', isEnabled: true, mode: 'personal',
      batchId: null, batchLabel: 'Phase 5 emulator fixture', activatedAt: null, pinStatus: issue ? 'issued' : 'notIssued', pinVersion: issue ? 1 : 0 },
    serverTimes: ['createdAt', 'updatedAt'],
  }];
  if (issue) {
    const signing = await createPinSecurity(phase4Env.ACTIVATION_PIN_SECRET);
    writes.push({
      kind: 'create', collection: 'activationSecrets', id,
      data: { pinVerifier: await signing.verifier(id, pin), consumed: false, consumedAt: null,
        failedAttempts: 0, lockedUntil: null },
      serverTimes: ['generatedAt'],
    });
  }
  await db.commit(writes);
  return id;
}

function activationApi(db: ReturnType<typeof emulatorDb>) {
  const api = createApi(async (token) => {
    const uid = /^fixture\.([A-Za-z0-9_-]+)\.token$/.exec(token)?.[1];
    if (!uid) throw new Error('invalid_emulator_fixture');
    return { uid, emailVerified: uid !== 'unverified', email: 'fixture@example.test', displayName: null };
  }, () => db);
  const call = (path: string, uid: string | null, method = 'GET', body?: object) =>
    api(new Request('http://localhost' + path, {
      method,
      headers: { ...(uid && { Authorization: `Bearer fixture.${uid}.token` }), ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    }), phase4Env);
  return {
    call,
    submit: (id: string, uid: string | null, pin = activationFixturePin) =>
      call(`/api/cards/${id}/activate`, uid, 'POST', { pin }),
    status: (id: string, uid: string | null) => call(`/api/wallets/${id}/activation`, uid),
  };
}

async function overlapFirestoreRead(
  pendingRequest: (db: ReturnType<typeof emulatorDb>) => Promise<Response>,
  competingRequest: () => Promise<Response>,
  competingStatus = 200,
) {
  let reached!: () => void;
  let release!: () => void;
  const beforeRead = new Promise<void>((resolve) => { reached = resolve; });
  const canRead = new Promise<void>((resolve) => { release = resolve; });
  let pausedOnce = false;
  const paused = emulatorDb(async (url) => {
    if (pausedOnce || !url.pathname.endsWith(':batchGet')) return;
    pausedOnce = true;
    reached();
    await canRead;
  });
  const pending = pendingRequest(paused);
  try {
    await Promise.race([beforeRead, pending.then(() => { throw new Error('Expected a transaction read'); })]);
    expect((await competingRequest()).status).toBe(competingStatus);
  } finally {
    release();
  }
  return pending;
}

test('Phase 5 activates only for verified users, consumes the PIN atomically and restricts the receipt to its owner', async () => {
  const calls: string[] = [];
  const db = emulatorDb((url) => { calls.push(url.pathname.slice(url.pathname.lastIndexOf('documents') + 'documents'.length)); });
  const id = await activationWallet(db);
  const pending = await activationWallet(db, false);
  const differentPin = await activationWallet(db, true, wrongActivationPin);
  const missing = generateWalletId();
  const owner = generateWalletId();
  const other = generateWalletId();
  const { call, submit, status } = activationApi(db);
  calls.length = 0;
  for (const [uid, denied] of [[null, 401], ['unverified', 403]] as const) {
    expect((await submit(id, uid)).status).toBe(denied);
    expect((await status(id, uid)).status).toBe(denied);
    expect((await call('/api/me/wallets', uid)).status).toBe(denied);
    expect((await call(`/api/me/wallets/${id}`, uid)).status).toBe(denied);
  }
  expect((await call(`/api/cards/${id}/activate`, owner)).headers.get('Allow')).toBe('POST');
  expect((await call(`/api/wallets/${id}/activation`, owner, 'POST', {})).headers.get('Allow')).toBe('GET');
  expect((await call(`/api/cards/${id}/activate`, owner, 'POST', { pin: 7 })).status).toBe(400);
  expect((await submit(id, owner, activationFixturePin.slice(1))).status).toBe(400);
  expect((await call(`/api/cards/${id}/activate`, owner, 'POST', { pin: activationFixturePin, ownerUid: other })).status).toBe(400);
  expect((await call(`/api/cards/${id}/activate?ownerUid=${other}`, owner, 'POST', { pin: activationFixturePin })).status).toBe(400);
  expect((await submit('invalid', owner)).status).toBe(400);
  expect(calls).toEqual([]);
  expect(await (await status(pending, owner)).json()).toEqual({ success: true, data: { state: 'pendingPin' } });
  expect(await (await status(missing, owner)).json()).toEqual({ success: true, data: { state: 'missing' } });
  expect(await (await status(id, owner)).json()).toEqual({ success: true, data: { state: 'ready' } });
  expect((await submit(pending, owner)).status).toBe(409);
  expect((await submit(missing, owner)).status).toBe(409);
  expect((await submit(differentPin, owner)).status).toBe(422);

  const failed = await submit(id, owner, wrongActivationPin);
  expect(failed.status).toBe(422);
  expect((await failed.json()).error.code).toBe('INVALID_PIN');
  expect(await db.read('wallets', id)).toMatchObject({ ownerUid: null, lifecycleStatus: 'unactivated', activatedAt: null });
  expect((await db.read('activationSecrets', id))?.failedAttempts).toBe(1);

  calls.length = 0;
  const activated = await submit(id, owner);
  expect(activated.status).toBe(200);
  expect(activated.headers.get('Cache-Control')).toBe('no-store');
  expect(await activated.json()).toEqual({ success: true, data: { state: 'activated' } });
  expect(calls).toEqual([':beginTransaction', ':batchGet', ':commit']);
  const wallet = await db.read('wallets', id);
  expect(wallet).toMatchObject({ ownerUid: owner, lifecycleStatus: 'activated', mode: 'personal', pinStatus: 'consumed', activatedAt: expect.any(String) });
  const consumed = await db.read('activationSecrets', id);
  expect(consumed?.consumed).toBe(true);
  expect(consumed?.pinVerifier === '').toBe(true);
  expect(consumed?.consumedAt).toBe(wallet?.activatedAt);

  expect((await submit(id, owner)).status).toBe(200);
  expect((await db.read('wallets', id))?.activatedAt).toBe(wallet?.activatedAt);
  expect((await db.read('wallets', id))?.updatedAt).toBe(wallet?.updatedAt);
  expect((await db.read('activationSecrets', id))?.consumedAt).toBe(consumed?.consumedAt);
  expect((await submit(id, other)).status).toBe(409);
  expect(await (await status(id, owner)).json()).toEqual({ success: true, data: { state: 'activated' } });
  expect(await (await status(id, other)).json()).toEqual({ success: true, data: { state: 'claimed' } });
  expect(await (await call(`/api/cards/${id}`, null)).json()).toEqual({ success: true, data: { state: 'activated' } });

  const next = await activationWallet(db);
  expect((await submit(next, owner)).status).toBe(200);
  const owned = await db.query('wallets', { field: 'ownerUid', value: owner }, 10);
  expect(new Set(owned.map((item) => item.publicId))).toEqual(new Set([id, next]));
  const ownSummary = { publicId: id, activatedAt: wallet?.activatedAt, isEnabled: true, mode: 'personal', modeVersion: 0, profilePublished: false };
  expect(await (await call(`/api/me/wallets/${id}`, owner)).json()).toEqual({ success: true, data: ownSummary });
  expect((await call(`/api/me/wallets/${id}`, other)).status).toBe(403);
  expect(await (await call('/api/me/wallets', other)).json()).toEqual({
    success: true, data: { wallets: [], nextCursor: null, total: 0 },
  });
});

test('Phase 5 persists independent wallet and account locks through regeneration and client changes', async () => {
  test.setTimeout(45_000);
  const db = emulatorDb();
  const administrator = generateWalletId();
  const first = generateWalletId();
  const second = generateWalletId();
  const id = await activationWallet(db);
  await emulatorAdmin(administrator);
  const api = activationApi(db);
  for (const uid of [first, first, second]) expect((await api.submit(id, uid, wrongActivationPin)).status).toBe(422);
  const locked = await overlapFirestoreRead(
    (client) => activationApi(client).submit(id, second, wrongActivationPin),
    () => api.submit(id, second, wrongActivationPin),
    422,
  );
  expect(locked.status).toBe(429);
  expect(Number(locked.headers.get('Retry-After'))).toBeGreaterThan(0);
  const [walletKey, accountKey] = await pinLimitKeys(id, first);
  expect(await db.read('rateLimits', walletKey)).toMatchObject({ count: 5, lockedUntil: expect.any(String) });
  expect(await db.read('rateLimits', accountKey)).toMatchObject({ count: 2, lockedUntil: null });
  const regenerated = await api.call(`/api/admin/wallets/${id}/regenerate-pin`, administrator, 'POST', { confirm: true, pinVersion: 1 });
  expect(regenerated.status).toBe(200);
  const pin = (await regenerated.json() as { data: { pin: string } }).data.pin;
  const fresh = activationApi(emulatorDb());
  expect((await fresh.submit(id, generateWalletId(), pin)).status).toBe(429);
  expect((await db.read('activationSecrets', id))?.failedAttempts).toBe(5);
  expect((await db.read('wallets', id))?.ownerUid).toBeNull();

  const tiles = await Promise.all(Array.from({ length: 5 }, () => activationWallet(db)));
  const newActor = generateWalletId();
  for (const [index, tile] of tiles.entries()) {
    expect((await fresh.submit(tile, newActor, wrongActivationPin)).status).toBe(422);
    expect((await fresh.submit(tile, newActor, wrongActivationPin)).status).toBe(index === 4 ? 429 : 422);
  }
  const unused = await activationWallet(db);
  const [, globalKey] = await pinLimitKeys(unused, newActor);
  expect(await db.read('rateLimits', globalKey)).toMatchObject({ count: 10, lockedUntil: expect.any(String) });
  expect((await api.submit(unused, newActor)).status).toBe(429);
  expect((await db.read('activationSecrets', unused))?.failedAttempts).toBe(0);
  expect((await api.submit(unused, first)).status).toBe(200);

  const expired = '2000-01-01T00:00:00Z';
  await db.update({ collection: 'rateLimits', id: globalKey, data: { lockedUntil: expired } });
  await db.update({ collection: 'rateLimits', id: walletKey, data: { lockedUntil: expired } });
  await db.update({ collection: 'activationSecrets', id, data: { lockedUntil: expired } });
  expect((await fresh.submit(id, newActor, activationFixturePin)).status).toBe(422);
  expect(await db.read('rateLimits', walletKey)).toMatchObject({ count: 1, lockedUntil: null });
  expect(await db.read('rateLimits', globalKey)).toMatchObject({ count: 1, lockedUntil: null });
  expect((await fresh.submit(id, newActor, pin)).status).toBe(200);
});

test('Phase 5 competing claims and administrator actions preserve one owner and one consumption', async () => {
  test.setTimeout(45_000);
  const db = emulatorDb();
  const api = activationApi(db);
  const first = generateWalletId();
  const second = generateWalletId();
  const administrator = generateWalletId();
  await emulatorAdmin(administrator);
  const regenerate = (id: string) => api.call(`/api/admin/wallets/${id}/regenerate-pin`, administrator, 'POST', { confirm: true, pinVersion: 1 });
  const disable = (id: string) => api.call(`/api/admin/wallets/${id}/availability`, administrator, 'PATCH', { isEnabled: false, confirm: true });
  const whileWaitingOnRead = (run: (paused: ReturnType<typeof activationApi>) => Promise<Response>, competing: () => Promise<Response>) =>
    overlapFirestoreRead((client) => run(activationApi(client)), competing);
  const contested = await activationWallet(db);
  const conflictingClaim = await whileWaitingOnRead((paused) => paused.submit(contested, first), () => api.submit(contested, second));
  expect(conflictingClaim.status).toBe(409);
  expect((await db.read('wallets', contested))?.ownerUid).toBe(second);
  expect((await db.read('activationSecrets', contested))?.consumed).toBe(true);

  const repeated = await activationWallet(db);
  const sameAccount = await whileWaitingOnRead((paused) => paused.submit(repeated, first), () => api.submit(repeated, first));
  expect(sameAccount.status).toBe(200);
  const singleWallet = await db.read('wallets', repeated);
  expect(singleWallet?.ownerUid).toBe(first);
  expect((await db.read('activationSecrets', repeated))?.consumedAt).toBe(singleWallet?.activatedAt);

  const regeneratedFirst = await activationWallet(db);
  expect((await whileWaitingOnRead((paused) => paused.submit(regeneratedFirst, first), () => regenerate(regeneratedFirst))).status).toBe(422);
  expect(await db.read('wallets', regeneratedFirst)).toMatchObject({ ownerUid: null, pinVersion: 2, pinStatus: 'issued' });
  expect((await db.read('activationSecrets', regeneratedFirst))?.consumed).toBe(false);

  const activatedFirst = await activationWallet(db);
  const adminPath = `/api/admin/wallets/${activatedFirst}`;
  expect((await whileWaitingOnRead(
    (paused) => paused.call(adminPath + '/regenerate-pin', administrator, 'POST', { confirm: true, pinVersion: 1 }),
    () => api.submit(activatedFirst, first),
  )).status).toBe(409);
  expect(await db.read('wallets', activatedFirst)).toMatchObject({ ownerUid: first, pinVersion: 1, pinStatus: 'consumed' });

  const disabledFirst = await activationWallet(db);
  expect((await whileWaitingOnRead((paused) => paused.submit(disabledFirst, first), () => disable(disabledFirst))).status).toBe(409);
  expect(await db.read('wallets', disabledFirst)).toMatchObject({ ownerUid: null, isEnabled: false, pinStatus: 'issued' });
  expect((await db.read('activationSecrets', disabledFirst))?.consumed).toBe(false);
  expect(await (await api.status(disabledFirst, first)).json()).toMatchObject({ data: { state: 'disabled' } });

  const disabledAfterClaim = await activationWallet(db);
  expect((await whileWaitingOnRead(
    (paused) => paused.call(`/api/admin/wallets/${disabledAfterClaim}/availability`, administrator, 'PATCH', { isEnabled: false, confirm: true }),
    () => api.submit(disabledAfterClaim, first),
  )).status).toBe(200);
  expect(await db.read('wallets', disabledAfterClaim)).toMatchObject({ ownerUid: first, isEnabled: false, pinStatus: 'consumed' });
  expect(await (await api.status(disabledAfterClaim, first)).json()).toEqual({ success: true, data: { state: 'activated' } });
  expect(await (await api.call(`/api/cards/${disabledAfterClaim}`, null)).json()).toEqual({ success: true, data: { state: 'disabled' } });
  expect((await db.read('activationSecrets', disabledAfterClaim))?.consumed).toBe(true);
});

test('Phase 5 a rejected Firestore commit leaves ownership and the PIN unchanged', async () => {
  const db = emulatorDb();
  const first = generateWalletId();
  const id = await activationWallet(db);
  const unknownRateLimit = generateWalletId();
  const broken = activationApi(emulatorDb((url, options) => {
    if (url.pathname.endsWith(':commit') && options && typeof options.body === 'string') {
      const body = JSON.parse(options.body) as { writes: unknown[] };
      body.writes.push({
        update: { name: `projects/demo-savi/databases/(default)/documents/rateLimits/${unknownRateLimit}`,
          fields: { count: { integerValue: '1' } } },
        updateMask: { fieldPaths: ['count'] },
        currentDocument: { exists: true },
      });
      options.body = JSON.stringify(body);
    }
  }));
  expect((await broken.submit(id, first)).status).toBe(503);
  expect(await db.read('wallets', id)).toMatchObject({ ownerUid: null, lifecycleStatus: 'unactivated', pinStatus: 'issued', activatedAt: null });
  const secret = await db.read('activationSecrets', id);
  expect(secret?.consumed).toBe(false);
  expect(secret?.consumedAt).toBeNull();
  expect(await db.read('rateLimits', unknownRateLimit)).toBeNull();
  expect((await activationApi(db).submit(id, first)).status).toBe(200);
});

test('Phase 5 activation stops after three conflicts without committing a failed attempt', async () => {
  const db = emulatorDb();
  const id = await activationWallet(db);
  const owner = generateWalletId();
  let attempts = 0;
  const contested = createFirestore('demo-savi', async () => 'owner', async (input, options) => {
    const remote = new URL(String(input));
    const local = `${firestore}${remote.pathname}${remote.search}`;
    if (!local.endsWith(':commit')) return fetch(local, options);
    const { transaction } = JSON.parse(String(options?.body)) as { transaction: string };
    const rolledBack = await fetch(local.replace(/:commit$/, ':rollback'), { ...options, body: JSON.stringify({ transaction }) });
    if (!rolledBack.ok) throw new Error('fixture_rollback_failed');
    await rolledBack.body?.cancel();
    attempts++;
    return Response.json({ error: { status: 'ABORTED' } }, { status: 409 });
  });
  expect((await activationApi(contested).submit(id, owner, wrongActivationPin)).status).toBe(409);
  expect(attempts).toBe(3);
  expect((await db.read('activationSecrets', id))?.failedAttempts).toBe(0);
  expect((await db.read('wallets', id))?.ownerUid).toBeNull();
  for (const key of await pinLimitKeys(id, owner)) expect(await db.read('rateLimits', key)).toBeNull();
});

test('Phase 5 accepts a verified Google emulator account and paginates only its wallets', async ({ request }) => {
  const email = `${randomUUID()}@example.test`;
  const google = await request.post(`${identity}/accounts:signInWithIdp?key=demo-api-key`, { data: {
    requestUri: 'http://127.0.0.1:5174',
    postBody: new URLSearchParams({
      providerId: 'google.com',
      id_token: JSON.stringify({ sub: randomUUID(), email, email_verified: true }),
    }).toString(),
    returnSecureToken: true,
  } });
  expect(google.status()).toBe(200);
  const { idToken, localId } = await google.json() as { idToken: string; localId: string };
  const claims = decodeJwt(idToken);
  expect(claims.email_verified).toBe(true);
  expect(claims.sub).toBe(localId);
  expect(claims.firebase).toMatchObject({ sign_in_provider: 'google.com' });
  const db = emulatorDb();
  const uid = claims.sub!;
  const foreign = generateWalletId();
  const admin = generateWalletId();
  await emulatorAdmin(admin);
  const api = activationApi(db);
  const ownedIds = Array.from({ length: 12 }, generateWalletId);
  const known = await activationWallet(db);
  const hidden = await activationWallet(db);
  expect((await api.submit(hidden, foreign)).status).toBe(200);
  await db.commit(ownedIds.map((id, index): Write => ({
    kind: 'create', collection: 'wallets', id,
    data: { publicId: id, ownerUid: uid, lifecycleStatus: 'activated', isEnabled: index !== 0,
      mode: index === 0 ? 'lost' : 'personal', batchId: null, pinStatus: 'consumed' },
    serverTimes: ['createdAt', 'updatedAt', 'activatedAt'],
  })));
  const before = (await (await api.call('/api/admin/stats', admin)).json()).data as WalletStats;
  expect((await api.submit(known, uid)).status).toBe(200);
  const detail = (await (await api.call(`/api/admin/wallets/${known}`, admin)).json()).data as AdminWallet;
  expect(detail).toMatchObject({ lifecycleStatus: 'activated', pinStatus: 'consumed', activatedAt: expect.any(String) });
  const after = (await (await api.call('/api/admin/stats', admin)).json()).data as WalletStats;
  expect(after).toMatchObject({ activated: before.activated + 1, unactivated: before.unactivated - 1, pinsIssued: before.pinsIssued - 1 });
  expect((await api.call(`/api/admin/wallets/${known}/generate-pin`, admin, 'POST', {})).status).toBe(409);

  const route = '/api/me/wallets';
  const response = await api.call(route, uid);
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  const { data: first } = await response.json() as { data: OwnedWalletPage };
  expect(first.wallets).toHaveLength(12);
  expect(first.total).toBe(13);
  expect(first.nextCursor).toBe(first.wallets.at(-1)?.publicId);
  const { data: last } = await (await api.call(`${route}?cursor=${first.nextCursor}`, uid)).json() as { data: OwnedWalletPage };
  expect(last.wallets).toHaveLength(1);
  expect(last.nextCursor).toBeNull();
  const wallets = [...first.wallets, ...last.wallets];
  expect(new Set(wallets.map((wallet) => wallet.publicId))).toEqual(new Set([...ownedIds, known]));
  expect(wallets.every((wallet) => Object.keys(wallet).sort().join() === 'activatedAt,isEnabled,mode,modeVersion,profilePublished,publicId')).toBe(true);
  expect(wallets.find((wallet) => wallet.publicId === ownedIds[0])).toMatchObject({ isEnabled: false, mode: 'lost' });
  expect((await api.call(`${route}?cursor=${hidden}`, uid)).status).toBe(200);
  expect((await api.call(`${route}?uid=${foreign}`, uid)).status).toBe(400);
  expect((await api.call(`${route}/${hidden}`, uid)).status).toBe(403);
});

test('Phase 5 activation preserves the QR destination through registration and recovers a lost response in Arabic', async ({ page, request }) => {
  test.setTimeout(60_000);
  const db = emulatorDb();
  const id = await activationWallet(db);
  const email = `${randomUUID()}@example.test`;
  const api = activationApi(db);
  let posts = 0;
  let recoveryReads = 0;
  let lostResponse = false;
  let rejectFirstDashboard = true;
  await page.setViewportSize({ width: 320, height: 720 });
  await page.route('**/api/**', async (intercept) => {
    const incoming = intercept.request();
    const { pathname: path, search } = new URL(incoming.url());
    const emulatorToken = (await incoming.allHeaders()).authorization?.replace(/^Bearer /, '');
    const claims = emulatorToken ? decodeJwt(emulatorToken) : null;
    // The Auth emulator issues unsigned tokens. The Worker suite separately checks signed tokens.
    const uid = claims?.aud === 'demo-savi' && claims.email === email && claims.email_verified === true
      ? claims.sub ?? null : null;
    if (path === '/api/me/wallets' && rejectFirstDashboard) {
      rejectFirstDashboard = false;
      await intercept.fulfill({ status: 503, json: { success: false, error: { code: 'UNAVAILABLE' } } });
      return;
    }
    const response = await api.call(path + search, uid, incoming.method(), incoming.postDataJSON() ?? undefined);
    if (path.endsWith('/activate')) {
      posts++;
      if (response.ok) {
        lostResponse = true;
        await intercept.abort('failed');
        return;
      }
    }
    if (lostResponse && path.endsWith('/activation')) recoveryReads++;
    await intercept.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  });

  await page.goto(`/c/${id}`);
  await page.getByRole('link', { name: en.activation.continue }).click();
  await expect(page.getByLabel(en.card.pinLabel)).toHaveCount(0);
  await page.getByRole('link', { name: en.auth.register }).click();
  expect(new URL(page.url()).searchParams.get('next')).toBe(`/activate/${id}`);
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password).fill(password);
  await page.getByRole('button', { name: en.auth.register }).click();
  await expect(page).toHaveURL(/verify-email\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toBe(`/activate/${id}`);
  await expect(page.getByText(en.auth.verificationEmulated)).toBeVisible();
  await expect(page.getByLabel(en.card.pinLabel)).toHaveCount(0);
  const code = await actionCode(request, email, 'VERIFY_EMAIL');
  expect((await request.post(`${identity}/accounts:update?key=demo-api-key`, { data: { oobCode: code } })).status()).toBe(200);
  await page.getByRole('button', { name: en.auth.checkVerification }).click();
  await expect(page).toHaveURL(new RegExp(`/activate/${id}$`));
  await expect(page.getByRole('main').getByLabel(en.card.pinLabel)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('link', { name: en.auth.accountLink }).click();
  await expect(page.getByRole('alert')).toHaveText(en.wallets.failed);
  await page.getByRole('button', { name: en.wallets.retry }).click();
  await expect(page.getByText(en.wallets.empty)).toBeVisible();
  await page.goBack();

  await page.getByLabel(en.card.pinLabel).fill(wrongActivationPin);
  await page.getByRole('button', { name: en.activation.submit }).click();
  await expect(page.getByRole('alert')).toHaveText(en.activation.invalidPin);
  await expect(page.getByLabel(en.card.pinLabel)).toBeEmpty();
  await page.getByRole('combobox', { name: en.common.language }).selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('٠٠٠٠٠٠٠٧'));
  await page.getByLabel(ar.card.pinLabel).press('Control+v');
  await page.getByLabel(ar.card.pinLabel).press('Enter');
  await expect(page.getByRole('heading', { name: ar.activation.successTitle })).toBeVisible();
  expect(lostResponse).toBe(true);
  expect(posts).toBe(2);
  expect(recoveryReads).toBe(1);
  await page.reload();
  await expect(page.getByRole('heading', { name: ar.activation.successTitle })).toBeVisible();
  expect(posts).toBe(2);
  await expect(page.getByText(id, { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: ar.activation.myWallets }).click();
  await expect(page).toHaveURL(/dashboard$/);
  await expect(page.getByRole('heading', { name: ar.dashboard.personal })).toBeVisible();
  const main = page.getByRole('main');
  await expect(page.locator('.customer-nav a')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: 'test-results/ux/approved-profile-ar.png' });
  await main.getByRole('link', { name: ar.approved.identity }).click();
  await main.getByLabel(ar.dashboard.fields.fullName).fill('ملف تجريبي');
  await main.getByRole('button', { name: ar.ux.publish }).click();
  await expect(main.getByRole('status')).toHaveText(ar.ux.published);
  await main.getByRole('link', { name: ar.dashboard.personal }).click();
  await main.getByRole('link', { name: ar.ux.contacts }).click();
  const phone = main.getByLabel(ar.dashboard.fields.phone, { exact: true });
  const country = main.getByRole('combobox', { name: ar.ux.country.replace('{{field}}', ar.dashboard.fields.phone) });
  await expect(country).toHaveValue('EG');
  await expect(main.locator('.calling-code img').first()).toBeVisible();
  await phone.fill('٠١٠ ١٢٣٤ ٥٦٧٨');
  await main.getByRole('button', { name: ar.ux.samePhone }).click();
  await expect(main.getByLabel(ar.dashboard.fields.whatsapp, { exact: true })).toHaveValue('٠١٠ ١٢٣٤ ٥٦٧٨');
  await main.getByRole('button', { name: ar.dashboard.save }).click();
  await expect(main.getByRole('status')).toHaveText(ar.ux.published);
  await main.getByRole('link', { name: ar.dashboard.personal }).click();
  await main.getByRole('link', { name: ar.approved.social }).click();
  await main.getByRole('combobox', { name: ar.approved.platform, exact: true }).selectOption('instagram');
  const add = main.getByRole('button', { name: ar.approved.addSocial });
  await expect(add.locator('.brand-instagram')).toBeVisible();
  await add.click();
  await expect(main.getByLabel(ar.dashboard.linkUrl)).toBeFocused();
  await main.getByLabel(ar.dashboard.linkUrl).fill('@fixture');
  await expect(main.getByText(ar.approved.disclosure)).toBeVisible();
  await main.getByRole('button', { name: ar.dashboard.save }).click();
  await expect(main.getByRole('status')).toHaveText(ar.ux.published);
  await main.getByRole('link', { name: ar.activation.viewCard }).click();
  await expect(main.getByRole('heading', { name: 'ملف تجريبي' })).toBeVisible();
  await expect(main.getByRole('link', { name: ar.dashboard.platforms.instagram })).toHaveAttribute('href', 'https://instagram.com/fixture/');
  await page.goto('/dashboard/profile/social');
  await main.getByRole('button', { name: ar.dashboard.removeLink }).click();
  await main.getByRole('button', { name: ar.dashboard.save }).click();
  await expect(main.getByRole('status')).toHaveText(ar.ux.published);
  await main.getByRole('link', { name: ar.activation.viewCard }).click();
  await expect(main.getByRole('link', { name: ar.dashboard.call })).toHaveAttribute('href', 'tel:+201012345678');
  await expect(main.getByRole('link', { name: ar.dashboard.platforms.instagram })).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
});

async function ownedProfileFixture(db: ReturnType<typeof emulatorDb>, uid: string, isEnabled: boolean) {
  const id = generateWalletId();
  await db.commit([{
    kind: 'create', collection: 'wallets', id,
    data: { publicId: id, ownerUid: uid, lifecycleStatus: 'activated', mode: 'personal', isEnabled,
      batchId: null, batchLabel: 'Phase 6 emulator fixture', pinStatus: 'consumed', pinVersion: 1 },
    serverTimes: ['createdAt', 'activatedAt', 'updatedAt'],
  }]);
  return id;
}

test('Phase 6 profile persistence is owner-only, separates sections, and keeps profiles off public cards', async () => {
  const db = emulatorDb();
  const { call } = activationApi(db);
  const uid: string = randomUUID();
  const outsider = randomUUID();
  const root = '/api/me/profile';
  const profile = async (path = root, account = uid) => (await (await call(path, account)).json()).data as ProfileView;
  const patch = (section: string, data: object, account = uid) => call(`${root}/${section}`, account, 'PATCH', data);
  expect((await call(root, null)).status).toBe(401);
  expect((await call(root, 'unverified')).status).toBe(403);
  expect((await patch('personal', { fullName: 'Local fixture', version: 0 }, 'unverified')).status).toBe(403);
  expect((await patch('recovery', { rewardMessage: '', version: 0 }, outsider)).status).toBe(403);
  expect(await profile()).toMatchObject({
    eligible: false, personal: { fullName: '', publicEmail: '', socialLinks: [] },
    recovery: { recoveryPhone: '', rewardMessage: '' }, versions: { personal: 0, recovery: 0 },
  });
  expect(await db.read('users', uid)).toBeNull();
  expect(await db.read('users', outsider)).toBeNull();
  expect((await call(root + '?uid=' + uid, outsider)).status).toBe(400);
  expect((await call(root + '?overview=1&overview=1', uid)).status).toBe(400);

  // A disabled wallet is sufficient for eligibility and remains unchanged after profile saves.
  const disabled = await ownedProfileFixture(db, uid, false);
  const walletBefore = await db.read('wallets', disabled);
  const initial = await call(root + '?overview=1', uid);
  expect(initial.status).toBe(200);
  expect(initial.headers.get('Cache-Control')).toBe('no-store');
  expect((await initial.json()).data).toMatchObject({
    eligible: true, counts: { total: 1, enabled: 0, disabled: 1 },
    wallets: [expect.objectContaining({ publicId: disabled })],
  });
  for (const data of [
    { uid }, { isAdmin: true }, { version: '0' }, { fullName: '' }, { bio: 'a'.repeat(321) },
    { website: 'javascript:alert(1)' }, { website: 'https://example.test@another.test/' },
    { website: 'data:text/html,test' }, { website: 'file:///tmp/test' },
    { phone: '01300000000' }, { publicEmail: 'invalid@example' },
    { socialLinks: [{ platform: 'instagram', label: 'Fixture', url: 'https://instagram.com.example.test/profile' }] },
    { socialLinks: [{ platform: 'instagram', label: 'Fixture', url: 'https://instagram.com/profile', hidden: true }] },
  ]) {
    expect((await patch('personal', { version: 0, fullName: 'Local fixture', ...data })).status).toBe(400);
  }
  expect((await patch('personal', { version: 0, fullName: 'Local fixture', bio: 'a'.repeat(17000) })).status).toBe(413);
  expect(await db.read('users', uid)).toBeNull();
  const response = await patch('personal', { version: 0, fullName: '  اسم تجريبي  ', phone: '+١ (٢٠٢) ٥٥٥-٠١٠٠',
    bio: '<img src=x onerror=alert(1)>', website: 'https://EXAMPLE.TEST', publicEmail: 'contact@example.test',
    socialLinks: [{ platform: 'instagram', label: 'Fixture', url: 'https://www.instagram.com/fixture' }] });
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect((await response.json()).data).toMatchObject({
    personal: { fullName: 'اسم تجريبي', phone: '+12025550100', website: 'https://example.test/', bio: '<img src=x onerror=alert(1)>' },
    readiness: { personal: true, recovery: false }, versions: { personal: 1, recovery: 0 },
  });
  const created = await db.read('users', uid);
  expect(Number.isFinite(Date.parse(created?.createdAt ?? ''))).toBe(true);
  expect(created?.updatedAt).toBe(created?.createdAt);
  expect((await patch('recovery', { version: 0, recoveryPhone: '+12025550101', rewardMessage: 'Local fixture reward' })).status).toBe(200);
  const enabled = await ownedProfileFixture(db, uid, true);
  const overview = (await (await call(root + '?overview=1', uid)).json()).data as DashboardView;
  expect(overview.counts).toEqual({ total: 2, enabled: 1, disabled: 1 });
  expect(overview.wallets.map(({ publicId }) => publicId).sort()).toEqual([enabled, disabled].sort());
  expect(overview.readiness).toEqual({ personal: true, recovery: true });
  expect((await patch('personal', { version: 1, website: '', publicEmail: '', socialLinks: [] })).status).toBe(200);
  expect((await patch('personal', { version: 1, fullName: 'Stale fixture' })).status).toBe(409);
  expect((await patch('recovery', { version: 1, rewardMessage: '' })).status).toBe(200);
  const saved = await profile();
  expect(saved).toMatchObject({ personal: { fullName: 'اسم تجريبي', website: '', publicEmail: '', socialLinks: [] },
    recovery: { recoveryPhone: '+12025550101', rewardMessage: '' }, versions: { personal: 2, recovery: 2 } });
  const updated = await db.read('users', uid);
  expect(updated?.createdAt).toBe(created?.createdAt);
  expect(updated?.updatedAt).not.toBe(created?.updatedAt);
  expect(updated?.rewardEnabled).toBe(false);
  expect(await db.read('wallets', disabled)).toEqual(walletBefore);
  expect(await db.read('wallets', enabled)).toMatchObject({ ownerUid: uid, lifecycleStatus: 'activated', pinStatus: 'consumed' });
  const rows = await fetch(`${firestore}/v1/projects/demo-savi/databases/(default)/documents:runQuery`, {
    method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'users' }],
      where: { fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: { stringValue: uid } } } } }),
  });
  expect(rows.status).toBe(200);
  expect((await rows.json() as { document?: { name: string } }[]).flatMap(({ document }) => document ? [document.name] : []))
    .toEqual([`projects/demo-savi/databases/(default)/documents/users/${uid}`]);
  await emulatorAdmin(outsider);
  expect((await call('/api/admin/health', outsider)).status).toBe(200);
  expect((await patch('personal', { uid, version: 2, fullName: 'Not the owner' }, outsider)).status).toBe(400);
  expect(await profile(root, outsider)).toMatchObject({ eligible: false, personal: { fullName: '' } });
  expect((await call('/api/me/wallets/' + enabled, outsider)).status).toBe(403);
  const card = await call('/api/cards/' + enabled, null);
  expect(card.status).toBe(200);
  expect((await card.json()).data).toEqual({ state: 'activated' });
  expect(Object.keys(saved).sort()).toEqual(['eligible', 'personal', 'readiness', 'recovery', 'versions']);
  expect(JSON.stringify(saved)).not.toContain('fixture@example.test');
});

test('Phase 6 concurrent writes preserve both profile sections and enforce the durable account limit', async () => {
  const owner = randomUUID();
  const db = emulatorDb();
  await ownedProfileFixture(db, owner, true);
  const save = (section: string, version: number, data: object, client = emulatorDb()) =>
    activationApi(client).call(`/api/me/profile/${section}`, owner, 'PATCH', { version, ...data });
  const stale = await overlapFirestoreRead(
    (paused) => save('personal', 0, { fullName: 'First fixture' }, paused),
    () => save('personal', 0, { fullName: 'Second fixture' }),
  );
  expect(stale.status).toBe(409);
  expect(await db.read('users', owner)).toMatchObject({ personalVersion: 1, fullName: 'Second fixture' });
  const separate = await overlapFirestoreRead(
    (paused) => save('personal', 1, { professionalTitle: 'Fixture title' }, paused),
    () => save('recovery', 0, { recoveryWhatsapp: '+12025550102' }),
  );
  expect(separate.status).toBe(200);
  const record = await db.read('users', owner);
  expect(record).toMatchObject({ personalVersion: 2, recoveryVersion: 1,
    professionalTitle: 'Fixture title', recoveryWhatsapp: '+12025550102' });
  const key = await profileWriteKey(owner);
  expect((await db.read('rateLimits', key))?.count).toBe(3);
  await db.commit([{ kind: 'patch', collection: 'rateLimits', id: key, data: { count: 11 }, serverTimes: ['windowStartedAt'] }]);
  expect((await save('recovery', 1, { rewardMessage: 'Fixture reward' })).status).toBe(200);
  const limited = await save('recovery', 2, { rewardMessage: 'Unexpected save' });
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
  expect((await db.read('rateLimits', key))?.count).toBe(12);
  expect(await db.read('users', owner)).toMatchObject({ recoveryVersion: 2, rewardMessage: 'Fixture reward' });
});

test('Phase 6 adapts a legacy user record and preserves unrelated fields on a partial save', async () => {
  const uid = randomUUID();
  const db = emulatorDb();
  await ownedProfileFixture(db, uid, true);
  await db.create({ collection: 'users', id: uid, data: { uid, fullName: 'Legacy fixture',
    accountEmail: 'legacy-account@example.test', recoveryName: 'Legacy recovery fixture',
    preferredLanguage: 'ar', socialLinks: [{ label: 'Legacy link', url: 'https://example.test/page' }] },
    serverTimes: ['createdAt', 'updatedAt'] });
  const { call } = activationApi(db);
  const initial = await call('/api/me/profile', uid);
  expect(initial.status).toBe(200);
  const { data } = await initial.json() as { data: ProfileView };
  expect(data.versions).toEqual({ personal: 0, recovery: 0 });
  expect(data.personal.socialLinks).toEqual([{ platform: 'custom', label: 'Legacy link', url: 'https://example.test/page' }]);
  expect(JSON.stringify(data)).not.toContain('legacy-account@example.test');
  const result = await call('/api/me/profile/recovery', uid, 'PATCH', { version: 0, recoveryPhone: '+12025550101' });
  expect(result.status).toBe(200);
  expect(await db.read('users', uid)).toMatchObject({
    fullName: 'Legacy fixture', recoveryName: 'Legacy recovery fixture', accountEmail: 'legacy-account@example.test',
    preferredLanguage: 'ar', socialLinks: [{ label: 'Legacy link', url: 'https://example.test/page' }],
    recoveryPhone: '+12025550101', recoveryVersion: 1,
  });
});

test('Phase 6 verified owner edits private profiles and navigates paginated wallets on mobile', async ({ page, request }) => {
  test.setTimeout(90_000);
  const email = `${randomUUID()}@example.test`;
  const created = await request.post(`${identity}/accounts:signUp?key=demo-api-key`, {
    data: { email, password, returnSecureToken: true, displayName: 'Private Auth fixture' },
  });
  expect(created.status()).toBe(200);
  const { localId, idToken } = await created.json() as { localId: string; idToken: string };
  expect((await request.post(`${identity}/accounts:sendOobCode?key=demo-api-key`, {
    data: { requestType: 'VERIFY_EMAIL', idToken },
  })).status()).toBe(200);
  const code = await actionCode(request, email, 'VERIFY_EMAIL');
  expect((await request.post(`${identity}/accounts:update?key=demo-api-key`, { data: { oobCode: code } })).status()).toBe(200);

  const localDb = emulatorDb();
  const ids = await Promise.all(Array.from({ length: 13 }, (_, index) => ownedProfileFixture(localDb, localId, index !== 0)));
  const api = activationApi(localDb);
  let modeWrites = 0;
  let rejectNextMode = true;
  await page.route('**/api/**', async (intercept) => {
    const incoming = intercept.request();
    const { pathname, search } = new URL(incoming.url());
    if (pathname.endsWith('/mode') && incoming.method() === 'PATCH') {
      modeWrites++;
      if (rejectNextMode) {
        rejectNextMode = false;
        await intercept.fulfill({ status: 409, json: { success: false, error: { code: 'CONFLICT' } } });
        return;
      }
    }
    const token = (await incoming.allHeaders()).authorization?.replace(/^Bearer /, '');
    const claims = token ? decodeJwt(token) : null;
    // Signed Firebase tokens are checked in the Worker suite. These unsigned claims are Auth emulator fixtures only.
    const uid = claims?.aud === 'demo-savi' && claims.sub === localId && claims.email_verified === true ? localId : null;
    const response = await api.call(pathname + search, uid, incoming.method(), incoming.postDataJSON() ?? undefined);
    await intercept.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  const target = '?wallet=' + ids[0];
  await page.goto('/dashboard/profile/identity' + target);
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toBe('/dashboard/profile/identity' + target);
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password).fill(password);
  await page.getByRole('button', { name: en.common.signIn }).click();
  const main = page.getByRole('main');
  const nav = page.locator('.customer-nav');
  const htmlText = '<img src=x onerror=alert(1)>';
  const save = () => main.getByRole('button', { name: en.dashboard.save }).click();
  await expect(main.getByLabel(en.dashboard.fields.fullName)).toBeEmpty();
  await main.getByLabel(en.dashboard.fields.fullName).fill('اسم تجريبي');
  await main.getByLabel(en.dashboard.fields.bio).fill(htmlText);
  await save();
  await expect(main.getByRole('status')).toHaveText(en.dashboard.saved);
  await page.goto('/dashboard/profile/contact' + target);
  await expect(main.getByLabel(en.dashboard.fields.publicEmail)).toBeEmpty();
  await page.getByLabel(en.dashboard.fields.phone, { exact: true }).fill('123');
  await save();
  await expect(page.getByText(en.dashboard.validation.phone)).toBeVisible();
  await main.getByRole('combobox', { name: en.ux.country.replace('{{field}}', en.dashboard.fields.phone) }).selectOption('US');
  await page.getByLabel(en.dashboard.fields.phone, { exact: true }).fill('2025550100');
  await page.getByLabel(en.dashboard.fields.website).fill('https://example.test');
  await save();
  await expect(main.getByRole('status')).toHaveText(en.dashboard.saved);
  await page.goto('/dashboard/profile/social' + target);
  await main.getByRole('combobox', { name: en.approved.platform, exact: true }).selectOption('instagram');
  await main.getByRole('button', { name: en.approved.addSocial }).click();
  await page.getByLabel(en.dashboard.linkLabel).fill('Fixture link');
  await page.getByLabel(en.dashboard.linkUrl).fill(' @fixture ');
  await expect(main.getByRole('link', { name: en.dashboard.testLink })).toHaveAttribute('href', 'https://instagram.com/fixture/');
  await main.getByRole('combobox', { name: en.approved.platform, exact: true }).selectOption('whatsapp');
  await main.getByRole('button', { name: en.approved.addSocial }).click();
  await main.getByLabel(en.approved.whatsappDestination).fill('+12025550104');
  await expect(main.getByRole('link', { name: en.dashboard.testLink }).last()).toHaveAttribute('href', 'https://wa.me/12025550104');
  await main.getByRole('checkbox', { name: en.approved.showSocial.replace('{{platform}}', en.dashboard.platforms.whatsapp) }).uncheck();
  await save();
  await expect(main.getByRole('status')).toHaveText(en.dashboard.saved);
  await page.goto('/dashboard/profile/identity' + target);
  await page.getByLabel(en.dashboard.fields.bio).fill('Discard this fixture draft');
  await nav.getByRole('link', { name: en.dashboard.recovery }).click();
  await expect(page.getByRole('button', { name: en.dashboard.stay })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel(en.dashboard.fields.bio)).toHaveValue('Discard this fixture draft');
  await nav.getByRole('link', { name: en.dashboard.recovery }).click();
  await main.getByRole('button', { name: en.dashboard.leave }).click();
  await expect(main.getByRole('link', { name: en.approved.contactMethods })).toHaveCount(0);
  await page.goto('/dashboard/recovery/contact' + target);
  await expect(page).toHaveURL('/dashboard/profile/contact' + target);
  await expect(main.getByLabel(en.dashboard.fields.phone, { exact: true })).toHaveValue('(202) 555-0100');

  await page.goto('/dashboard/recovery/message' + target);
  await main.getByLabel(en.dashboard.fields.rewardMessage).fill('Local recovery fixture');
  await save();
  await expect(main.getByRole('status')).toHaveText(en.dashboard.saved);
  await nav.getByRole('link', { name: en.dashboard.preview }).click();
  await expect(main.getByText(en.approved.previewHelp)).toBeVisible();
  await expect(main.getByRole('heading', { name: en.card.disabledTitle })).toBeVisible();
  await expect(main.getByText(htmlText)).toHaveCount(0);
  await expect(main.getByText(email)).toHaveCount(0);

  await nav.getByRole('link', { name: en.ux.profile }).click();
  await expect(main.getByRole('combobox', { name: en.ux.wallet, exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: 'test-results/ux/approved-profile-en.png' });
  await page.getByRole('link', { name: en.ux.settings, exact: true }).click();
  await main.getByRole('link', { name: en.wallets.title, exact: true }).click();
  await expect(main.locator('.customer-wallet-list li')).toHaveCount(12);
  await expect(main.getByText(en.wallets.total.replace('{{total}}', '13'))).toBeVisible();
  await main.getByRole('button', { name: en.wallets.more }).click();
  await expect(main.locator('.customer-wallet-list li')).toHaveCount(13);
  const wallet = main.locator('.customer-wallet-list li').filter({ has: page.locator('a[href$="/' + ids[0] + '"]') });
  const expectedUrl = await wallet.getByRole('link', { name: en.activation.viewCard }).getAttribute('href');
  expect(expectedUrl).toMatch(new RegExp(`^http://127\\.0\\.0\\.1:[0-9]+/c/${ids[0]}$`));
  await wallet.getByRole('link', { name: en.dashboard.walletDetails }).click();
  await expect(main.getByRole('heading', { name: en.wallets.disabled, exact: true })).toBeVisible();
  const qr = main.getByRole('img', { name: en.dashboard.qrAlt });
  await expect(qr).toBeVisible();
  const bitmap = await qr.evaluate(async (element: HTMLImageElement) => {
    await element.decode();
    const canvas = document.createElement('canvas');
    canvas.width = element.naturalWidth;
    canvas.height = element.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(element, 0, 0);
    return { width: canvas.width, height: canvas.height, data: Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data) };
  });
  expect(jsQR(new Uint8ClampedArray(bitmap.data), bitmap.width, bitmap.height)?.data).toBe(expectedUrl);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await main.getByRole('button', { name: en.dashboard.copyQr }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expectedUrl);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await expect(main.getByRole('button', { name: en.publicModes.switchLost })).toHaveCount(0);
  await main.getByRole('link', { name: en.wallets.title }).click();
  const enabledEntry = main.locator('.customer-wallet-list li').filter({ has: page.getByText(en.wallets.enabled, { exact: true }) }).first();
  const entry = enabledEntry.getByRole('link', { name: en.dashboard.walletDetails });
  const modePath = await entry.getAttribute('href');
  const publicUrl = await enabledEntry.getByRole('link', { name: en.activation.viewCard }).getAttribute('href');
  expect(modePath).toBeTruthy();
  expect(publicUrl).toBeTruthy();
  await entry.click();
  const beforeChange = (await (await api.call('/api/me' + modePath!.replace('/dashboard', ''), localId)).json()).data;
  expect(beforeChange).toMatchObject({ mode: 'personal', profilePublished: false });
  const selectedId = new URL(publicUrl!).pathname.split('/').pop();
  const selectedQuery = '?wallet=' + selectedId;
  await page.goto('/dashboard/profile/visibility' + selectedQuery);
  await main.getByRole('button', { name: en.ux.publish }).click();
  await expect(main.getByRole('status')).toHaveText(en.ux.published);
  await page.getByRole('button', { name: en.theme.useLight }).click();
  await main.getByRole('link', { name: en.dashboard.personal }).click();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
  const switchLost = main.getByRole('button', { name: en.publicModes.switchLost });
  await switchLost.click();
  const confirmation = main.getByRole('dialog', { name: en.publicModes.confirmLost });
  await expect(confirmation.getByText(en.publicModes.switchDisclosure)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(switchLost).toBeFocused();
  expect(modeWrites).toBe(0);
  await switchLost.click();
  await confirmation.getByRole('button', { name: en.publicModes.confirmChange }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(main.getByRole('alert')).toHaveText(en.publicModes.modeConflict);
  expect(modeWrites).toBe(1);
  await switchLost.click();
  await confirmation.getByRole('button', { name: en.publicModes.confirmChange }).click();
  await expect(page).toHaveURL('/dashboard/profile' + selectedQuery);
  await expect(main.getByText(en.publicModes.saved, { exact: true })).toBeVisible();
  await expect(main.getByText(en.publicModes.lostActive, { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/ux/approved-recovery-en.png' });
  await nav.getByRole('link', { name: en.dashboard.preview }).click();
  await expect(main.getByRole('heading', { name: en.publicModes.foundHeading })).toBeVisible();
  await expect(main.getByText('Local recovery fixture')).toBeVisible();
  await expect(main.getByRole('link', { name: en.publicModes.callOwner })).toHaveAttribute('href', 'tel:+12025550100');
  await expect(main.getByText('اسم تجريبي', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/ux/approved-preview-en.png' });
  await main.getByRole('link', { name: en.activation.viewCard }).click();
  await expect(main.getByRole('heading', { name: en.publicModes.foundHeading })).toBeVisible();
  await page.screenshot({ path: 'test-results/ux/approved-lost-en.png' });
  await expect(main.getByText('اسم تجريبي', { exact: true })).toHaveCount(0);
  await page.goBack();
  await expect(nav.getByRole('link', { name: en.dashboard.preview })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: en.dashboard.recovery }).click();
  await main.getByRole('button', { name: en.publicModes.switchPersonal }).click();
  await expect(main.getByText(en.publicModes.switchDisclosure)).toBeVisible();
  await main.getByRole('dialog', { name: en.publicModes.confirmPersonal }).getByRole('button', { name: en.publicModes.confirmChange }).click();
  await expect(main.getByText(en.publicModes.saved, { exact: true })).toBeVisible();
  await page.goto(modePath!);
  await expect(main.getByRole('link', { name: en.activation.viewCard })).toHaveAttribute('href', publicUrl!);
  await page.goto(new URL(publicUrl!).pathname);
  await expect(main.getByRole('heading', { name: 'اسم تجريبي' })).toBeVisible();
  await expect(main.getByText('Local recovery fixture')).toHaveCount(0);
  await expect(main.getByRole('link', { name: 'Fixture link' })).toHaveAttribute('href', 'https://instagram.com/fixture/');
  await expect(main.getByRole('link', { name: en.dashboard.platforms.whatsapp })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/ux/approved-public-en.png' });
  await page.goto(modePath!);
  await page.getByRole('link', { name: en.ux.settings, exact: true }).click();
  await expect(main.getByText(email)).toBeVisible();
  await expect(main.getByText(en.dashboard.passwordProvider)).toBeVisible();
  await expect(main.getByRole('link', { name: en.auth.forgot })).toHaveAttribute('href', '/forgot-password?next=%2Fdashboard%2Fsettings');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await page.getByRole('combobox', { name: en.common.language }).selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(main.getByRole('heading', { name: ar.dashboard.settings })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const width of [375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    await nav.getByRole('link', { name: ar.dashboard.recovery }).click();
    await expect(main.getByRole('heading', { name: ar.dashboard.recovery })).toBeVisible();
    await expect(nav).toHaveCSS('position', 'fixed');
    expect(await nav.evaluate((bar) => Math.round(bar.getBoundingClientRect().bottom))).toBe(820);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 740 });
  await nav.getByRole('link', { name: ar.ux.profile }).click();
  await expect(main.getByRole('heading', { name: ar.dashboard.personal })).toBeVisible();
  await expect(main.locator('.profile-emblem')).toHaveText('');
  const visibility = main.getByRole('link', { name: ar.ux.visibility, exact: true });
  await visibility.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const visibilityBox = (await visibility.boundingBox())!;
  expect(visibilityBox.y + visibilityBox.height).toBeLessThan((await nav.boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: 'test-results/ux/approved-overview-ar.png' });
  await page.getByRole('link', { name: ar.ux.settings, exact: true }).click();
  await main.getByRole('button', { name: ar.auth.logout }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('Phase 7 consent, owner-only modes, and public projections follow live emulator records', async () => {
  const requests: URL[] = [];
  const db = emulatorDb((url) => { requests.push(url); });
  const api = activationApi(db);
  const owner = randomUUID();
  const outsider = randomUUID();
  const wallet = await ownedProfileFixture(db, owner, true);
  const sibling = await ownedProfileFixture(db, owner, true);
  const empty = await ownedProfileFixture(db, outsider, true);
  const unactivated = await activationWallet(db, false);
  const read = async (id: string, query = '') => {
    const reply = await api.call(`/api/cards/${id}${query}`, null);
    expect(reply.status).toBe(200);
    expect(reply.headers.get('Cache-Control')).toBe('no-store');
    expect(reply.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(reply.headers.get('Referrer-Policy')).toBe('no-referrer');
    return (await reply.json()).data as unknown;
  };
  const mode = (id: string, body: object, uid: string | null = owner, client = api) =>
    client.call(`/api/me/wallets/${id}/mode`, uid, 'PATCH', body);
  const old = await db.read('wallets', wallet);
  await db.create({ collection: 'users', id: owner, data: {
    uid: owner, accountEmail: 'private-account@example.test', fullName: 'Public fixture', professionalTitle: 'Test role',
    bio: '<img src=x onerror=alert(1)>', phone: '+12025550100', whatsapp: '+12025550101', publicEmail: 'public-contact@example.test',
    website: 'https://example.test', personalVersion: 2, socialLinks: [
      { platform: 'instagram', label: 'Synthetic social', url: 'https://www.instagram.com/fixture' },
      { platform: 'custom', label: 'Unsafe fixture', url: 'javascript:alert(1)' },
    ], recoveryName: 'Legacy private name', recoveryPhone: '+12025550102', recoveryWhatsapp: '+12025550103',
    rewardMessage: 'رسالة تجريبية', preferredLanguage: 'ar',
  }, serverTimes: ['createdAt', 'updatedAt'] });
  requests.length = 0;
  expect(await read(wallet)).toEqual({ state: 'activated' });
  expect(requests.map((url) => url.pathname.split('/').at(-2))).toEqual(['wallets']);
  expect(await read(unactivated)).toEqual({ state: 'unactivated' });
  expect((await api.call('/api/cards/' + generateWalletId(), null)).status).toBe(404);
  expect((await api.call('/api/cards/invalid', null)).status).toBe(404);
  expect((await mode(wallet, { mode: 'lost' }, null)).status).toBe(401);
  expect((await mode(wallet, { mode: 'lost' }, 'unverified')).status).toBe(403);
  expect((await mode(wallet, { mode: 'lost' }, outsider)).status).toBe(403);
  expect((await mode(unactivated, { mode: 'lost' })).status).toBe(403);
  for (const invalid of [{ mode: 'invalid' }, { mode: 'lost', ownerUid: owner }, { mode: 'lost', version: -1 }, { mode: 'lost', publish: 1 }]) {
    expect((await mode(wallet, invalid)).status).toBe(400);
  }
  expect((await mode(wallet, { mode: 'personal', version: 0 })).status).toBe(200);
  requests.length = 0;
  const personal = {
    state: 'activated', mode: 'personal', profile: {
      fullName: 'Public fixture', professionalTitle: 'Test role', bio: '<img src=x onerror=alert(1)>', phone: '+12025550100',
      whatsapp: '+12025550101', publicEmail: 'public-contact@example.test', website: 'https://example.test/',
      socialLinks: [{ platform: 'instagram', label: 'Synthetic social', url: 'https://www.instagram.com/fixture' }],
    },
  };
  expect(await read(wallet, '?view=recovery')).toEqual(personal);
  expect(requests).toHaveLength(2);
  const masks = requests[1]?.searchParams.getAll('mask.fieldPaths');
  expect(masks?.sort()).toEqual(['bio', 'fullName', 'hiddenPersonalContacts', 'phone', 'professionalTitle', 'publicEmail', 'socialLinks', 'uid', 'website', 'whatsapp']);
  expect((await mode(sibling, { mode: 'personal' })).status).toBe(200);
  expect((await mode(wallet, { mode: 'lost', version: 1, recoveryVersion: 1 })).status).toBe(409);
  expect(await read(wallet)).toEqual(personal);
  const changed = await mode(wallet, { mode: 'lost', version: 1, recoveryVersion: 0 });
  expect(changed.status).toBe(200);
  expect((await changed.json()).data).toMatchObject({ publicId: wallet, mode: 'lost', modeVersion: 2, profilePublished: true });
  requests.length = 0;
  expect(await read(wallet)).toEqual({ state: 'activated', mode: 'lost', profile: {
    recoveryPhone: '+12025550102', recoveryWhatsapp: '+12025550103', rewardMessage: 'رسالة تجريبية',
  } });
  expect(requests).toHaveLength(2);
  expect(requests[1]?.searchParams.getAll('mask.fieldPaths').sort()).toEqual(['hiddenRecoveryContacts', 'recoveryPhone', 'recoveryWhatsapp', 'rewardMessage', 'uid']);
  expect(await read(sibling)).toEqual(personal);
  expect((await api.call('/api/me/profile/recovery', owner, 'PATCH', { version: 0, hiddenRecoveryContacts: ['recoveryWhatsapp'] })).status).toBe(200);
  expect(await read(wallet)).toEqual({ state: 'activated', mode: 'lost', profile: { recoveryPhone: '+12025550102', rewardMessage: 'رسالة تجريبية' } });
  expect((await api.call('/api/me/profile/recovery', owner, 'PATCH', { version: 1, hiddenRecoveryContacts: ['recoveryPhone', 'recoveryWhatsapp'] })).status).toBe(200);
  expect((await mode(sibling, { mode: 'lost', version: 1, recoveryVersion: 2 })).status).toBe(409);
  expect((await api.call('/api/me/profile/personal', owner, 'PATCH', { version: 2, socialLinks: [
    { platform: 'x', label: 'Fixture', url: '@fixture' },
    { platform: 'custom', label: 'Duplicate fixture', url: 'https://www.twitter.com/fixture/?ref=demo' },
  ] })).status).toBe(400);
  expect((await api.call('/api/me/profile/personal', owner, 'PATCH', { version: 2, fullName: 'Updated fixture', website: '',
    hiddenPersonalContacts: ['publicEmail'],
    socialLinks: [{ platform: 'instagram', label: 'Synthetic social', url: 'https://www.instagram.com/fixture', visible: false }],
  })).status).toBe(200);
  expect(await read(sibling)).toMatchObject({ mode: 'personal', profile: { fullName: 'Updated fixture' } });
  expect(JSON.stringify(await read(sibling))).not.toMatch(/website|publicEmail|socialLinks|hiddenPersonalContacts|visible/);
  const privateProfile = (await (await api.call('/api/me/profile', owner)).json()).data as ProfileView;
  expect(privateProfile.personal).toMatchObject({ publicEmail: 'public-contact@example.test', socialLinks: [{ visible: false }] });
  expect((await mode(wallet, { mode: 'personal', version: 1 })).status).toBe(409);
  expect((await mode(wallet, { mode: 'personal', version: 2 })).status).toBe(200);
  expect(await read(wallet)).toEqual(await read(sibling));
  expect((await mode(wallet, { mode: 'personal', version: 3, publish: false })).status).toBe(200);
  expect(await read(wallet)).toEqual({ state: 'activated' });
  expect(await read(sibling)).toMatchObject({ mode: 'personal' });
  const after = await db.read('wallets', wallet);
  expect(after).toEqual({ ...old, mode: 'personal', publishedMode: null, modeVersion: 4, updatedAt: after?.updatedAt });
  const personalBeforeSwitch = await db.read('users', owner);
  expect((await mode(wallet, { mode: 'lost', version: 4, sharedProfile: true })).status).toBe(200);
  expect(await read(wallet)).toEqual({ state: 'activated', mode: 'lost' });
  expect((await mode(sibling, { mode: 'lost', version: 1, sharedProfile: true }, outsider)).status).toBe(403);
  expect((await mode(sibling, { mode: 'lost', version: 0, sharedProfile: true })).status).toBe(409);
  expect((await mode(sibling, { mode: 'lost', version: 1, sharedProfile: true })).status).toBe(200);
  expect(await db.read('users', owner)).toEqual(personalBeforeSwitch);
  requests.length = 0;
  expect(await read(sibling)).toEqual({ state: 'activated', mode: 'lost', profile: {
    recoveryPhone: '+12025550100', recoveryWhatsapp: '+12025550101', rewardMessage: personalBeforeSwitch?.rewardMessage,
  } });
  expect(requests[1]?.searchParams.getAll('mask.fieldPaths').sort()).toEqual([
    'hiddenPersonalContacts', 'phone', 'publicEmail', 'rewardMessage', 'uid', 'whatsapp',
  ]);
  expect((await api.call('/api/me/profile/personal', owner, 'PATCH', {
    version: 3, hiddenPersonalContacts: ['phone', 'whatsapp'],
    publication: { walletId: wallet, modeVersion: 5 },
  })).status).toBe(200);
  const emailOnly = { state: 'activated', mode: 'lost', profile: {
    publicEmail: 'public-contact@example.test', rewardMessage: personalBeforeSwitch?.rewardMessage,
  } };
  expect(await read(wallet)).toEqual(emailOnly);
  expect(await read(sibling)).toEqual(emailOnly);
  expect((await mode(sibling, { mode: 'personal', version: 2, sharedProfile: true })).status).toBe(200);
  expect(await read(sibling)).toMatchObject({ state: 'activated', mode: 'personal', profile: { publicEmail: 'public-contact@example.test' } });
  expect(after?.updatedAt).not.toBe(old?.updatedAt);
  expect((await mode(empty, { mode: 'personal' }, outsider)).status).toBe(200);
  expect(await read(empty)).toEqual({ state: 'activated' });
  expect((await mode(empty, { mode: 'lost' }, outsider)).status).toBe(200);
  expect(await read(empty)).toEqual({ state: 'activated', mode: 'lost' });
  expect(await db.read('users', outsider)).toBeNull();
});

test('Phase 7 overlapping mode updates and administrator disabling preserve wallet integrity', async () => {
  const db = emulatorDb();
  const api = activationApi(db);
  const owner = randomUUID();
  const administrator = randomUUID();
  await emulatorAdmin(administrator);
  const wallet = await ownedProfileFixture(db, owner, true);
  const ownerRoute = `/api/me/wallets/${wallet}/mode`;
  const adminRoute = `/api/admin/wallets/${wallet}/availability`;
  const requestMode = (client: typeof api, mode: string, version: number) => client.call(ownerRoute, owner, 'PATCH', { mode, version });
  const disable = (client: typeof api, isEnabled: boolean) => client.call(adminRoute, administrator, 'PATCH', { isEnabled, confirm: true });
  const stale = await overlapFirestoreRead(
    (paused) => requestMode(activationApi(paused), 'personal', 0),
    () => requestMode(api, 'lost', 0),
  );
  expect(stale.status).toBe(409);
  expect((await db.read('wallets', wallet))?.mode).toBe('lost');
  const blocked = await overlapFirestoreRead(
    (paused) => requestMode(activationApi(paused), 'personal', 1),
    () => disable(api, false),
  );
  expect(blocked.status).toBe(409);
  expect(await db.read('wallets', wallet)).toMatchObject({ mode: 'lost', isEnabled: false, ownerUid: owner, pinStatus: 'consumed', modeVersion: 1 });
  const reads: string[] = [];
  const visiting = activationApi(emulatorDb((url) => { reads.push(url.pathname); }));
  expect((await (await visiting.call(`/api/cards/${wallet}`, null)).json()).data).toEqual({ state: 'disabled' });
  expect(reads).toHaveLength(1);
  expect((await requestMode(api, 'personal', 1)).status).toBe(409);
  expect((await disable(api, true)).status).toBe(200);
  const laterDisable = await overlapFirestoreRead(
    (paused) => disable(activationApi(paused), false),
    () => requestMode(api, 'personal', 1),
  );
  expect(laterDisable.status).toBe(200);
  expect(await db.read('wallets', wallet)).toMatchObject({ mode: 'personal', isEnabled: false, ownerUid: owner, pinStatus: 'consumed', modeVersion: 2 });
  const stats = (await (await api.call('/api/admin/stats', administrator)).json()).data as WalletStats;
  expect(stats.personal + stats.lost).toBe(stats.total);
});

test('Phase 4 Worker authorization, aggregation, idempotency and PIN transactions use real emulator records', async () => {
  test.setTimeout(90_000);
  const db = emulatorDb();
  const administrator = generateWalletId();
  const ordinary = generateWalletId();
  await emulatorAdmin(administrator);
  const api = createApi(async (token) => ({
    uid: token === 'fixture.admin.token' || token === 'fixture.unverified.token' ? administrator : ordinary,
    emailVerified: token !== 'fixture.unverified.token', email: 'fixture@example.test', displayName: null,
  }), () => db);
  const call = (path: string, method = 'GET', body?: object, role = 'admin') => api(new Request('http://localhost' + path, {
    method, headers: { ...(role && { Authorization: `Bearer fixture.${role}.token` }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  }), phase4Env);
  const data = async <T>(response: Response, status = 200): Promise<T> => {
    expect(response.status).toBe(status);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    return (await response.json() as { data: T }).data;
  };
  const root = '/api/admin/wallets';
  const batchId = generateWalletId();
  const first = { requestId: generateWalletId(), batchId, batchLabel: 'Fixture', quantity: 1 };
  const baseline = await data<WalletStats>(await call('/api/admin/stats'));
  const generate = (input: typeof first) => call(root + '/generate', 'POST', input);
  const creation = await data<{ walletIds: string[] }>(await generate(first));
  const id = creation.walletIds[0]!;
  const walletPath = `${root}/${id}`;
  const pinPath = walletPath + '/generate-pin';
  const regenPath = walletPath + '/regenerate-pin';
  const availability = walletPath + '/availability';
  for (const [path, method, body] of [
    ['/api/admin/stats', 'GET', undefined], [root, 'GET', undefined], [walletPath, 'GET', undefined],
    [root + '/generate', 'POST', first], [pinPath, 'POST', {}], [regenPath, 'POST', { confirm: true, pinVersion: 1 }],
    [availability, 'PATCH', { isEnabled: false, confirm: true }],
  ] as const) {
    expect((await call(path, method, body, '')).status).toBe(401);
    expect((await call(path, method, body, 'normal')).status).toBe(403);
    expect((await call(path, method, body, 'unverified')).status).toBe(403);
  }
  expect((await call(availability, 'GET')).headers.get('Allow')).toBe('PATCH');
  expect((await call(root + '/generate', 'POST', { ...first, ownerUid: ordinary })).status).toBe(400);
  expect((await generate({ ...first, quantity: 6 })).status).toBe(400);
  expect((await generate({ ...first, batchLabel: 'Conflicting replay' })).status).toBe(409);
  expect(await data(await generate(first))).toMatchObject(creation);
  expect(await db.read('wallets', id)).toMatchObject({ ownerUid: null, isEnabled: true, mode: 'personal',
    lifecycleStatus: 'unactivated', createdAt: expect.any(String), updatedAt: expect.any(String) });
  expect(await db.read('activationSecrets', id)).toBeNull();

  const ids = [id];
  for (let i = 0; i < 20; i++) {
    const chunk = { ...first, requestId: generateWalletId(), quantity: i === 19 ? 4 : 5 };
    if (i === 1) {
      expect((await generate({ ...chunk, quantity: 0 })).status).toBe(400);
      expect(await db.read('walletGenerations', chunk.requestId)).toBeNull();
    }
    if (i === 0) {
      const both = await Promise.all([generate(chunk), generate(chunk)]);
      const [a, b] = await Promise.all(both.map((response) => data<{ walletIds: string[] }>(response)));
      expect(a).toEqual(b);
      ids.push(...a!.walletIds);
    } else ids.push(...(await data<{ walletIds: string[] }>(await generate(chunk))).walletIds);
  }
  expect(ids).toHaveLength(100);
  expect(new Set(ids).size).toBe(100);
  expect(ids.every((walletId) => walletIdPattern.test(walletId))).toBe(true);
  expect(await data<WalletStats>(await call('/api/admin/stats'))).toEqual({
    ...baseline, total: baseline.total + 100, unactivated: baseline.unactivated + 100, personal: baseline.personal + 100,
  });
  const listed: AdminWallet[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ filter: 'batchId', value: batchId, limit: '17' });
    if (cursor) query.set('cursor', cursor);
    const result: WalletPage = await data(await call(root + '?' + query));
    listed.push(...result.wallets);
    cursor = result.nextCursor;
    expect(listed.length).toBeLessThanOrEqual(100);
  } while (cursor);
  expect(new Set(listed.map((wallet) => wallet.publicId))).toEqual(new Set(ids));
  expect(listed.every((wallet, index) => index === 0 || Date.parse(wallet.createdAt) <= Date.parse(listed[index - 1]!.createdAt))).toBe(true);
  expect(await data(await call(root + '?id=' + id))).toMatchObject({ wallets: [{ publicId: id }], nextCursor: null });
  expect((await call(root + '?filter=isEnabled&value=true&filter=mode')).status).toBe(400);

  const card = '/api/cards/' + id;
  expect(await data(await call(card, 'GET', undefined, ''))).toEqual({ state: 'unactivated' });
  expect((await call('/api/cards/invalid', 'GET', undefined, '')).status).toBe(404);
  expect((await call('/api/cards/' + generateWalletId(), 'GET', undefined, '')).status).toBe(404);
  const issue = () => call(pinPath, 'POST', {});
  const issuance = await Promise.all([issue(), issue()]);
  expect(issuance.every((response) => [200, 409].includes(response.status))).toBe(true);
  expect(issuance.filter((response) => response.ok).length).toBeLessThanOrEqual(1);
  if (issuance.every((response) => !response.ok)) {
    expect(await db.read('activationSecrets', id)).toBeNull();
    expect(await db.read('wallets', id)).toMatchObject({ pinStatus: 'notIssued' });
  }
  let current = (await data<{ pin: string }>(issuance.find((response) => response.ok) ?? await issue())).pin;
  expect(current).toMatch(/^[0-9]{8}$/);
  const security = await createPinSecurity(phase4Env.ACTIVATION_PIN_SECRET);
  expect(await security.matches(id, current, (await db.read('activationSecrets', id))!.pinVerifier)).toBe(true);
  const initial = await db.read('activationSecrets', id);
  expect(Object.values(initial!)).not.toContain(current);
  await db.update({ collection: 'activationSecrets', id, data: { failedAttempts: 4, lockedUntil: '2099-01-01T00:00:00Z' } });
  expect((await call(regenPath, 'POST', {})).status).toBe(400);
  for (let i = 0; i < 3; i++) {
    const attempt = () => call(regenPath, 'POST', { confirm: true, pinVersion: i + 1 });
    const responses = i === 0 ? await Promise.all([attempt(), attempt()]) : [await attempt()];
    expect(responses.every((response) => [200, 409].includes(response.status))).toBe(true);
    expect(responses.filter((response) => response.ok).length).toBeLessThanOrEqual(1);
    if (responses.every((response) => !response.ok)) {
      expect(await db.read('wallets', id)).toMatchObject({ pinVersion: i + 1 });
      expect(await security.matches(id, current, (await db.read('activationSecrets', id))!.pinVerifier)).toBe(true);
    }
    const next = (await data<{ pin: string }>(responses.find((response) => response.ok) ?? await attempt())).pin;
    expect(next).not.toBe(current);
    const stored = (await db.read('activationSecrets', id))!;
    expect(await security.matches(id, current, stored.pinVerifier)).toBe(false);
    expect(await security.matches(id, next, stored.pinVerifier)).toBe(true);
    expect(stored).toMatchObject({ failedAttempts: 4, lockedUntil: '2099-01-01T00:00:00Z' });
    current = next;
  }
  expect((await call(regenPath, 'POST', { confirm: true, pinVersion: 4 })).status).toBe(429);
  expect(await db.read('rateLimits', `pin-regeneration:${id}`)).toMatchObject({ count: 3 });
  const safe = await data<AdminWallet>(await call(walletPath));
  expect(safe).toMatchObject({ publicId: id, pinStatus: 'issued', activatedAt: null });
  for (const key of ['ownerUid', 'pin', 'pinVerifier', 'failedAttempts', 'lockedUntil']) expect(safe).not.toHaveProperty(key);
  expect(await data<WalletStats>(await call('/api/admin/stats'))).toMatchObject({ pinsIssued: baseline.pinsIssued + 1 });
  const issued = await data<WalletPage>(await call(root + '?filter=pinStatus&value=issued'));
  expect(issued.wallets).toContainEqual(expect.objectContaining({ publicId: id }));
  expect(issued.wallets.every((item) => item.pinStatus === 'issued')).toBe(true);
  expect((await call(availability, 'PATCH', { isEnabled: false, confirm: false })).status).toBe(400);
  await data(await call(availability, 'PATCH', { isEnabled: false, confirm: true }));
  expect(await data(await call(card, 'GET', undefined, ''))).toEqual({ state: 'disabled' });
  const disabled = await data<WalletPage>(await call(root + '?filter=isEnabled&value=false'));
  expect(disabled.wallets).toContainEqual(expect.objectContaining({ publicId: id }));
  expect(disabled.wallets.every((item) => !item.isEnabled)).toBe(true);
  expect((await call(pinPath, 'POST', {})).status).toBe(409);
  expect((await call(regenPath, 'POST', { confirm: true, pinVersion: 4 })).status).toBe(409);
  await data(await call(availability, 'PATCH', { isEnabled: true, confirm: true }));
  expect(await db.read('wallets', id)).toMatchObject({ ownerUid: null, lifecycleStatus: 'unactivated', mode: 'personal', batchId });
  await db.update({ collection: 'wallets', id, data: { ownerUid: ordinary, lifecycleStatus: 'activated', mode: 'lost' } });
  expect((await call(regenPath, 'POST', { confirm: true, pinVersion: 4 })).status).toBe(409);
  expect(await data(await call(card, 'GET', undefined, ''))).toEqual({ state: 'activated', mode: 'lost' });
  expect(await data(await call(root + '?filter=lifecycleStatus&value=activated'))).toMatchObject({
    wallets: expect.arrayContaining([expect.objectContaining({ publicId: id })]),
  });
  expect(await data(await call(root + '?filter=mode&value=lost'))).toMatchObject({
    wallets: expect.arrayContaining([expect.objectContaining({ publicId: id })]),
  });
});

test('Phase 4 admin browser generates, resumes, exports, issues once and previews live card states', async ({ page, request }) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  const email = `${randomUUID()}@example.test`;
  const created = await request.post(`${identity}/accounts:signUp?key=demo-api-key`, {
    data: { email, password, returnSecureToken: true },
  });
  expect(created.status()).toBe(200);
  const { localId, idToken } = await created.json() as { localId: string; idToken: string };
  const sent = await request.post(`${identity}/accounts:sendOobCode?key=demo-api-key`, {
    data: { requestType: 'VERIFY_EMAIL', idToken },
  });
  expect(sent.status()).toBe(200);
  const action = await actionCode(request, email, 'VERIFY_EMAIL');
  expect((await request.post(`${identity}/accounts:update?key=demo-api-key`, { data: { oobCode: action } })).status()).toBe(200);
  await emulatorAdmin(localId);

  const db = emulatorDb();
  const api = createApi(async () => ({ uid: localId, emailVerified: true, email, displayName: null }), () => db);
  const requestsByChunk = new Map<string, number>();
  let lostResponse = false;
  let issueRequests = 0;
  let dropNextPinResponse = false;
  await page.context().route('**/api/**', async (intercept) => {
    const incoming = intercept.request();
    const headers = new Headers(await incoming.allHeaders());
    const token = headers.get('authorization')?.replace(/^Bearer /, '');
    headers.delete('authorization');
    if (token) {
      const claims = decodeJwt(token);
      if (claims.sub === localId && claims.email_verified === true && claims.aud === 'demo-savi') {
        // The Firebase Auth emulator issues unsigned tokens. Adapt this local fixture only
        // after checking the real emulator user's subject and verification claim.
        headers.set('authorization', 'Bearer fixture.admin.token');
      }
    }
    const response = await api(new Request(incoming.url(), {
      method: incoming.method(), headers, body: incoming.postData() ?? undefined,
    }), phase4Env);
    if (incoming.url().endsWith('/generate')) {
      const { requestId } = incoming.postDataJSON() as { requestId: string };
      requestsByChunk.set(requestId, (requestsByChunk.get(requestId) ?? 0) + 1);
      if (requestsByChunk.size === 2 && !lostResponse && response.ok) {
        lostResponse = true;
        await intercept.fulfill({ status: 503, json: { success: false, error: { code: 'UNAVAILABLE' } } });
        return;
      }
    }
    if (incoming.url().endsWith('/generate-pin')) {
      issueRequests++;
      if (dropNextPinResponse && response.ok) {
        dropNextPinResponse = false;
        await intercept.fulfill({ status: 503, json: { success: false, error: { code: 'UNAVAILABLE' } } });
        return;
      }
    }
    await intercept.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  });

  await page.goto('/admin/generate');
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password).fill(password);
  await page.getByRole('button', { name: en.common.signIn, exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/generate$/);
  await page.getByRole('radio', { name: en.admin.multipleWallets }).check();
  await page.getByLabel(en.admin.quantity).fill('6');
  await page.getByLabel(en.admin.batchLabel).fill('Browser fixture');
  await page.getByRole('button', { name: en.admin.generate }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '5');
  await expect(page.getByRole('button', { name: en.admin.retryChunks })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '5');
  await page.getByRole('button', { name: en.admin.retryChunks }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '6');
  expect([...requestsByChunk.values()]).toEqual([1, 2]);
  const id = (await page.locator('.admin-generated a').first().textContent())!;
  const anotherId = (await page.locator('.admin-generated a').nth(1).textContent())!;
  const origin = new URL(page.url()).origin;
  const url = origin + '/c/' + id;

  async function download(name: string, scope?: Locator) {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      (scope ?? page).getByRole('button', { name, exact: true }).click(),
    ]);
    return { filename: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
  }
  const batchPng = await download(en.admin.export.png_zip);
  const batchSvg = await download(en.admin.export.svg_zip);
  expect(batchPng.filename).toMatch(/-local\.zip$/);
  const zippedPng = await JSZip.loadAsync(batchPng.bytes);
  const zippedSvg = await JSZip.loadAsync(batchSvg.bytes);
  expect(Object.keys(zippedPng.files)).toHaveLength(6);
  expect(Object.keys(zippedSvg.files)).toHaveLength(6);
  expect(await zippedSvg.file(`savi-${id}-local.svg`)?.async('string')).toContain('<svg');
  expect((await download(en.admin.export.pdf)).bytes.subarray(0, 4).toString()).toBe('%PDF');

  await page.getByRole('button', { name: en.admin.previewQr }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('img', { name: en.admin.qrAlt })).toBeVisible();
  const preview = await dialog.getByRole('img').evaluate((img: HTMLImageElement) => img.src);
  async function decode(image: string) {
    const bitmap = await page.evaluate(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(image.width, 360);
      canvas.height = canvas.width;
      const context = canvas.getContext('2d')!;
      context.imageSmoothingEnabled = false;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { width: canvas.width, height: canvas.height, data: Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data) };
    }, image);
    return jsQR(new Uint8ClampedArray(bitmap.data), bitmap.width, bitmap.height)?.data;
  }
  expect(await decode(preview)).toBe(url);
  const exportedPng = await download(en.admin.export.png, dialog);
  expect(exportedPng.filename).toBe(`savi-${id}-local.png`);
  expect(exportedPng.bytes.readUInt32BE(16)).toBeGreaterThanOrEqual(800);
  expect(await decode('data:image/png;base64,' + exportedPng.bytes.toString('base64'))).toBe(url);
  expect((await download(en.admin.export.svg, dialog)).bytes.toString()).toContain('<svg');
  expect((await download(en.admin.export.pdf, dialog)).bytes.subarray(0, 4).toString()).toBe('%PDF');
  const popup = page.waitForEvent('popup');
  await dialog.getByRole('link', { name: en.admin.viewPublic }).click();
  const publicPage = await popup;
  await expect(publicPage).toHaveURL(url);
  await expect(publicPage.getByRole('heading', { name: en.card.welcomeTitle })).toBeVisible();
  await publicPage.close();
  await dialog.getByRole('button', { name: en.admin.close }).click();

  await page.getByRole('navigation', { name: en.admin.title }).getByRole('link', { name: en.admin.wallets }).click();
  await page.getByLabel(en.admin.lookup).fill(url);
  await page.getByRole('button', { name: en.admin.apply }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('link', { name: en.admin.details }).click();
  await page.getByRole('button', { name: en.admin.issuePin }).click();
  const pin = page.getByRole('dialog', { name: en.admin.pinTitle });
  await expect(pin.locator('output')).toHaveText(/^[0-9]{8}$/);
  const plaintext = (await pin.locator('output').textContent())!;
  const browserStorage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(browserStorage.includes(plaintext)).toBe(false);
  await pin.getByLabel(en.admin.messageLanguage).selectOption('ar');
  await pin.getByLabel(en.admin.whatsappNumber).fill('(+٢٠) ١٢ ٣٤٥٦ ٧٨٩٠');
  let draftMatches = false;
  await page.context().route('https://wa.me/**', async (route) => {
    const draft = new URL(route.request().url());
    draftMatches = draft.pathname === '/201234567890'
      && draft.searchParams.get('text') === ar.admin.message.replace('{{pin}}', plaintext);
    await route.fulfill({ body: 'WhatsApp draft fixture' });
  });
  const draftPage = page.context().waitForEvent('page');
  await pin.getByRole('button', { name: en.admin.whatsapp }).click();
  const prepared = await draftPage;
  await prepared.waitForLoadState();
  expect(draftMatches).toBe(true);
  await prepared.close();
  await pin.getByRole('button', { name: en.admin.close }).click();
  await expect(page.locator('output')).toHaveCount(0);
  await expect(page.getByRole('button', { name: en.admin.regeneratePin })).toBeVisible();
  expect(issueRequests).toBe(1);
  await page.getByRole('button', { name: en.admin.disableWallet }).click();
  await page.getByRole('dialog').getByRole('button', { name: en.admin.confirmAction }).click();
  await expect(page.getByRole('button', { name: en.admin.enableWallet })).toBeVisible();
  await expect(page.getByRole('button', { name: en.admin.regeneratePin })).toHaveCount(0);
  await page.goto(url);
  await expect(page.getByRole('heading', { name: en.card.disabledTitle })).toBeVisible();
  await page.goto(`/admin/wallets/${anotherId}`);
  dropNextPinResponse = true;
  await page.getByRole('button', { name: en.admin.issuePin }).click();
  await expect(page.getByText(en.admin.issuanceUncertain)).toBeVisible();
  await expect(page.getByRole('button', { name: en.admin.regeneratePin })).toBeEnabled();
  await expect(page.locator('output')).toHaveCount(0);
  expect(issueRequests).toBe(2);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: en.admin.metrics.total })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('combobox', { name: en.common.language }).selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: ar.admin.metrics.total })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('Phase 8 authoritative lookup rejects an old session after password reset, disabling and deletion', async ({request}) => {
  const {checkAccount} = await import('../worker/src/firebase/account');
  const email = randomUUID()+'@example.test';
  const post = async (method:string, data:object, privileged=false) => {
    const reply = await request.post(identity+'/accounts:'+method+'?key=emulator', {
      data, headers: privileged ? {Authorization:'Bearer owner'} : {},
    });
    expect(reply.ok()).toBe(true);
    return reply.json();
  };
  const account = await post('signUp',{email,password,returnSecureToken:true});
  const session = (token:string) => {
    const claims=decodeJwt(token);
    return checkAccount({uid:account.localId,authTime:Number(claims.auth_time),email,emailVerified:claims.email_verified===true,displayName:null},
      'demo-savi',async ()=>'owner',async (url,init)=>fetch(String(url).replace('https://identitytoolkit.googleapis.com/v1',identity),init));
  };
  let retainedToken='';
  const protectedRoute=createApi(async ()=>{
    const token=retainedToken;
    const claims=decodeJwt(token);
    if (claims.aud!=='demo-savi' || claims.sub!==account.localId) throw Error('Invalid emulator identity');
    return session(token);
  },()=>emulatorDb());
  const status=async (token:string,path='/api/me')=>{
    retainedToken=token;
    return (await protectedRoute(new Request('http://localhost'+path,{
      headers:{Authorization:'Bearer fixture.emulator.token'},
    }),phase4Env)).status;
  };
  try {
    expect((await session(account.idToken)).emailVerified).toBe(false);
    await post('update',{localId:account.localId,emailVerified:true},true);
    const verified=await post('signInWithPassword',{email,password,returnSecureToken:true});
    expect((await session(verified.idToken)).emailVerified).toBe(true);
    await emulatorAdmin(account.localId);
    expect(await status(verified.idToken,'/api/admin/health')).toBe(200);
    const removed=await request.delete(firestore+'/v1/projects/demo-savi/databases/(default)/documents/admins/'+account.localId,
      {headers:{Authorization:'Bearer owner'}});
    expect(removed.ok()).toBe(true);
    expect(await status(verified.idToken,'/api/admin/health')).toBe(403);
    // Firebase revocation boundaries have one-second precision.
    await new Promise(resolve=>setTimeout(resolve,1200));
    await post('sendOobCode',{requestType:'PASSWORD_RESET',email});
    await post('resetPassword',{oobCode:await actionCode(request,email,'PASSWORD_RESET'),newPassword:updatedPassword});
    expect(await status(verified.idToken)).toBe(401);
    const fresh=await post('signInWithPassword',{email,password:updatedPassword,returnSecureToken:true});
    expect((await session(fresh.idToken)).emailVerified).toBe(true);
    await post('update',{localId:account.localId,disableUser:true},true);
    expect(await status(fresh.idToken)).toBe(401);
  } finally {
    await post('delete',{localId:account.localId},true);
  }
  expect(await status(account.idToken)).toBe(401);
});

test('Phase 8 two-wallet lifecycle preserves one permanent identity through publication and disabling', async () => {
  const db=emulatorDb();
  const {call,submit}=activationApi(db);
  const admin=generateWalletId(), owner=generateWalletId(), other=generateWalletId();
  await emulatorAdmin(admin);
  const ok=async (p:Promise<Response>)=>{
    const response=await p;
    expect(response.status).toBe(200);
    return (await response.json()).data;
  };
  const batch=await ok(call('/api/admin/wallets/generate',admin,'POST',{
    batchId:generateWalletId(),requestId:generateWalletId(),batchLabel:'Emulator lifecycle',quantity:2}));
  const [card,sibling]=batch.walletIds;
  for(const id of [card,sibling]){
    const {pin}=await ok(call('/api/admin/wallets/'+id+'/generate-pin',admin,'POST',{}));
    await ok(submit(id,owner,pin));
  }
  const publicPath='/api/cards/'+card;
  const mode='/api/me/wallets/'+card+'/mode';
  await ok(call('/api/me/profile/personal',owner,'PATCH',{version:0,fullName:'Lifecycle fixture'}));
  await ok(call('/api/me/profile/recovery',owner,'PATCH',{version:0,recoveryWhatsapp:'+12025550103'}));
  expect((await call(mode,other,'PATCH',{mode:'personal'})).status).toBe(403);
  await ok(call(mode,owner,'PATCH',{mode:'personal',version:0}));
  expect((await ok(call(publicPath,null))).profile).toEqual({fullName:'Lifecycle fixture'});
  await ok(call(mode,owner,'PATCH',{mode:'lost',version:1}));
  expect((await ok(call(publicPath,null))).profile).toEqual({recoveryWhatsapp:'+12025550103'});
  expect(await ok(call('/api/cards/'+sibling,null))).toEqual({state:'activated'});
  await ok(call(mode,owner,'PATCH',{mode:'personal',version:2}));
  await ok(call(mode,owner,'PATCH',{mode:'personal',version:3,publish:false}));
  for(const enabled of [false,true]){
    await ok(call('/api/admin/wallets/'+card+'/availability',admin,'PATCH',{isEnabled:enabled,confirm:true}));
    expect(await ok(call(publicPath,null))).toEqual({state:enabled?'activated':'disabled'});
  }
});

test('save and publish commits only the selected wallet and rejects unauthorized or stale changes atomically', async () => {
  const db = emulatorDb();
  const { call } = activationApi(db);
  const uid = randomUUID();
  const wallet = await ownedProfileFixture(db, uid, true);
  const hidden = await ownedProfileFixture(db, uid, true);
  const disabled = await ownedProfileFixture(db, uid, false);
  const other = await ownedProfileFixture(db, randomUUID(), true);
  const patch = (id: string, version: number, modeVersion: number, more = {}) => call('/api/me/profile/personal', uid, 'PATCH',
    { version, fullName: 'Fixture owner', phone: '01012345678', publication: { walletId: id, modeVersion }, ...more });
  const read = async (id: string) => (await (await call('/api/cards/' + id, null)).json()).data;
  expect((await patch(other, 0, 0)).status).toBe(403);
  expect((await patch(disabled, 0, 0)).status).toBe(409);
  expect(await db.read('users', uid)).toBeNull();
  expect(await db.read('rateLimits', await profileWriteKey(uid))).toBeNull();
  const saved = await patch(wallet, 0, 0);
  expect(saved.status).toBe(200);
  expect((await saved.json()).data.publishedWallet).toMatchObject({ publicId: wallet, profilePublished: true, modeVersion: 1 });
  expect(await read(wallet)).toMatchObject({ mode: 'personal', profile: { phone: '+201012345678' } });
  expect(await read(hidden)).toEqual({ state: 'activated' });
  expect((await patch(wallet, 1, 0, { fullName: 'Stale' })).status).toBe(409);
  expect((await call('/api/me/profile/recovery', uid, 'PATCH', { version: 0, recoveryPhone: '01012345678',
    publication: { walletId: wallet, modeVersion: 1 } })).status).toBe(409);
  expect((await db.read('users', uid))?.personalVersion).toBe(1);
  expect((await db.read('rateLimits', await profileWriteKey(uid)))?.count).toBe(1);
  const administrator = randomUUID();
  await emulatorAdmin(administrator);
  const conflict = await overlapFirestoreRead(
    (paused) => activationApi(paused).call('/api/me/profile/personal', uid, 'PATCH', {
      version: 1, fullName: 'Uncommitted fixture', publication: { walletId: hidden, modeVersion: 0 },
    }),
    () => call('/api/admin/wallets/' + hidden + '/availability', administrator, 'PATCH', { isEnabled: false, confirm: true }),
  );
  expect(conflict.status).toBe(409);
  expect(await read(hidden)).toEqual({ state: 'disabled' });
  expect((await db.read('rateLimits', await profileWriteKey(uid)))?.count).toBe(1);
  expect((await read(wallet)).profile.fullName).toBe('Fixture owner');
});

test('Order API protects purchase data and serializes a multi-wallet delivery, issuance, activation and return', async () => {
  test.setTimeout(120_000);
  const db = emulatorDb();
  const api = activationApi(db);
  const admin = generateWalletId();
  const owner = generateWalletId();
  await emulatorAdmin(admin);
  const root = '/api/admin/orders';
  const call = (path: string, method = 'GET', body?: object) => api.call(path,admin,method,body);
  async function data<T>(response: Response): Promise<T> {
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    return (await response.json()).data;
  }
  type Detail = import('../shared/orders').OrderDetails;
  type Counts = import('../shared/orders').OrderCounts;
  const initial = await data<Counts>(await call(root+'/summary'));
  const order = { reference:'Fixture-'+randomUUID(), customer:'Disposable Order Fixture', phone:'٠١٠١٢٣٤٥٦٧٨', email:'recipient@example.test', notes:'Private purchase fixture' };
  for (const invalid of [{phone:'01312345678'},{email:'bad@domain'},{unexpected:true}]) {
    expect((await call(root,'POST',{ ...order,...invalid })).status).toBe(400);
  }
  const {id} = await data<{id:string}>(await call(root,'POST',order));
  expect((await call(root,'POST',{ ...order,reference:order.reference.toLowerCase() })).status).toBe(409);
  const second = await data<{id:string}>(await call(root,'POST',{ ...order,reference:order.reference+'-2' }));
  let path = root+'/'+id;
  for (const [route,method] of [[root,'POST'],[root+'/search','POST'],[root+'/summary','GET'],[path,'GET'],[path,'PATCH'],
    ...['link','release','generate-pin','regenerate-pin','confirm-sent'].map(a=>[path+'/'+a,'POST'])] as [string,string][]) {
    for (const [uid,status] of [[null,401],[owner,403],['unverified',403]] as const) expect((await api.call(route,uid,method,method==='GET'?undefined:{})).status).toBe(status);
  }
  const detail = () => call(path).then(r => data<Detail>(r));
  const initialDetail = await detail();
  expect(initialDetail.phone).toBe('+201012345678');
  expect((await call(path,'PATCH',{ ...order,version:1 })).status).toBe(400);
  const editContact = { customer:'Disposable Edited Fixture',phone:initialDetail.phone,email:order.email,notes:'Private note' };
  expect((await call(path,'PATCH',{ ...editContact,version:1 })).status).toBe(200);
  expect((await call(path,'PATCH',{ delivery:'delivered',version:1 })).status).toBe(409);
  const firstWallet = await activationWallet(db,true);
  const otherWallet = await activationWallet(db,false);
  const assign = (path: string,version: number) => call(path+'/link','POST',{version,walletId:firstWallet,pinVersion:1});
  const competing = await Promise.all([assign(path,2),assign(root+'/'+second.id,1)]);
  expect(competing.every(response => response.status === 200 || response.status === 409)).toBe(true);
  expect(competing.filter(response => response.ok).length).toBeLessThanOrEqual(1);
  // The emulator can abort both contenders. A fresh attempt must succeed after contention clears.
  if (competing.every(response => response.status === 409)) {
    expect((await detail()).wallets).toHaveLength(0);
    expect((await assign(path,2)).status).toBe(200);
    expect((await assign(root+'/'+second.id,1)).status).toBe(409);
  }
  if (competing[1]!.ok) path = root+'/'+second.id;
  const action = async (name:string, walletId:string, extra:object = {}) => {
    const current = await detail();
    const wallet = current.wallets.find(w=>w.id===walletId);
    return call(path+'/'+name,'POST',{walletId,version:current.version,pinVersion:wallet?.pinVersion ?? 0,...extra});
  };
  const delivery = async (value:string) => call(path,'PATCH',{version:(await detail()).version,delivery:value});
  const counts = () => call(root+'/summary').then(r=>data<Counts>(r));
  expect(await db.read('activationSecrets',firstWallet)).toBeNull();
  expect((await api.submit(firstWallet,owner)).status).toBe(409);
  expect((await action('link',otherWallet)).status).toBe(200);
  expect((await action('generate-pin',firstWallet)).status).toBe(409);
  const legacy = '/api/admin/wallets/'+firstWallet+'/generate-pin';
  expect((await call(legacy,'POST',{})).status).toBe(409);
  expect((await delivery('shipped')).status).toBe(200);
  expect((await delivery('delivered')).status).toBe(200);
  expect((await counts()).awaitingPin).toBe(initial.awaitingPin+2);
  const available = (enabled:boolean) => call('/api/admin/wallets/'+firstWallet+'/availability','PATCH',{isEnabled:enabled,confirm:true});
  expect((await available(false)).status).toBe(200);
  expect((await action('generate-pin',firstWallet)).status).toBe(409);
  expect((await counts()).awaitingPin).toBe(initial.awaitingPin+1);
  expect((await available(true)).status).toBe(200);
  type Code = { pin:string; pinVersion:number };
  const oldCode = await data<Code>(await action('generate-pin',firstWallet));
  const independent = await data<Code>(await action('generate-pin',otherWallet));
  expect((await action('confirm-sent',firstWallet,{channel:'email'})).status).toBe(200);
  expect((await counts()).sent).toBe(initial.sent+1);
  expect((await detail()).wallets.find(w=>w.id===firstWallet)?.sentChannel).toBe('email');
  expect((await action('regenerate-pin',firstWallet,{confirm:false})).status).toBe(400);
  const current = await data<Code>(await action('regenerate-pin',firstWallet,{confirm:true}));
  expect(current.pin !== oldCode.pin).toBe(true);
  expect((await counts()).sent).toBe(initial.sent);
  expect((await action('confirm-sent',firstWallet,{channel:'email',pinVersion:oldCode.pinVersion})).status).toBe(409);
  for (const search of [order.phone,(await detail()).reference,(await detail()).customer]) {
    const result = await data<{orders:{id:string}[]}>(await call(root+'/search','POST',{search,delivery:'delivered',state:'issued'}));
    expect(result.orders.map(o=>o.id)).toContain((await detail()).id);
  }
  expect((await action('confirm-sent',firstWallet,{channel:'whatsapp'})).status).toBe(200);
  const snapshot = await detail();
  const saved = JSON.stringify([snapshot, await db.read('orders',snapshot.id),await db.read('wallets',firstWallet),await db.read('activationSecrets',firstWallet)]);
  expect(saved.includes(current.pin)).toBe(false);
  expect((await api.submit(firstWallet,owner,oldCode.pin)).status).toBe(422);
  expect((await api.submit(firstWallet,owner,current.pin)).status).toBe(200);
  expect((await counts()).activated).toBe(initial.activated+1);
  expect((await counts()).sent).toBe(initial.sent+1);
  expect((await detail()).wallets.find(w=>w.id===firstWallet)?.state).toBe('activated');
  expect((await action('regenerate-pin',firstWallet,{confirm:true})).status).toBe(409);
  for (const response of [await api.call('/api/cards/'+firstWallet,null),await api.status(firstWallet,owner),
    await api.call('/api/me/wallets/'+firstWallet,owner),await api.call('/api/me/profile',owner)]) {
    const output = await response.text();
    expect(response.ok).toBe(true);
    for (const privateValue of [snapshot.customer,snapshot.reference,snapshot.phone,snapshot.notes,snapshot.email,snapshot.id]) expect(output.includes(privateValue)).toBe(false);
  }
  expect((await delivery('returned')).status).toBe(200);
  expect((await action('release',firstWallet,{recovered:true})).status).toBe(409);
  expect((await action('release',otherWallet,{recovered:false})).status).toBe(400);
  expect((await action('regenerate-pin',otherWallet,{confirm:true})).status).toBe(409);
  const [release,activation] = await Promise.all([action('release',otherWallet,{recovered:true}),api.submit(otherWallet,owner,independent.pin)]);
  expect([release.status,activation.status]).toEqual([200,409]);
  expect(await db.read('activationSecrets',otherWallet)).toBeNull();
  expect((await db.read('wallets',otherWallet))?.orderId).toBeNull();
  expect((await db.read('wallets',firstWallet))?.ownerUid).toBe(owner);
  path = root+'/'+(path.endsWith(second.id)?id:second.id);
  const released = await db.read('wallets',otherWallet);
  expect((await action('link',otherWallet,{pinVersion:released!.pinVersion})).status).toBe(200);
  expect((await action('link',firstWallet,{pinVersion:current.pinVersion})).status).toBe(409);
  expect((await delivery('cancelled')).status).toBe(200);
  expect((await action('generate-pin',otherWallet)).status).toBe(409);
  expect((await detail()).wallets[0]?.state).toBe('cancelled');
  expect((await counts()).awaitingDelivery).toBe(initial.awaitingDelivery);
});

test('Bilingual mobile order journey previews a local QR, prepares drafts and explicitly confirms sending', async ({page,request}) => {
  test.setTimeout(90_000);
  const email = randomUUID()+'@example.test';
  const created = await request.post(identity+'/accounts:signUp?key=demo-api-key',{data:{email,password,returnSecureToken:true}});
  const {localId,idToken} = await created.json();
  await request.post(identity+'/accounts:sendOobCode?key=demo-api-key',{data:{requestType:'VERIFY_EMAIL',idToken}});
  await request.post(identity+'/accounts:update?key=demo-api-key',{data:{oobCode:await actionCode(request,email,'VERIFY_EMAIL')}});
  await emulatorAdmin(localId);
  const db = emulatorDb();
  const wallet = await activationWallet(db,false);
  const api = activationApi(db);
  await page.route('**/api/**',async route => {
    const incoming = route.request();
    const url = new URL(incoming.url());
    const token = (await incoming.allHeaders()).authorization?.replace(/^Bearer /,'');
    const claims = token ? decodeJwt(token) : null;
    const uid = claims?.aud === 'demo-savi' && claims.sub === localId && claims.email_verified === true ? localId : null;
    const response = await api.call(url.pathname+url.search,uid,incoming.method(),incoming.postDataJSON() ?? undefined);
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  await page.setViewportSize({width:320,height:740});
  await page.goto('/admin/orders');
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password).fill(password);
  await page.getByRole('button',{name:en.common.signIn}).click();
  await page.getByRole('button',{name:en.orders.create}).click();
  await page.getByLabel(en.orders.reference).fill('Fixture-'+randomUUID().slice(0,8));
  await page.getByLabel(en.orders.customer,{exact:true}).fill('Order Demo Fixture');
  await page.getByLabel(en.dashboard.fields.phone,{exact:true}).fill('٠١١١٢٣٤٥٦٧٨');
  await page.getByLabel(en.orders.email,{exact:true}).fill('draft+fixture@example.test');
  await page.getByRole('button',{name:en.dashboard.save}).click();
  await expect(page.getByRole('heading',{name:en.orders.purchase})).toBeVisible();
  const orderPath = new URL(page.url()).pathname;
  const orderReference = (await page.getByRole('heading', { level: 1 }).textContent())!;
  await page.getByRole('link', { name: en.orders.link, exact: true }).click();
  await expect(page.locator('#link-wallet')).toBeFocused();
  const walletSelector = page.getByRole('combobox', { name: en.orders.availableWallets });
  await expect(walletSelector.locator('option[value="' + wallet + '"]')).toHaveCount(1);
  await walletSelector.selectOption(wallet);
  await expect(page.getByLabel(en.orders.lookup)).toHaveValue(wallet);
  await expect(page.getByRole('img', { name: en.admin.qrAlt })).toBeVisible();
  await page.getByLabel(en.orders.lookup).fill('');

  const url = new URL('/c/'+wallet,page.url()).href;
  const qr = await (await import('qrcode')).default.toDataURL(url,{width:320});
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{throw new Error('fixture camera denied');}});
  });
  await page.getByRole('button',{name:en.orders.scan}).click();
  await expect(page.getByText(en.orders.cameraUnavailable)).toBeVisible();
  await page.getByLabel(en.orders.lookup).fill(url);
  await page.getByRole('button',{name:en.admin.previewQr}).click();
  await expect(page.getByRole('img',{name:en.admin.qrAlt})).toBeVisible();
  await page.getByLabel(en.orders.lookup).fill('');
  await page.evaluate(imageData => {
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
      const image = new Image(); image.src=imageData; await image.decode();
      const canvas=document.createElement('canvas'); canvas.width=canvas.height=320;
      const stream=canvas.captureStream(5); canvas.getContext('2d')!.drawImage(image,0,0);
      return stream;
    }});
  },qr);
  await page.getByRole('button',{name:en.orders.scan}).click();
  await expect(page.getByLabel(en.orders.lookup)).toHaveValue(url);
  await page.getByRole('button',{name:en.orders.confirmLink}).click();
  await expect(page.getByText(en.orders.states.awaitingDelivery,{exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:en.orders.delivery,exact:true}).selectOption('delivered');
  await page.getByRole('button',{name:en.orders.updateDelivery}).click();
  await page.getByRole('button',{name:en.admin.issuePin}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // Inspect draft structure locally. No platform request, plaintext log or screenshot.
  await page.evaluate(() => {
    window.open = raw => {
      const url=new URL(String(raw));
      const pin=document.querySelector('.admin-pin')?.textContent ?? '';
      const msg=url.searchParams.get(url.protocol==='mailto:'?'body':'text') ?? '';
      const valid=/^\d{8}$/.test(pin) && msg.includes(pin) && msg.includes('Order Demo Fixture')
        && (url.protocol==='mailto:' ? decodeURIComponent(url.pathname)==='draft+fixture@example.test' && !!url.searchParams.get('subject')
        : url.origin==='https://wa.me' && url.pathname==='/201112345678');
      document.documentElement.dataset.draft=valid?url.protocol:'invalid';
      return null;
    };
  });
  await dialog.getByRole('button',{name:en.orders.whatsapp}).click();
  expect(await page.locator('html').getAttribute('data-draft')).toBe('https:');
  await dialog.getByRole('button',{name:en.orders.sendEmail}).click();
  expect(await page.locator('html').getAttribute('data-draft')).toBe('mailto:');
  expect((await db.read('wallets',wallet))?.sentChannel).toBeNull();
  await dialog.getByRole('button',{name:en.orders.confirmSent}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(en.orders.states.sent,{exact:true})).toBeVisible();
  await page.goto(orderPath);
  await expect(page.getByText(en.orders.states.sent,{exact:true})).toBeVisible();
  await expect(page.locator('.admin-pin')).toHaveCount(0);
  const screenshot = async (name: string, fullPage = false) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({path:'test-results/ux/admin-'+name+'.png',fullPage,
      style:'.firebase-emulator-warning { display: none !important; }'});
  };
  await screenshot('mobile-order', true);
  for (const [locale,dir] of [['en','ltr'],['ar','rtl']] as const) {
    await page.getByRole('combobox',{name:en.common.language}).or(page.getByRole('combobox',{name:ar.common.language})).selectOption(locale);
    await expect(page.locator('html')).toHaveAttribute('dir',dir);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:'test-results/ux/orders-'+locale+'.png',fullPage:true,style:'.firebase-emulator-warning { position: static !important; }'});
  }
  await page.setViewportSize({width:1366,height:768});
  await page.goto('/admin/orders');
  await expect(page.getByRole('link',{name:orderReference,exact:true})).toBeVisible();
  expect(await page.locator('.admin-nav').evaluate(el => Math.round(el.getBoundingClientRect().right))).toBe(1366);
  await screenshot('ar-rtl');
  await page.getByRole('combobox',{name:ar.common.language}).selectOption('en');
  await screenshot('orders');

  await page.goto('/admin/orders?action=link');
  await expect(page.getByText(en.orders.chooseToLink)).toBeVisible();
  await page.getByRole('link',{name:orderReference,exact:true}).click();
  await expect(page).toHaveURL(orderPath+'#link-wallet');
  await expect(page.locator('#link-wallet')).toBeFocused();

  await page.goto(orderPath);
  await expect(page.getByRole('heading',{name:en.orders.purchase})).toBeVisible();
  await page.setViewportSize({width:1440,height:900});
  await screenshot('order-detail');

  await page.goto('/admin/activation?state=sent');
  const orderLink = page.getByRole('link',{name:orderReference,exact:true});
  await expect(orderLink).toBeVisible();
  await expect(page.getByRole('link',{name:en.orders.queue.sent,exact:true})).toHaveAttribute('aria-current','page');
  await screenshot('activation');
  await orderLink.click();
  await expect(page.getByRole('link',{name:en.admin.activation,exact:true}).last()).toHaveAttribute('href','/admin/activation?state=sent');

  await page.goto('/admin');
  await expect(page.getByRole('heading',{name:en.admin.attention})).toBeVisible();
  await expect(page.getByRole('link',{name:en.admin.metrics.total,exact:false}).first().locator('strong')).toHaveText(/\d/);
  for (const [width, height] of [[1280,720],[1366,768],[1440,900],[1920,1080]]) {
    await page.setViewportSize({width:width!,height:height!});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({width:1440,height:900});
  await expect(page.locator('.admin-table tbody tr').first()).toBeVisible();
  await screenshot('overview');

  await page.goto('/admin/wallets');
  await expect(page.getByRole('table')).toBeVisible();
  expect(await page.locator('.admin-table-scroll').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await screenshot('wallets');
  await page.goto('/admin/generate');
  await expect(page.getByRole('radio',{name:en.admin.singleWallet})).toBeChecked();
  await expect(page.getByLabel(en.admin.quantity)).toHaveCount(0);
  await page.getByRole('button',{name:en.admin.generate,exact:true}).click();
  await expect(page.getByRole('img',{name:en.admin.qrAlt})).toBeVisible();
  await expect(page.getByRole('button',{name:en.admin.export.png,exact:true})).toBeEnabled();
  await screenshot('qr-generator');
});

test('Order search combines delivery and activation filters and continues at an exclusive cursor', async () => {
  const db=emulatorDb();
  const admin=generateWalletId();
  await emulatorAdmin(admin);
  const {call}=activationApi(db);
  const root='/api/admin/orders';
  const customer='Cursor '+generateWalletId();
  const created=new Set<string>();
  for (let index=0; index<21; index++) {
    const response=await call(root,admin,'POST',{reference:customer+'-'+index,customer,phone:'01012345678'});
    expect(response.status).toBe(200);
    created.add((await response.json()).data.id);
  }
  const find=async (cursor?:string) => {
    const response=await call(root+'/search',admin,'POST',{search:customer,delivery:'preparing',state:'awaitingDelivery',cursor});
    expect(response.ok).toBe(true);
    return (await response.json()).data as {orders:{id:string}[];nextCursor:string|null};
  };
  const start=await find();
  expect(start.orders).toHaveLength(20);
  const last=await find(start.nextCursor!);
  expect(last.orders).toHaveLength(1);
  expect(last.nextCursor).toBeNull();
  expect(new Set([...start.orders,...last.orders].map(o=>o.id))).toEqual(created);
});

test('EasyOrders intake authenticates before access and persists concurrent deliveries exactly once', async () => {
  const db = emulatorDb();
  const api = createApi(undefined, () => db);
  const store = randomUUID();
  const external = randomUUID();
  const secret = randomUUID();
  const env = { EASYORDERS_STORE_ID: store, EASYORDERS_WEBHOOK_SECRET: secret };
  const payload = { id: external, store_id: store, updated_at: '2026-01-01T00:00:00.123456Z',
    status: 'pending', full_name: 'Emulator Fixture', cart_items: [{ product_id: randomUUID(), quantity: 2 }] };
  const deliver = (body: object, credential: string = secret) => api(new Request('https://example.test/api/webhooks/easyorders', {
    method: 'POST', headers: { 'Content-Type': 'application/json', secret: credential }, body: JSON.stringify(body),
  }), env);
  expect((await deliver(payload, 'wrong')).status).toBe(403);
  expect((await deliver({ ...payload, store_id: randomUUID() })).status).toBe(403);
  const responses = await Promise.all([deliver(payload), deliver(payload)]);
  expect(responses.map(r => r.status)).toEqual([200, 200]);
  const { digest } = await import('../worker/src/orderState');
  const id = await digest(JSON.stringify(['easyorders', store, external]));
  expect(await db.read('orders', id)).toMatchObject({ version: 1, walletIds: [], easyOrders: { status: 'pending' } });
  expect((await deliver({ ...payload, updated_at: '2026-01-01T00:00:00.123457Z', status: 'paid' })).status).toBe(200);
  expect((await deliver({ ...payload, updated_at: '2026-01-01T00:00:00.123455Z' })).status).toBe(200);
  expect(await db.read('orders', id)).toMatchObject({ version: 2, walletIds: [], easyOrders: { status: 'paid' } });
  expect((await deliver({ event_type: 'order-status-update', order_id: external, old_status: 'pending', new_status: 'paid' })).status).toBe(503);
  const notification = new Request('https://example.test/api/webhooks/easyorders', {
    method: 'POST', headers: { 'Content-Type': 'application/json', secret },
    body: JSON.stringify({ event_type: 'order-status-update', order_id: external, old_status: 'paid', new_status: 'processing' }),
  });
  const originalFetch = globalThis.fetch;
  const apiKey = randomUUID();
  globalThis.fetch = (input, options) => {
    if (String(input) !== 'https://api.easy-orders.net/api/v1/external-apps/orders/' + external) return originalFetch(input, options);
    expect(new Headers(options?.headers).get('Api-Key')).toBe(apiKey);
    return Promise.resolve(Response.json({ ...payload, updated_at: '2026-01-02T00:00:00Z', status: 'delivered' }));
  };
  try {
    expect((await api(notification, { ...env, EASYORDERS_READ_API_KEY: apiKey })).status).toBe(200);
    expect(await db.read('orders', id)).toMatchObject({ version: 3, delivery: 'preparing', easyOrders: { status: 'delivered' } });
  } finally { globalThis.fetch = originalFetch; }
});

test('imported assignment preserves an issued credential and rejects a competing order', async () => {
  const db = emulatorDb();
  const { assignImportedWallet } = await import('../worker/src/importedAssignment');
  const { pinDelivery } = await import('../worker/src/security/pinDelivery');
  const { issueWalletPin } = await import('../worker/src/wallets');
  const { digest, emptyCounts } = await import('../worker/src/orderState');
  const walletId = generateWalletId();
  const secret = '12'.repeat(32);
  const key = '34'.repeat(32);
  await db.create({ collection: 'wallets', id: walletId, data: {
    publicId: walletId, ownerUid: null, lifecycleStatus: 'unactivated', isEnabled: true,
    mode: 'personal', batchId: null, activatedAt: null, pinStatus: 'notIssued', pinVersion: 0,
  }, serverTimes: ['createdAt', 'updatedAt'] });
  const issued = await issueWalletPin(db, walletId, null, secret, undefined, key);
  const ids = await Promise.all([digest(randomUUID()), digest(randomUUID())]);
  for (const id of ids) await db.create({ collection: 'orders', id, data: {
    id, reference: id, customer: 'Emulator Fixture', phone: '+201000000000', email: '', notes: '',
    delivery: 'preparing', walletIds: [], version: 1, createdBy: 'fixture', updatedBy: 'fixture',
    counts: emptyCounts(), filterKeys: [],
    easyOrders: { storeId: randomUUID(), externalId: randomUUID(), status: 'confirmed', revision: '',
      orderedAt: '', alternatePhone: '', governorate: '', city: '', address: '', total: null, shipping: null,
      payment: 'cod', items: [{ lineId: 'fixture', productId: 'fixture', variantId: '', sku: '', name: 'Fixture', variant: '', quantity: 1 }] },
  }, serverTimes: ['createdAt', 'updatedAt'] });
  const results = await Promise.allSettled(ids.map(id => assignImportedWallet(db, id!,
    { version: 1, walletId, pinVersion: issued.pinVersion }, 'fixture', secret, key)));
  expect(results.map(result => result.status === 'fulfilled' ? 'fulfilled' : String(result.reason?.code ?? result.reason?.message))).toContain('fulfilled');
  const wallet = await db.read('wallets', walletId);
  expect(wallet).toMatchObject({ pinVersion: issued.pinVersion, ownerUid: null, lifecycleStatus: 'unactivated' });
  const encrypted = await db.read('activationDeliveries', walletId);
  expect(await (await pinDelivery(key)).decrypt(walletId, issued.pinVersion, encrypted!)).toBe(issued.pin);
});

test('customer duplicate detection serializes similar orders into review', async () => {
  const db = emulatorDb();
  const api = createApi(undefined, () => db);
  const store = randomUUID();
  const secret = randomUUID();
  const product = randomUUID();
  const env = { EASYORDERS_STORE_ID: store, EASYORDERS_WEBHOOK_SECRET: secret };
  const { digest } = await import('../worker/src/orderState');
  const ids = [randomUUID(), randomUUID()];
  const deliver = (externalId: string) => api(new Request('https://example.test/api/webhooks/easyorders', {
    method: 'POST', headers: { secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: externalId, store_id: store, created_at: '2026-01-01T10:00:00Z',
      updated_at: '2026-01-01T10:00:00Z', full_name: 'Emulator Fixture', phone: '01000000000',
      status: 'confirmed', address: 'Fixture address', cart_items: [{ product_id: product, quantity: 1 }] }),
  }), env);
  expect((await deliver(ids[0]!)).status).toBe(200);
  expect((await deliver(ids[1]!)).status).toBe(200);
  const first = await digest(JSON.stringify(['easyorders', store, ids[0]]));
  const second = await digest(JSON.stringify(['easyorders', store, ids[1]]));
  expect(await db.read('orders', first)).toMatchObject({ review: { pending: false } });
  expect(await db.read('orders', second)).toMatchObject({ review: { pending: true, related: [first] } });
  const { orderPath, orderRoute } = await import('../worker/src/orders');
  const route = '/api/admin/orders/' + second + '/review';
  await orderRoute(db, orderPath.exec(route)!, new Request('https://example.test' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 1, decision: 'approve' }),
  }), 'fixture-admin');
  expect(await db.read('orders', second)).toMatchObject({ review: { pending: false, decision: 'approve', decidedBy: 'fixture-admin' } });

});

test('imported release acceptance covers settings, mapping, legacy PINs, combined drafts and customer activation', async ({ page, request }) => {
  test.setTimeout(180_000);
  const { integrationDefaults } = await import('../shared/integration');
  const { digest } = await import('../worker/src/orderState');
  const db = emulatorDb();
  const email = randomUUID() + '@example.test';
  const account = await (await request.post(identity + '/accounts:signUp?key=demo-api-key', { data: { email, password, returnSecureToken: true } })).json();
  await request.post(identity + '/accounts:sendOobCode?key=demo-api-key', { data: { requestType: 'VERIFY_EMAIL', idToken: account.idToken } });
  await request.post(identity + '/accounts:update?key=demo-api-key', { data: { oobCode: await actionCode(request, email, 'VERIFY_EMAIL') } });
  await emulatorAdmin(account.localId);
  const env = { ...phase4Env, ACTIVATION_DELIVERY_KEY: '34'.repeat(32), EASYORDERS_STORE_ID: randomUUID(), EASYORDERS_WEBHOOK_SECRET: randomUUID() };
  const api = createApi(async token => ({ uid: token.split('.')[1]!, emailVerified: true, email: 'fixture@example.test', displayName: null }), () => db);
  const call = (path: string, body?: object, uid = account.localId, method = body ? 'POST' : 'GET') => api(new Request('https://example.test' + path, {
    method, headers: { Authorization: 'Bearer fixture.' + uid + '.token', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
  }), env);
  const settingsPath = '/api/admin/integrations/easyorders';
  expect((await call(settingsPath, undefined, 'ordinary-fixture')).status).toBe(403);
  const existing = (await (await call(settingsPath)).json()).data.settings;
  const product = randomUUID();
  const settings = { ...integrationDefaults, version: existing.version, walletProducts: product, duplicateMinutes: 120, addressHours: 2,
    messageEn: 'Hello {{customer}}\n{{wallets}}', messageAr: '{{customer}}\n{{wallets}}' };
  expect((await call(settingsPath, { ...settings, duplicateMinutes: 1441 }, account.localId, 'PATCH')).status).toBe(400);
  expect((await call(settingsPath, settings, account.localId, 'PATCH')).status).toBe(200);
  expect((await call(settingsPath, settings, account.localId, 'PATCH')).status).toBe(409);
  const external = randomUUID();
  const body = { id: external, store_id: env.EASYORDERS_STORE_ID, created_at: '2026-01-05T10:00:00Z', updated_at: '2026-01-05T10:00:00Z',
    full_name: 'Disposable Acceptance Fixture', phone: '01000000000', status: 'confirmed', address: 'Test only',
    cart_items: [{ product_id: product, quantity: 2, product: { name: 'Fixture wallet' } }, { product_id: randomUUID(), quantity: 5 }] };
  const webhook = (payload: object) => api(new Request('https://example.test/api/webhooks/easyorders', {
    method: 'POST', headers: { secret: env.EASYORDERS_WEBHOOK_SECRET, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  }), env);
  try {
    expect((await webhook(body)).status).toBe(200);
    expect((await webhook(body)).status).toBe(200);
    const id = await digest(JSON.stringify(['easyorders', env.EASYORDERS_STORE_ID, external]));
    const path = '/api/admin/orders/' + id;
    expect(await db.read('orders', id)).toMatchObject({ version: 1, walletIds: [], easyOrders: { items: [{ walletRequired: true }, { walletRequired: false }] } });
    const similar = randomUUID();
    expect((await webhook({ ...body, id: similar, created_at: '2026-01-05T11:00:00Z', address: 'Different test address' })).status).toBe(200);
    const reviewId = await digest(JSON.stringify(['easyorders', env.EASYORDERS_STORE_ID, similar]));
    expect(await db.read('orders', reviewId)).toMatchObject({ review: { pending: true, related: [id] } });
    const legacy = await activationWallet(db);
    const reissued = await activationWallet(db);
    expect((await call('/api/admin/orders/' + reviewId + '/assign-imported', { version: 1, walletId: legacy, pinVersion: 1, originalPin: activationFixturePin })).status).toBe(409);
    expect((await call('/api/admin/orders/' + reviewId + '/review', { version: 1, decision: 'approve' })).status).toBe(200);
    expect((await call(path + '/assign-imported', { version: 1, walletId: legacy, pinVersion: 1, originalPin: wrongActivationPin })).status).toBe(422);
    await page.route('**/api/**', async route => {
      const incoming = route.request();
      const url = new URL(incoming.url());
      const token = (await incoming.allHeaders()).authorization?.replace(/^Bearer /, '');
      const claims = token ? decodeJwt(token) : null;
      const uid = claims?.aud === 'demo-savi' && claims.sub === account.localId && claims.email_verified ? account.localId : 'ordinary-fixture';
      const response = await call(url.pathname + url.search, incoming.postDataJSON() ?? undefined, uid, incoming.method());
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
    });
    await page.goto('/admin/orders/' + id);
    await page.getByLabel(en.auth.email).fill(email);
    await page.getByLabel(en.auth.password).fill(password);
    await page.getByRole('button', { name: en.common.signIn }).click();
    await expect(page.getByRole('heading', { name: external, exact: true })).toBeVisible();
    await page.evaluate(() => { (window as unknown as { drafts: string[] }).drafts = []; window.open = url => { (window as unknown as { drafts: string[] }).drafts.push(String(url)); return null; }; });
    await page.getByLabel(en.orders.lookup).fill(legacy);
    await page.locator('#link-wallet').getByRole('button', { name: en.admin.previewQr }).click();
    await page.locator('#link-wallet summary').click();
    await page.getByLabel(en.orders.originalPin).fill(activationFixturePin);
    const linkResponse = page.waitForResponse(response => response.url().endsWith('/assign-imported'), { timeout: 15000 });
    await page.getByRole('button', { name: en.orders.linkOnly, exact: true }).click();
    expect((await linkResponse).status()).toBe(200);
    await expect.poll(async () => (await db.read('orders', id))?.walletIds.length).toBe(1);
    expect(await page.evaluate(() => (window as unknown as { drafts: string[] }).drafts.length)).toBe(0);
    await expect(page.getByLabel(en.orders.lookup)).toHaveValue('');
    await page.getByLabel(en.orders.lookup).fill(reissued);
    await page.locator('#link-wallet').getByRole('button', { name: en.admin.previewQr }).click();
    await page.locator('#link-wallet summary').click();
    await page.getByLabel(en.orders.confirmReissue).check();
    await page.getByRole('button', { name: en.orders.linkWhatsApp, exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { drafts: string[] }).drafts.length)).toBe(1);
    const order = (await db.read('orders', id))!;
    const prepared = (await (await call(path + '/prepare-delivery', { version: order.version })).json()).data;
    expect(prepared.pins).toHaveLength(2);
    const original = prepared.pins.find((pin: { walletId: string }) => pin.walletId === legacy);
    const replacement = prepared.pins.find((pin: { walletId: string }) => pin.walletId === reissued);
    expect(original.pin === activationFixturePin).toBe(true);
    expect(replacement.pin !== activationFixturePin).toBe(true);
    const draft = await page.evaluate(() => (window as unknown as { drafts: string[] }).drafts[0]!);
    const url = new URL(draft);
    expect(url.origin).toBe('https://wa.me');
    expect(url.pathname).toBe('/201000000000');
    expect(prepared.pins.every((pin: { walletId: string; pin: string }) => url.searchParams.get('text')!.includes(pin.walletId + '\n' + pin.pin))).toBe(true);
    expect(url.searchParams.get('text')!.startsWith('Hello Disposable')).toBe(true);
    // Simulated blocked popup retains a retry without repeating assignment.
    await page.getByRole('dialog').getByRole('button', { name: en.orders.whatsapp, exact: true }).click();
    expect((await db.read('orders', id))?.walletIds).toEqual([legacy, reissued]);
    const customer = randomUUID();
    expect((await call('/api/cards/' + legacy + '/activate', { pin: original.pin }, customer)).status).toBe(200);
    expect((await db.read('wallets', legacy))?.ownerUid).toBe(customer);
    expect((await call(path + '/prepare-delivery', { version: (await db.read('orders', id))!.version })).status).toBe(409);
    // A cancelled order requires confirmed physical recovery and cannot release owned wallets.
    expect((await webhook({ ...body, status: 'canceled', updated_at: '2026-01-05T12:00:00Z' })).status).toBe(200);
    const version = (await db.read('orders', id))!.version;
    expect((await call(path + '/release', { version, walletId: legacy, pinVersion: 1, recovered: true })).status).toBe(409);
    expect((await call(path + '/release', { version, walletId: reissued, pinVersion: replacement.pinVersion, recovered: true })).status).toBe(200);
    expect(await db.read('wallets', reissued)).toMatchObject({ orderId: null, pinStatus: 'notIssued', ownerUid: null });
    expect(await db.read('wallets', legacy)).toMatchObject({ ownerUid: customer, lifecycleStatus: 'activated', publicId: legacy });
    const previous = (await (await call(settingsPath)).json()).data.settings;
    expect((await call(settingsPath, { ...previous, messageEn: '' }, account.localId, 'PATCH')).status).toBe(200);
    // Reassign the recovered physical wallet to a single-wallet order with explicit reissue.
    const singleExternal = randomUUID();
    expect((await webhook({ ...body, id: singleExternal, cart_items: [{ product_id: product, quantity: 1 }] })).status).toBe(200);
    const singleId = await digest(JSON.stringify(['easyorders', env.EASYORDERS_STORE_ID, singleExternal]));
    await page.goto('/admin/orders/' + singleId);
    await page.getByLabel(en.orders.lookup).fill(reissued);
    await page.locator('#link-wallet').getByRole('button', { name: en.admin.previewQr }).click();
    // Released wallet has no verifier and receives a new code during assignment.
    await page.evaluate(() => { (window as unknown as { drafts: string[] }).drafts = []; window.open = url => { (window as unknown as { drafts: string[] }).drafts.push(String(url)); return null; }; });
    await page.getByRole('button', { name: en.orders.linkWhatsApp, exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const single = (await (await call('/api/admin/orders/' + singleId + '/prepare-delivery', { version: (await db.read('orders', singleId))!.version })).json()).data;
    expect(single.pins).toHaveLength(1);
    const singleDraft = await page.evaluate(() => (window as unknown as { drafts: string[] }).drafts[0]!);
    expect(new URL(singleDraft).searchParams.get('text') === en.orders.officialActivation.replace('{{activation_code}}', single.pins[0].pin)).toBe(true);
    expect((await db.read('wallets', reissued))?.pinVersion).toBe(replacement.pinVersion + 2);
    expect((await call('/api/cards/' + reissued + '/activate', { pin: single.pins[0].pin }, customer)).status).toBe(200);
    expect((await (await call('/api/admin/orders/' + singleId)).json()).data.wallets[0].state).toBe('activated');
    await page.goto('/admin/settings');
    await expect(page.getByRole('heading', { name: en.integration.title })).toBeVisible();
    await page.getByLabel(en.integration.minutes).fill('90');
    const saved = page.waitForResponse(response => response.url().endsWith(settingsPath) && response.request().method() === 'PATCH');
    await page.getByRole('button', { name: en.integration.save }).click();
    expect((await saved).status()).toBe(200);
    await page.setViewportSize({ width: 320, height: 800 });
    await page.getByRole('combobox', { name: en.common.language }).selectOption('ar');
    await expect(page.getByRole('heading', { name: ar.integration.title })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const status = (await (await call(settingsPath)).json()).data;
    expect(status.events.some((event: { outcome: string }) => event.outcome === 'accepted')).toBe(true);
    expect(JSON.stringify(status).includes(env.EASYORDERS_WEBHOOK_SECRET)).toBe(false);
  } finally {
    const current = (await (await call(settingsPath)).json()).data.settings;
    await call(settingsPath, { ...integrationDefaults, version: current.version }, account.localId, 'PATCH');
  }
});
