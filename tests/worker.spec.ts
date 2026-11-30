import { expect, test } from '@playwright/test';
import { createLocalJWKSet, exportJWK, exportPKCS8, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import worker from '../worker/src/index';
import feasibility from '../worker/src/feasibility';
import { verifyFirebaseToken } from '../worker/src/firebase/token';
import { firestoreAccessToken } from '../worker/src/firebase/serviceAccount';

test('health returns only status, and only on GET', async () => {
  const url = 'http://localhost/api/health';
  const health = await worker.fetch(new Request(url));
  expect(health.status).toBe(200);
  expect(await health.json()).toEqual({ success: true, data: { status: 'ok' } });
  expect((await worker.fetch(new Request(url, { method: 'POST' }))).status).toBe(405);
  expect((await worker.fetch(new Request('http://localhost/api/feasibility'))).status).toBe(404);
  expect((await feasibility.fetch(new Request('http://localhost/api/feasibility', { method: 'POST' }), {})).status).toBe(503);
  const rejected = await feasibility.fetch(new Request('http://localhost/api/feasibility', {
    method: 'POST', headers: { Authorization: 'Bearer invalid' },
  }), {
    FIREBASE_PROJECT_ID: 'demo-savi',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'fixture@example.test',
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: 'unused-test-placeholder',
    SAVI_FEASIBILITY_UID: 'fixture',
  });
  expect(rejected.status).toBe(401);
});

test('OAuth exchange signs a short-lived Firestore-scoped assertion', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  const email = 'fixture@example.test';
  const result = await firestoreAccessToken(email, await exportPKCS8(privateKey), async (url, request) => {
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(request?.method).toBe('POST');
    expect(request?.redirect).toBe('manual');
    const form = request?.body as URLSearchParams;
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    const { payload } = await jwtVerify(form.get('assertion')!, publicKey, {
      algorithms: ['RS256'], issuer: email, audience: String(url), requiredClaims: ['iat', 'exp'],
    });
    expect(payload.scope).toBe('https://www.googleapis.com/auth/datastore');
    expect(payload.exp! - payload.iat!).toBeLessThanOrEqual(300);
    return Response.json({ access_token: 'fixture-token', token_type: 'Bearer', expires_in: 3600 });
  });
  expect(result).toBe('fixture-token');
});

test('Firebase verifier checks signature and required claims', async () => {
  const project = 'demo-savi';
  const time = Math.floor(Date.now() / 1000);
  const pair = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'fixture' }] });
  const claims = {
    iss: `https://securetoken.google.com/${project}`,
    aud: project, sub: 'fixture-user', iat: time, exp: time + 3600, auth_time: time - 10, email_verified: true,
  };
  const token = (override = {}, key = pair.privateKey, kid = 'fixture') =>
    new SignJWT({ ...claims, ...override }).setProtectedHeader({ alg: 'RS256', kid }).sign(key);
  const verify = (value: string) => verifyFirebaseToken(value, project, keys);
  await expect(verify(await token())).resolves.toMatchObject({ uid: 'fixture-user', emailVerified: true });
  await expect(verify(await token({ email_verified: false }))).resolves.toMatchObject({ uid: 'fixture-user', emailVerified: false });
  for (const invalid of [
    await token({}, other.privateKey), await token({}, pair.privateKey, 'unknown'), await token({ aud: 'other' }),
    await token({ iss: 'https://issuer.example.test' }), await token({ exp: time - 1 }), await token({ sub: '' }),
    await token({ iat: time + 300 }), await token({ auth_time: undefined }), await token({ auth_time: time + 300 }),
  ]) await expect(verify(invalid)).rejects.toThrow();
});
