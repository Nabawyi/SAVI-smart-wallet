import { expect, test } from '@playwright/test';
import { X509Certificate } from 'node:crypto';
import { rootCertificates } from 'node:tls';
import { createLocalJWKSet, exportJWK, exportPKCS8, generateKeyPair, SignJWT } from 'jose';
import { createApi } from '../worker/src/index';
import { authDestination, nextQuery } from '../src/auth/navigation';
import { normalizeContactEmail, normalizeProfilePhone, normalizeSocialUrl } from '../shared/profile';
import { BackendUnavailable, fetchUpstream } from '../worker/src/backendDiagnostics';
import { requireWalletOwner } from '../worker/src/authorization';
import { createFirestore } from '../worker/src/firebase/client';
import { firebaseSigningKeys, verifyFirebaseToken } from '../worker/src/firebase/token';
import { firestoreTokenProvider } from '../worker/src/firebase/serviceAccount';
import { createPinSecurity, generatePin, generateWalletId, invalidatePin } from '../worker/src/security/pins';
import { pinFailureWrites, pinLimitKeys } from '../worker/src/security/rateLimits';
import { boundedInteger, emailAddress, exactObject, phoneNumber, readJson, socialLinks, walletIdentifier, walletMode, websiteUrl } from '../worker/src/validation';

const project = 'demo-savi';
const env = { FIREBASE_PROJECT_ID: project };
const get = (path: string, token?: string) => new Request(`http://localhost${path}`, {
  headers: token ? { Authorization: `Bearer ${token}` } : {},
});

test('API authenticates the signed identity and checks the restricted admin document', async () => {
  const pair = await generateKeyPair('RS256');
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'test-key' }] });
  const verify = (token: string, id: string) => verifyFirebaseToken(token, id, keys);
  const fixture = async (uid: string, verified: boolean) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ auth_time: now - 1, email: 'fixture@example.test', email_verified: verified,
      name: 'Fixture', administrator: true, internal: 'private-fixture' })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setSubject(uid).setAudience(project).setIssuer(`https://securetoken.google.com/${project}`)
      .setIssuedAt(now).setExpirationTime(now + 300).sign(pair.privateKey);
  };
  const db = createFirestore(project, async () => 'fixture', async (url) => {
    expect(String(url)).toMatch(/\/documents\/admins\/(ordinary|founder)$/);
    return String(url).endsWith('/founder')
      ? Response.json({ fields: { uid: { stringValue: 'founder' }, internal: { stringValue: 'private-fixture' } } })
      : Response.json({}, { status: 404 });
  });
  const route = createApi(verify, () => db);
  expect((await route(get('/api/me'), env)).status).toBe(401);
  expect((await route(get('/api/me', 'malformed'), env)).status).toBe(401);
  const unverified = await fixture('founder', false);
  expect((await route(get('/api/admin/health', unverified), env)).status).toBe(403);
  const activation = `/api/wallets/${generateWalletId()}/activation`;
  expect((await route(get(activation), env)).status).toBe(401);
  expect((await route(get(activation, 'abc.def.ghi'), env)).status).toBe(401);
  expect((await route(get(activation, unverified), env)).status).toBe(403);
  const ordinary = await fixture('ordinary', true);
  expect((await route(get('/api/me/profile'), env)).status).toBe(401);
  expect((await route(get('/api/me/profile', 'abc.def.ghi'), env)).status).toBe(401);
  expect((await route(get('/api/me/profile', unverified), env)).status).toBe(403);
  expect((await route(get('/api/me/profile?uid=founder', ordinary), env)).status).toBe(400);
  const mode = (token?: string) => new Request(`http://localhost/api/me/wallets/${generateWalletId()}/mode`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ mode: 'lost' }),
  });
  expect((await route(mode(), env)).status).toBe(401);
  expect((await route(mode('abc.def.ghi'), env)).status).toBe(401);
  expect((await route(mode(unverified), env)).status).toBe(403);
  expect((await route(get('/api/admin/health?uid=founder', ordinary), env)).status).toBe(403);
  const me = await route(get('/api/me?uid=founder', ordinary), env);
  expect(me.status).toBe(200);
  expect(me.headers.get('Cache-Control')).toBe('no-store');
  expect(me.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(me.headers.has('Access-Control-Allow-Origin')).toBe(false);
  expect(await me.json()).toEqual({ success: true, data: {
    uid: 'ordinary', email: 'fixture@example.test', emailVerified: true, displayName: 'Fixture', isAdmin: false,
  } });
  const founder = await fixture('founder', true);
  expect(await (await route(get('/api/me', founder), env)).json()).toMatchObject({ data: { isAdmin: true } });
  expect(await (await route(get('/api/admin/health', founder), env)).json()).toEqual({
    success: true, data: { status: 'ok', firestore: 'reachable' },
  });
  expect((await createApi(verify)(get('/api/me', founder), env)).status).toBe(503);
  const broken = createApi(verify, () => { throw new Error('private-fixture'); });
  const error = await broken(get('/api/me', founder), env);
  expect(error.status).toBe(500);
  expect(await error.text()).not.toContain('private-fixture');
});

test('signing certificate cache follows max-age, Age and rotation', async () => {
  let now = 1_000;
  let requests = 0;
  const cert = rootCertificates.find((pem) => new X509Certificate(pem).publicKey.asymmetricKeyType === 'rsa')!;
  const keys = firebaseSigningKeys(async (input, options) => {
    expect(String(input)).toContain('/metadata/x509/securetoken');
    expect(options?.redirect).toBe('manual');
    requests += 1;
    return Response.json(requests === 1 ? { old: cert } : { rotated: cert }, {
      headers: { 'Cache-Control': 'public, max-age=120', Age: '30' },
    });
  }, () => now);
  const getKey = (kid: string) => keys({ kid, alg: 'RS256' }, { payload: '', protected: '', signature: '' });
  await getKey('old');
  now += 20_000;
  await getKey('old');
  await expect(getKey('unknown')).rejects.toThrow();
  expect(requests).toBe(1);
  now += 11_000;
  await getKey('rotated');
  expect(requests).toBe(2);
  now += 91_000;
  await getKey('rotated');
  expect(requests).toBe(3);
});

test('backend rejects upstream redirects and logs only allowlisted diagnostics', async () => {
  let requests = 0;
  await expect(fetchUpstream('oauth_token', async (_url, options) => {
    requests += 1;
    expect(options?.redirect).toBe('manual');
    return new Response(null, { status: 307, headers: { Location: 'https://example.test/private-fixture' } });
  }, 'https://oauth2.googleapis.com/token', { method: 'POST' })).rejects.toMatchObject({
    diagnostic: { operation: 'oauth_token', code: 'UNEXPECTED_REDIRECT', upstreamStatus: 307 },
  });
  expect(requests).toBe(1);

  const route = createApi(async () => { throw new BackendUnavailable('firebase_certificates', 'UPSTREAM_HTTP_ERROR', 503, 'private-fixture'); });
  const original = console.warn;
  const logs: unknown[][] = [];
  console.warn = (...args: unknown[]) => logs.push(args);
  try {
    const response = await route(get('/api/admin/health', 'abc.def.ghi'), env);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      success: false, error: { code: 'UNAVAILABLE', message: 'Required service temporarily unavailable' },
    });
    const claim = await route(new Request(`http://localhost/api/cards/${generateWalletId()}/activate`, {
      method: 'POST', headers: { Authorization: 'Bearer abc.def.ghi', 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '00000007' }),
    }), env);
    expect(await claim.json()).toEqual({
      success: false, error: { code: 'UNAVAILABLE', message: 'Required service temporarily unavailable' },
    });
  } finally {
    console.warn = original;
  }
  expect(logs).toEqual(['/api/admin/health', '/api/cards/:id/activate'].map((endpoint) => ['savi.backend_unavailable', {
    endpoint, operation: 'firebase_certificates', code: 'UPSTREAM_HTTP_ERROR', upstreamStatus: 503,
  }]));
});

test('activation continuation accepts an exact internal wallet path', () => {
  const path = `/activate/${generateWalletId()}`;
  expect(authDestination(path)).toBe(path);
  expect(new URLSearchParams(nextQuery(path)).get('next')).toBe(path);
  for (const input of [`https://example.test${path}`, `//example.test${path}`, `${path}?pin=00000007`, `${path}/../admin`, `${path}#anything`]) {
    expect(authDestination(input)).toBe('/dashboard');
    expect(nextQuery(input)).toBe('');
  }
});

test('dashboard continuations and profile contact normalizers handle local routes and international input', () => {
  const details = `/dashboard/wallets/${generateWalletId()}`;
  for (const path of [details, '/dashboard/wallets', '/dashboard/profile', '/dashboard/recovery', '/dashboard/preview', '/dashboard/settings']) {
    expect(authDestination(path)).toBe(path);
    expect(new URLSearchParams(nextQuery(path)).get('next')).toBe(path);
  }
  for (const path of ['/dashboard//settings', '/dashboard/wallets/%2f', details + '?uid=other', 'https://example.test/dashboard/profile']) {
    expect(authDestination(path)).toBe('/dashboard');
  }
  expect(normalizeContactEmail('owner+business@example.test')).toBe('owner+business@example.test');
  expect(normalizeContactEmail('صاحب@مثال.اختبار')).toBe('صاحب@مثال.اختبار');
  expect(normalizeContactEmail('owner..name@example.test')).toBeNull();
  expect(normalizeContactEmail('owner@example.test?bcc=other')).toBeNull();
  expect(normalizeProfilePhone('+۲۰ (۱۰) ۰۰۰۰-۰۰۰۰')).toBe('+201000000000');
  expect(normalizeSocialUrl('https://www.facebook.com/%6c.php?u=https://example.test', 'facebook')).toBeNull();
  expect(normalizeSocialUrl('https://www.linkedin.com/in/fixture', 'linkedin')).toBe('https://www.linkedin.com/in/fixture');
});

test('OAuth tokens cache until shortly before expiry and can refresh after rejection', async () => {
  let now = 0;
  let calls = 0;
  const pair = await generateKeyPair('RS256', { extractable: true });
  const access = firestoreTokenProvider('fixture@example.test', await exportPKCS8(pair.privateKey), async () =>
    Response.json({ access_token: `fixture-${++calls}`, token_type: 'Bearer', expires_in: 3600 }), () => now);
  expect(await access()).toBe('fixture-1');
  expect(await access()).toBe('fixture-1');
  expect(await access('fixture-1')).toBe('fixture-2');
  now = 3_541_000;
  expect(await access()).toBe('fixture-3');
});

test('Firestore restricts document paths and retries conflicts as new transactions', async () => {
  let begins = 0;
  let commits = 0;
  const firestore = createFirestore(project, async () => 'fixture', async (url, request) => {
    expect(request?.redirect).toBe('manual');
    const path = new URL(String(url)).pathname;
    const body = request?.body ? JSON.parse(String(request.body)) : {};
    if (path.endsWith(':beginTransaction')) {
      begins++;
      if (begins === 2) expect(body.options.readWrite.retryTransaction).toBe('txn-1');
      return Response.json({ transaction: `txn-${begins}` });
    }
    if (path.endsWith(':commit')) {
      commits++;
      expect(body.writes[0].updateMask.fieldPaths).toEqual(['count']);
      expect(body.writes[0].currentDocument.exists).toBe(true);
      return commits === 1 ? Response.json({ error: { status: 'ABORTED', message: 'redact-this' } }, { status: 409 }) : Response.json({});
    }
    throw new Error('unexpected fixture request');
  });
  await expect(firestore.read('admins', '../bad')).rejects.toThrow('invalid_document_reference');
  await expect(firestore.create({ collection: 'admins', id: 'founder', data: { uid: 'founder' } })).rejects.toThrow('admin_writes_require_console');
  await expect(firestore.query('wallets', { field: 'ownerUid', value: 'fixture' }, 100)).rejects.toThrow('invalid_query');
  await expect(firestore.transact(async () => ({
    writes: [{ collection: 'rateLimits', kind: 'patch', id: 'fixture', data: { count: 2 } }],
    result: true,
  }))).resolves.toBe(true);
  expect(begins).toBe(2);
  expect(commits).toBe(2);
});

test('Firestore retries streamed transaction conflicts before trusting a batch read', async () => {
  const id = generateWalletId();
  let attempts = 0;
  let commits = 0;
  const db = createFirestore(project, async () => 'fixture', async (url, request) => {
    const path = new URL(String(url)).pathname;
    const body = JSON.parse(String(request?.body));
    if (path.endsWith(':beginTransaction')) {
      if (attempts > 0) expect(body.options.readWrite.retryTransaction).toBe(`attempt-${attempts}`);
      return Response.json({ transaction: `attempt-${++attempts}` });
    }
    if (path.endsWith(':batchGet')) {
      expect(body.transaction).toBe(`attempt-${attempts}`);
      const error = { error: { code: 409, status: 'ABORTED' } };
      const document = { found: { name: body.documents[0], fields: { publicId: { stringValue: id } } } };
      if (attempts === 1) return Response.json([error], { status: 409 });
      if (attempts === 2) return Response.json([document, error]);
      return Response.json([document]);
    }
    if (path.endsWith(':commit')) {
      commits++;
      expect(body.transaction).toBe('attempt-3');
      return Response.json({});
    }
    throw new Error('unexpected_fixture_request');
  });
  await expect(db.transact(async (read) => ({
    writes: [], result: (await read('wallets', id))?.publicId,
  }))).resolves.toBe(id);
  expect(attempts).toBe(3);
  expect(commits).toBe(1);
});

test('wallet ownership checks the authoritative record', async () => {
  const id = generateWalletId();
  const db = createFirestore(project, async () => 'fixture', async () => Response.json({ fields: {
    publicId: { stringValue: id }, ownerUid: { stringValue: 'owner' }, lifecycleStatus: { stringValue: 'activated' },
  } }));
  const user = { uid: 'other', email: null, emailVerified: false, displayName: null };
  await expect(requireWalletOwner(user, id, db)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(requireWalletOwner({ ...user, uid: 'owner' }, id, db)).resolves.toMatchObject({ ownerUid: 'owner' });
});

test('PINs retain leading zeros, reject biased samples and bind HMAC to a random wallet', async () => {
  const samples = [4_294_967_295, 7];
  expect(generatePin(() => samples.shift()!)).toBe('00000007');
  expect(samples).toHaveLength(0);
  const ids = Array.from({ length: 25 }, () => walletIdentifier(generateWalletId()));
  expect(new Set(ids).size).toBe(25);
  const [first, second] = ids as [string, string];
  const security = await createPinSecurity('ab'.repeat(32));
  const signature = await security.verifier(first, '00000007');
  expect(await security.matches(first, '00000007', signature)).toBe(true);
  expect(await security.matches(second, '00000007', signature)).toBe(false);
  expect(await security.matches(first, '00000008', signature)).toBe(false);
  expect(await security.matches(first, '00000007', invalidatePin().pinVerifier)).toBe(false);
});

test('persistent PIN limits scope wallet and account independently and expire', async () => {
  const id = generateWalletId();
  const keys = await pinLimitKeys(id, 'one');
  expect((await pinLimitKeys(id, 'two'))[0]).toBe(keys[0]);
  expect((await pinLimitKeys(generateWalletId(), 'one'))[1]).toBe(keys[1]);
  const now = Date.now();
  const start = new Date(now - 1000).toISOString();
  const failed = pinFailureWrites(keys, [{ count: 4, windowStartedAt: start }, { count: 9, windowStartedAt: start }], now);
  expect(failed.writes).toHaveLength(2);
  expect(failed.lockedUntil).toBe(now + 900_000);
  const stored = { count: 5, windowStartedAt: start, lockedUntil: new Date(failed.lockedUntil).toISOString() };
  expect(pinFailureWrites(keys, [stored, null], now + 1).writes).toHaveLength(0);
  expect(pinFailureWrites(keys, [stored, null], failed.lockedUntil).writes[0]?.data).toMatchObject({ count: 1 });
});

test('validation rejects large, malformed, extra-field and unsafe inputs', async () => {
  const json = (body: string, type = 'application/json') => new Request('http://localhost', {
    method: 'POST', body, headers: { 'Content-Type': type },
  });
  await expect(readJson(json('{"mode":"lost"}'))).resolves.toEqual({ mode: 'lost' });
  await expect(readJson(json('oops'))).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  await expect(readJson(json('{}', 'text/plain'))).rejects.toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE' });
  await expect(readJson(json('x'.repeat(16_385)))).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  expect(() => exactObject({ mode: 'lost', isAdmin: true }, ['mode'])).toThrow();
  expect(() => exactObject({}, ['mode'])).toThrow();
  for (const url of ['javascript:alert(1)', 'data:text/plain,fixture', 'https://user:pass@example.test/']) {
    expect(() => websiteUrl(url)).toThrow();
  }
  expect(() => socialLinks([{ label: 'fixture', url: 'data:text/plain,fixture' }])).toThrow();
  expect(() => walletMode('other')).toThrow();
  expect(() => emailAddress('not-an-email')).toThrow();
  expect(() => phoneNumber('123')).toThrow();
  expect(() => boundedInteger(51, 1, 50)).toThrow();
});

test('Egyptian mobile formats and international numbers normalize consistently', () => {
  for (const prefix of ['10', '11', '12', '15']) {
    const national = prefix + '12345678';
    for (const value of ['0' + national, national, '+20' + national, '0020' + national]) {
      expect(normalizeProfilePhone(value)).toBe('+20' + national);
    }
  }
  expect(normalizeProfilePhone('٠١٠ (١٢٣٤) ٥٦٧٨')).toBe('+201012345678');
  expect(normalizeProfilePhone('020 7946 0018', 'GB')).toBe('+442079460018');
  expect(normalizeProfilePhone('+12025550100')).toBe('+12025550100');
  for (const value of ['01312345678', '0101234', '010123456789', '+2001012345678', '+20201012345678', '+12001234567']) {
    expect(normalizeProfilePhone(value)).toBeNull();
  }
  expect(normalizeSocialUrl('@example', 'tiktok')).toBe('https://tiktok.com/@example');
  expect(normalizeSocialUrl('@fixture', 'facebook')).toBe('https://facebook.com/fixture');
  expect(normalizeSocialUrl('fixture', 'linkedin')).toBe('https://linkedin.com/in/fixture');
  expect(normalizeSocialUrl('https://wa.me/12025550104?text=example', 'whatsapp')).toBe('https://wa.me/12025550104');
  expect(normalizeSocialUrl('https://wa.me.example.test/12025550104', 'whatsapp')).toBeNull();
  expect(normalizeSocialUrl('https://example.test/person', 'x')).toBeNull();
  expect(normalizeSocialUrl('javascript:example', 'x')).toBeNull();
});

test('encrypted PIN delivery binds ciphertext to the wallet and credential version', async () => {
  const { pinDelivery } = await import('../worker/src/security/pinDelivery');
  const delivery = await pinDelivery('12'.repeat(32));
  const id = generateWalletId();
  const pin = generatePin();
  const record = await delivery.encrypt(id, 1, pin);
  expect(await delivery.decrypt(id, 1, record)).toBe(pin);
  expect((await delivery.encrypt(id, 1, pin)).nonce).not.toBe(record.nonce);
  await expect(delivery.decrypt(generateWalletId(), 1, record)).rejects.toThrow();
  await expect(delivery.decrypt(id, 2, record)).rejects.toThrow();
  const otherKey = await pinDelivery('34'.repeat(32));
  await expect(otherKey.decrypt(id, 1, record)).rejects.toThrow();
});

test('delivery keyring retains legacy ciphertext during key rotation', async () => {
  const { pinDelivery } = await import('../worker/src/security/pinDelivery');
  const id = generateWalletId();
  const pin = generatePin();
  const legacy = await pinDelivery('12'.repeat(32));
  const record = await legacy.encrypt(id, 1, pin);
  const rotated = await pinDelivery(JSON.stringify({ active: 'next', keys: { legacy: '12'.repeat(32), next: '34'.repeat(32) } }));
  expect(await rotated.decrypt(id, 1, record)).toBe(pin);
  const migrated = await rotated.encrypt(id, 1, pin);
  expect(migrated.keyId).toBe('next');
  expect(await rotated.decrypt(id, 1, migrated)).toBe(pin);
  await expect(legacy.decrypt(id, 1, migrated)).rejects.toThrow();
});
