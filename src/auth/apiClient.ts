import { firebaseAuth } from '../config/firebase';
import { activationStates, walletIdPattern } from '../../shared/wallets';
import type { ActivationState, OwnedWallet, OwnedWalletPage, PublicCard, WalletMode } from '../../shared/wallets';
import type { DashboardView, ProfileSection, ProfileSections, ProfileView } from '../../shared/profile';

type Me = { uid: string; email: string | null; emailVerified: boolean; displayName: string | null; isAdmin: boolean };
type Result = { '/api/me': Me; '/api/admin/health': { status: 'ok'; firestore: 'reachable' } };

export class ApiClientError extends Error {
  constructor(readonly status: number, readonly code: string, readonly retryAfterSeconds?: number) { super(code); }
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
  return authenticatedRequest(path, { signal: cancellation });
}

export function adminRequest<T>(path: string, options: { method?: 'POST' | 'PATCH'; body?: object; signal?: AbortSignal } = {}) {
  const orders = /^\/api\/admin\/orders(?:\/(?:search|summary|[a-f0-9]{32}(?:\/(?:review|prepare-delivery|assign-imported|delivery-pin|link|release|confirm-sent|generate-pin|regenerate-pin))?))?$/;
  if (path !== '/api/admin/integrations/easyorders' && !orders.test(path) && !/^\/api\/admin\/(?:stats|wallets(?:\?[^#]*|\/[A-Za-z0-9_-]+(?:\/(?:generate-pin|regenerate-pin|availability))?)?)$/.test(path)) {
    throw new ApiClientError(400, 'BAD_REQUEST');
  }
  return authenticatedRequest<T>(path, options);
}

export async function walletActivationStatus(id: string, signal: AbortSignal): Promise<ActivationState> {
  if (!walletIdPattern.test(id)) throw new ApiClientError(400, 'BAD_REQUEST');
  const { state } = await authenticatedRequest<{ state: ActivationState }>(`/api/wallets/${id}/activation`, { signal });
  if (!activationStates.includes(state)) {
    throw new ApiClientError(0, 'INVALID_RESPONSE');
  }
  return state;
}

export async function submitActivationPin(id: string, pin: string, signal: AbortSignal) {
  if (!walletIdPattern.test(id)) throw new ApiClientError(400, 'BAD_REQUEST');
  const { state } = await authenticatedRequest<{ state: 'activated' }>(`/api/cards/${id}/activate`, {
    method: 'POST', body: { pin }, signal,
  });
  if (state !== 'activated') throw new ApiClientError(0, 'INVALID_RESPONSE');
}

export function myWallets(cursor: string | null, signal: AbortSignal) {
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
  return authenticatedRequest<OwnedWalletPage>(`/api/me/wallets${query}`, { signal });
}

export function myWallet(id: string, signal: AbortSignal) {
  if (!walletIdPattern.test(id)) throw new ApiClientError(400, 'BAD_REQUEST');
  return authenticatedRequest<OwnedWallet>(`/api/me/wallets/${id}`, { signal });
}

export function updateWalletMode(id: string, body: { mode: WalletMode; version: number } & ({ sharedProfile: true } | { publish: false }), signal: AbortSignal) {
  if (!walletIdPattern.test(id)) throw new ApiClientError(400, 'BAD_REQUEST');
  return authenticatedRequest<OwnedWallet>(`/api/me/wallets/${id}/mode`, { method: 'PATCH', body, signal });
}

export function myDashboard(signal: AbortSignal) {
  return authenticatedRequest<DashboardView>('/api/me/profile?overview=1', { signal });
}

export function myProfile(signal: AbortSignal) {
  return authenticatedRequest<ProfileView>('/api/me/profile', { signal });
}

export function updateProfile<T extends ProfileSection>(section: T, body: Partial<ProfileSections[T]> & { version: number; publication?: { walletId: string; modeVersion: number } }, signal: AbortSignal) {
  return authenticatedRequest<ProfileView & { publishedWallet?: OwnedWallet }>(`/api/me/profile/${section}`, { method: 'PATCH', body, signal });
}

async function authenticatedRequest<T>(path: string, options: { method?: 'POST' | 'PATCH'; body?: object; signal?: AbortSignal }) {
  const auth = firebaseAuth;
  const user = auth?.currentUser;
  if (!user) throw new ApiClientError(401, 'UNAUTHORIZED');
  const timeout = AbortSignal.timeout(options.method ? 30_000 : 15_000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;

  async function request(refresh: boolean) {
    signal.throwIfAborted();
    const token = await abortable(user!.getIdToken(refresh), signal);
    signal.throwIfAborted();
    if (auth?.currentUser !== user) throw new ApiClientError(401, 'UNAUTHORIZED');
    return fetch(path, {
      method: options.method ?? 'GET',
      body: options.body && JSON.stringify(options.body),
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(options.body && { 'Content-Type': 'application/json' }) },
      cache: 'no-store', mode: 'same-origin', credentials: 'same-origin', redirect: 'error', signal,
    });
  }

  let response = await request(false);
  if (response.status === 401 && !options.method) {
    await response.body?.cancel();
    response = await request(true);
  }
  const data = await readResponse<T>(response);
  if (auth?.currentUser !== user || signal.aborted) throw new ApiClientError(401, 'UNAUTHORIZED');
  return data;
}

export async function publicCardData(id: string, cancellation: AbortSignal): Promise<PublicCard> {
  const response = await fetch(`/api/cards/${encodeURIComponent(id)}`, {
    headers: { Accept: 'application/json' }, mode: 'same-origin', credentials: 'omit', cache: 'no-store',
    redirect: 'error', signal: AbortSignal.any([cancellation, AbortSignal.timeout(15_000)]),
  });
  const card = await readResponse<PublicCard>(response);
  const { state } = card;
  if (state !== 'unactivated' && state !== 'disabled' && state !== 'activated') throw new ApiClientError(0, 'INVALID_RESPONSE');
  return card;
}

async function readResponse<T>(response: Response) {
  const body = await response.json().catch(() => null) as {
    success?: boolean; data?: T; error?: { code?: string };
  } | null;
  if (!response.ok) {
    const code = body?.error?.code;
    const retryAfter = response.status === 429 ? Number(response.headers.get('Retry-After')) : 0;
    throw new ApiClientError(response.status, typeof code === 'string' && /^[A-Z_]{1,50}$/.test(code) ? code : 'HTTP_ERROR',
      Number.isSafeInteger(retryAfter) && retryAfter > 0 && retryAfter <= 900 ? retryAfter : undefined);
  }
  if (body?.success !== true || !body.data || typeof body.data !== 'object') {
    throw new ApiClientError(0, 'INVALID_RESPONSE');
  }
  return body.data;
}
