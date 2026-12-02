import { decodeProtectedHeader, importX509, jwtVerify } from 'jose';
import type { JWTVerifyGetKey } from 'jose';
import { BackendUnavailable, fetchUpstream } from '../backendDiagnostics';

const certificateUrl = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export function firebaseSigningKeys(request = fetch, clock = Date.now): JWTVerifyGetKey {
  let certificates: Record<string, string> = Object.create(null);
  let keys = new Map<string, Awaited<ReturnType<typeof importX509>>>();
  let expires = 0;
  let nextMissRefresh = 0;

  return async ({ kid }) => {
    if (!kid) throw new Error('unknown_signing_key');
    const now = clock();
    if (now >= expires || (!Object.hasOwn(certificates, kid) && now >= nextMissRefresh)) {
      try {
        const response = await fetchUpstream('firebase_certificates', request, certificateUrl, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) {
          await response.body?.cancel().catch(() => {});
          throw new BackendUnavailable('firebase_certificates', 'UPSTREAM_HTTP_ERROR', response.status);
        }
        const body = await response.json() as Record<string, string>;
        if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length
          || Object.values(body).some((value) => typeof value !== 'string' || !value.startsWith('-----BEGIN CERTIFICATE-----'))) {
          throw new Error();
        }
        const cache = response.headers.get('Cache-Control') ?? '';
        const ttl = /(?:^|,)\s*(?:no-cache|no-store)\b/i.test(cache)
          ? 0 : Number(/(?:^|,)\s*max-age=(\d+)/i.exec(cache)?.[1] ?? 0);
        const age = Number(response.headers.get('Age') ?? 0) || 0;
        certificates = body;
        keys = new Map();
        expires = now + Math.max(0, ttl - age) * 1000;
        nextMissRefresh = now + 30_000;
      } catch (error) {
        if (error instanceof BackendUnavailable) throw error;
        throw new BackendUnavailable('firebase_certificates', 'INVALID_RESPONSE');
      }
    }
    if (!Object.hasOwn(certificates, kid)) throw new Error('unknown_signing_key');
    const existing = keys.get(kid);
    if (existing) return existing;
    try {
      const key = await importX509(certificates[kid]!, 'RS256');
      keys.set(kid, key);
      return key;
    } catch {
      throw new BackendUnavailable('firebase_certificate_import', 'KEY_IMPORT_FAILED');
    }
  };
}

const googleKeys = firebaseSigningKeys();

export async function verifyFirebaseToken(token: string, projectId: string, keys: JWTVerifyGetKey = googleKeys) {
  if (!projectId || token.length > 8192) throw new Error('invalid_token');
  const { kid, alg } = decodeProtectedHeader(token);
  if (alg !== 'RS256' || typeof kid !== 'string' || !kid || kid.length > 128) throw new Error('invalid_token');
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ['RS256'],
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    requiredClaims: ['sub', 'aud', 'iss', 'iat', 'exp', 'auth_time'],
  });
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || !payload.sub || payload.sub.length > 128
    || typeof payload.iat !== 'number' || !Number.isInteger(payload.iat) || payload.iat > now
    || typeof payload.auth_time !== 'number' || !Number.isInteger(payload.auth_time)
    || payload.auth_time < 0 || payload.auth_time > payload.iat) {
    throw new Error('invalid_token');
  }
  return {
    uid: payload.sub,
    authTime: payload.auth_time,
    emailVerified: payload.email_verified === true,
    email: typeof payload.email === 'string' ? payload.email : null,
    displayName: typeof payload.name === 'string' ? payload.name : null,
  };
}

export type Identity = Omit<Awaited<ReturnType<typeof verifyFirebaseToken>>, 'authTime'>;
