import { importPKCS8, SignJWT } from 'jose';
import { BackendUnavailable, fetchUpstream } from '../backendDiagnostics';

const tokenEndpoint = 'https://oauth2.googleapis.com/token';

async function exchange(email: string, key: Awaited<ReturnType<typeof importPKCS8>>, request: typeof fetch, scope: string) {
  const assertion = await new SignJWT({ scope })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(email)
    .setAudience(tokenEndpoint)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key).catch(() => { throw new BackendUnavailable('oauth_assertion', 'SIGNING_FAILED'); });
  const response = await fetchUpstream('oauth_token', request, tokenEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const data = await response.json().catch(() => null) as {
    access_token?: string; token_type?: string; expires_in?: number; error?: unknown;
  } | null;
  if (!response.ok) throw new BackendUnavailable('oauth_token', 'UPSTREAM_HTTP_ERROR', response.status, data?.error);
  if (typeof data?.access_token !== 'string' || !data.access_token || typeof data.token_type !== 'string'
    || data.token_type.toLowerCase() !== 'bearer' || !Number.isInteger(data.expires_in) || data.expires_in! <= 0) {
    throw new BackendUnavailable('oauth_token', 'INVALID_RESPONSE', response.status);
  }
  return { token: data.access_token, duration: data.expires_in! };
}

export function firestoreTokenProvider(email: string, privateKey: string, request = fetch, clock = Date.now, scope = 'https://www.googleapis.com/auth/datastore') {
  let key: Awaited<ReturnType<typeof importPKCS8>> | undefined;
  let cached: { token: string; refreshAt: number } | undefined;
  return async function accessToken(invalidToken?: string) {
    if (cached && cached.token !== invalidToken && cached.refreshAt > clock()) return cached.token;
    if (cached?.token === invalidToken) cached = undefined;
    key ??= await importPKCS8(privateKey.replaceAll('\\n', '\n'), 'RS256')
      .catch(() => { throw new BackendUnavailable('oauth_key_import', 'KEY_IMPORT_FAILED'); });
    const started = clock();
    const { token, duration } = await exchange(email, key, request, scope);
    cached = { token, refreshAt: started + Math.max(0, Math.min(duration, 3600) - 60) * 1000 };
    return token;
  };
}

export function firestoreAccessToken(email: string, privateKey: string, request = fetch) {
  return firestoreTokenProvider(email, privateKey, request)();
}
