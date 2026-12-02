import { BackendUnavailable, fetchUpstream } from '../backendDiagnostics';
import { ApiError } from '../http';
import type { verifyFirebaseToken } from './token';

export async function checkAccount(identity: Awaited<ReturnType<typeof verifyFirebaseToken>>, project: string,
  accessToken: (rejectedToken?: string) => Promise<string>, request = fetch) {
  const url = 'https://identitytoolkit.googleapis.com/v1'
    + '/accounts:lookup?fields=users(localId,email,emailVerified,disabled,validSince)';
  const send = (token: string) => fetchUpstream('account_lookup', request, url, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetProjectId: project, localId: [identity.uid] }), signal: AbortSignal.timeout(8000),
  });
  const token = await accessToken();
  let response = await send(token);
  if (response.status === 401) {
    await response.body?.cancel().catch(() => {});
    response = await send(await accessToken(token));
  }
  if (!response.ok) {
    if (response.status === 400 && (await response.json().catch(() => null))?.error?.message === 'USER_NOT_FOUND') {
      throw new ApiError('UNAUTHORIZED');
    }
    throw new BackendUnavailable('account_lookup', 'UPSTREAM_HTTP_ERROR', response.status);
  }
  const data = await response.json().catch(() => null) as { users?: {
    localId?: string; email?: string; emailVerified?: boolean; disabled?: boolean; validSince?: string;
  }[] } | null;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new BackendUnavailable('account_lookup', 'INVALID_RESPONSE');
  const user = data.users?.[0];
  if (!user || data.users?.length !== 1 || user.localId !== identity.uid || user.disabled) throw new ApiError('UNAUTHORIZED');
  if (typeof user.validSince !== 'string' || !/^[0-9]+$/.test(user.validSince) || !Number.isSafeInteger(Number(user.validSince))) {
    throw new BackendUnavailable('account_lookup', 'INVALID_RESPONSE');
  }
  if (identity.authTime < Number(user.validSince)) throw new ApiError('UNAUTHORIZED');
  return { ...identity, emailVerified: identity.emailVerified && user.emailVerified === true && identity.email === user.email };
}

