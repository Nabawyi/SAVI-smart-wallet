import { integrationStatus, saveIntegration } from './integration';
import { isAdmin, requireAdmin, requireAuth, requireVerifiedEmail, requireWalletOwner } from './authorization';
import { activateWallet, activationStatus } from './activation';
import { ownedWallets, ownedWalletSummary, setOwnedWalletMode } from './ownedWallets';
import { readDashboard, readProfile, saveProfile } from './profile';
import type { ProfileSection } from '../../shared/profile';
import { serviceAccount } from './env';
import type { Env } from './env';
import { createFirestore, FirestoreError } from './firebase/client';
import type { Firestore } from './firebase/client';
import { firestoreTokenProvider } from './firebase/serviceAccount';
import { checkAccount } from './firebase/account';
import type { Identity } from './firebase/token';
import { verifyFirebaseToken } from './firebase/token';
import { ApiError, failure, success } from './http';
import { BackendUnavailable } from './backendDiagnostics';
import { walletIdPattern } from '../../shared/wallets';
import { generateWallets, issueWalletPin, publicCard, setAvailability, walletDetails, walletList, walletStats } from './wallets';
import { boundedInteger, exactObject, invalid, readJson, walletIdentifier } from './validation';

import { orderMethod, orderPath, orderRoute } from './orders';
import { receiveEasyOrders } from './easyOrders';

let connection: { config: ReturnType<typeof serviceAccount>; token: ReturnType<typeof firestoreTokenProvider>; db: Firestore } | undefined;

function services(env: Env) {
  const config = serviceAccount(env);
  if (!connection || config.project !== connection.config.project
    || config.email !== connection.config.email || config.key !== connection.config.key) {
    const token = firestoreTokenProvider(config.email, config.key, fetch, Date.now,
      'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit');
    connection = { config, token, db: createFirestore(config.project, token) };
  }
  return connection;
}

export function createApi(verify?: (token: string, project: string) => Promise<Identity>, connect = (env: Env) => services(env).db) {
  return async function route(request: Request, env: Env = {}) {
    const { pathname: path, searchParams } = new URL(request.url);
    const wallet = /^\/api\/admin\/wallets\/([^/]+)(?:\/(generate-pin|regenerate-pin|availability))?$/.exec(path);
    const activation = /^\/api\/wallets\/([^/]+)\/activation$/.exec(path);
    const card = /^\/api\/cards\/([^/]+)(\/activate)?$/.exec(path);
    const customer = /^\/api\/me\/wallets(?:\/([^/]+)(\/mode)?)?$/.exec(path);
    const profile = /^\/api\/me\/profile(?:\/(personal|recovery))?$/.exec(path);
    const generate = path === '/api/admin/wallets/generate';
    const order = orderPath.exec(path);
    const webhook = path === '/api/webhooks/easyorders';
    const integration = path === '/api/admin/integrations/easyorders';
    const admin = integration || order || wallet || ['/api/admin/health', '/api/admin/stats', '/api/admin/wallets'].includes(path);
    if (!webhook && !admin && !card && !activation && !customer && !profile && path !== '/api/health' && path !== '/api/me') return failure('NOT_FOUND');
    const method = integration ? (request.method === 'PATCH' ? 'PATCH' : 'GET') : order ? orderMethod(order, request.method) : wallet?.[2] === 'availability' || profile?.[1] || customer?.[2]
      ? 'PATCH' : webhook || generate || wallet?.[2] || card?.[2] ? 'POST' : 'GET';
    if (request.method !== method) return failure('METHOD_NOT_ALLOWED', { allowedMethod: method });

    try {
      if (webhook) {
        if (searchParams.size) return invalid();
        return success(await receiveEasyOrders(request, env, () => connect(env)));
      }
      if (card && !card[2]) {
        if (!walletIdPattern.test(card[1]!)) return failure('NOT_FOUND');
        if (!env.PUBLIC_CARD_LIMIT) return failure('UNAVAILABLE');
        const result = await env.PUBLIC_CARD_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' });
        if (!result.success) return failure('RATE_LIMITED', { retryAfterSeconds: 60 });
        return await publicCard(connect(env), card[1]!);
      }
      if (path === '/api/health') return success({ status: 'ok' });
      const identity = await requireAuth(request, env.FIREBASE_PROJECT_ID, verify ?? (async (token, project) => {
        const signed = await verifyFirebaseToken(token, project);
        return checkAccount(signed, project, services(env).token);
      }));
      if (profile) {
        requireVerifiedEmail(identity);
        if (profile[1]) {
          if (searchParams.size) return invalid();
          return success(await saveProfile(connect(env), identity.uid, profile[1] as ProfileSection, request));
        }
        if (searchParams.size === 0) return success(await readProfile(connect(env), identity.uid));
        if (searchParams.size === 1 && searchParams.get('overview') === '1') return success(await readDashboard(connect(env), identity.uid));
        return invalid();
      }
      if (activation || card) {
        requireVerifiedEmail(identity);
        if (searchParams.size) return invalid();
        const id = walletIdentifier((activation ?? card)?.[1]);
        const db = connect(env);
        if (activation) return success(await activationStatus(db, id, identity.uid));
        const result = await activateWallet(db, id, identity.uid, request, env.ACTIVATION_PIN_SECRET);
        if (!('error' in result)) return success(result);
        return failure(result.error, result.error === 'RATE_LIMITED' ? { retryAfterSeconds: result.retryAfterSeconds } : {});
      }
      if (customer) {
        requireVerifiedEmail(identity);
        if (customer[1]) {
          if (searchParams.size) return invalid();
          if (customer[2]) return success(await setOwnedWalletMode(connect(env), identity, customer[1], request));
          const wallet = await requireWalletOwner(identity, customer[1], connect(env));
          return success(ownedWalletSummary(wallet));
        }
        return success(await ownedWallets(connect(env), identity.uid, searchParams));
      }
      if (admin) {
        await requireAdmin(identity, () => connect(env));
        if (path === '/api/admin/health') return success({ status: 'ok', firestore: 'reachable' });
        if (path !== '/api/admin/wallets' && searchParams.size) return invalid();
        const db = connect(env);
        if (integration) return success(request.method === 'PATCH' ? await saveIntegration(db, request, identity.uid) : await integrationStatus(db, env, new URL(request.url).origin));
        if (order) return success(await orderRoute(db, order, request, identity.uid, env.ACTIVATION_PIN_SECRET, env.ACTIVATION_DELIVERY_KEY));
        if (path === '/api/admin/stats') return success(await walletStats(db));
        if (path === '/api/admin/wallets') return success(await walletList(db, searchParams));
        if (generate) return success(await generateWallets(db, request, identity.uid));
        const id = walletIdentifier(wallet?.[1]);
        if (wallet?.[2] === 'availability') {
          const input = exactObject(await readJson(request), ['isEnabled', 'confirm']);
          if (input.confirm !== true || typeof input.isEnabled !== 'boolean') return invalid();
          return success(await setAvailability(db, id, input.isEnabled, identity.uid));
        }
        if (wallet?.[2]) {
          const regenerate = wallet[2] === 'regenerate-pin';
          const input = exactObject(await readJson(request), regenerate ? ['confirm', 'pinVersion'] : []);
          if (regenerate && input.confirm !== true) return invalid();
          const expected = regenerate ? boundedInteger(input.pinVersion, 0, Number.MAX_SAFE_INTEGER - 1) : null;
          return success(await issueWalletPin(db, id, expected, env.ACTIVATION_PIN_SECRET, undefined, env.ACTIVATION_DELIVERY_KEY));
        }
        return success(await walletDetails(db, id));
      }
      const { uid, email, emailVerified, displayName } = identity;
      const administrator = emailVerified && Boolean(email) && await isAdmin(identity, connect(env));
      return success({ uid, email, emailVerified, displayName, isAdmin: administrator });
    } catch (error) {
      if (error instanceof BackendUnavailable) {
        const endpoint = order ? '/api/admin/orders' : activation ? '/api/wallets/:id/activation' : card ? `/api/cards/:id${card[2] ?? ''}`
          : customer?.[1] ? `/api/me/wallets/:id${customer[2] ?? ''}` : wallet && !generate
          ? `/api/admin/wallets/:id${wallet[2] ? `/${wallet[2]}` : ''}` : path;
        console.warn('savi.backend_unavailable', { endpoint, ...error.diagnostic });
        return failure('UNAVAILABLE');
      }
      if (error instanceof ApiError) return failure(error.code, { retryAfterSeconds: error.retryAfterSeconds });
      if (error instanceof FirestoreError) return failure(error.code === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'CONFLICT');
      return failure('INTERNAL');
    }
  };
}

export default { fetch: createApi() };
