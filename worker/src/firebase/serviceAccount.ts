import { importPKCS8, SignJWT } from 'jose';

const tokenEndpoint = 'https://oauth2.googleapis.com/token';

async function exchange(email: string, key: Awaited<ReturnType<typeof importPKCS8>>, request: typeof fetch) {
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/datastore' })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(email)
    .setAudience(tokenEndpoint)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
  const response = await request(tokenEndpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) throw new Error('service_account_exchange_failed');
  const data = await response.json() as { access_token?: string; token_type?: string; expires_in?: number };
  if (typeof data.access_token !== 'string' || !data.access_token || data.token_type?.toLowerCase() !== 'bearer'
    || !Number.isInteger(data.expires_in) || data.expires_in! <= 0) throw new Error('invalid_oauth_response');
  return { token: data.access_token, duration: data.expires_in! };
}

export function firestoreTokenProvider(email: string, privateKey: string, request = fetch, clock = Date.now) {
  let key: Awaited<ReturnType<typeof importPKCS8>> | undefined;
  let cached: { token: string; refreshAt: number } | undefined;
  return async function accessToken(invalidToken?: string) {
    if (cached && cached.token !== invalidToken && cached.refreshAt > clock()) return cached.token;
    if (cached?.token === invalidToken) cached = undefined;
    key ??= await importPKCS8(privateKey.replaceAll('\\n', '\n'), 'RS256');
    const started = clock();
    const { token, duration } = await exchange(email, key, request);
    cached = { token, refreshAt: started + Math.max(0, Math.min(duration, 3600) - 60) * 1000 };
    return token;
  };
}

export function firestoreAccessToken(email: string, privateKey: string, request = fetch) {
  return firestoreTokenProvider(email, privateKey, request)();
}
