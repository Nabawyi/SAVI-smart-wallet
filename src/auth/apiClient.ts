import { firebaseAuth } from '../config/firebase';

type Me = { uid: string; email: string | null; emailVerified: boolean; displayName: string | null; isAdmin: boolean };
type Result = { '/api/me': Me; '/api/admin/health': { status: 'ok'; firestore: 'reachable' } };

export class ApiClientError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    void promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

export async function apiGet<Path extends keyof Result>(path: Path, cancellation?: AbortSignal): Promise<Result[Path]> {
  if (path !== '/api/me' && path !== '/api/admin/health') throw new ApiClientError(400, 'BAD_REQUEST');
  const auth = firebaseAuth;
  const user = auth?.currentUser;
  if (!user) throw new ApiClientError(401, 'UNAUTHORIZED');
  const timeout = AbortSignal.timeout(15_000);
  const signal = cancellation ? AbortSignal.any([timeout, cancellation]) : timeout;

  async function request(refresh: boolean) {
    signal.throwIfAborted();
    const token = await abortable(user!.getIdToken(refresh), signal);
    signal.throwIfAborted();
    if (auth?.currentUser !== user) throw new ApiClientError(401, 'UNAUTHORIZED');
    return fetch(path, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store', mode: 'same-origin', credentials: 'same-origin', redirect: 'error', signal,
    });
  }

  let response = await request(false);
  if (response.status === 401) {
    await response.body?.cancel();
    response = await request(true);
  }
  const body = await response.json().catch(() => null) as {
    success?: boolean; data?: Result[Path]; error?: { code?: string };
  } | null;
  if (!response.ok) {
    const code = body?.error?.code;
    throw new ApiClientError(response.status, typeof code === 'string' && /^[A-Z_]{1,50}$/.test(code) ? code : 'HTTP_ERROR');
  }
  if (auth?.currentUser !== user || body?.success !== true || !body.data || typeof body.data !== 'object') {
    throw new ApiClientError(0, 'INVALID_RESPONSE');
  }
  return body.data;
}
