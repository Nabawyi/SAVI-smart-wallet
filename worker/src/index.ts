import { isAdmin, requireAdmin, requireAuth } from './authorization';
import { serviceAccount } from './env';
import type { Env } from './env';
import { createFirestore, FirestoreError } from './firebase/client';
import type { Firestore } from './firebase/client';
import { firestoreTokenProvider } from './firebase/serviceAccount';
import { verifyFirebaseToken } from './firebase/token';
import { ApiError, failure, success } from './http';
import { BackendUnavailable } from './backendDiagnostics';

let connection: { config: ReturnType<typeof serviceAccount>; db: Firestore } | undefined;

function firestore(env: Env) {
  const config = serviceAccount(env);
  if (!connection || config.project !== connection.config.project
    || config.email !== connection.config.email || config.key !== connection.config.key) {
    connection = { config, db: createFirestore(config.project, firestoreTokenProvider(config.email, config.key)) };
  }
  return connection.db;
}

export function createApi(verify = verifyFirebaseToken, connect: (env: Env) => Pick<Firestore, 'read'> = firestore) {
  return async function route(request: Request, env: Env = {}) {
    const path = new URL(request.url).pathname;
    if (path !== '/api/health' && path !== '/api/me' && path !== '/api/admin/health') return failure('NOT_FOUND');
    if (request.method !== 'GET') return failure('METHOD_NOT_ALLOWED');
    if (path === '/api/health') return success({ status: 'ok' });

    try {
      const identity = await requireAuth(request, env.FIREBASE_PROJECT_ID, verify);
      if (path === '/api/admin/health') {
        await requireAdmin(identity, () => connect(env));
        return success({ status: 'ok', firestore: 'reachable' });
      }
      const { uid, email, emailVerified, displayName } = identity;
      const administrator = emailVerified && Boolean(email) && await isAdmin(identity, connect(env));
      return success({ uid, email, emailVerified, displayName, isAdmin: administrator });
    } catch (error) {
      if (error instanceof BackendUnavailable) {
        console.warn('savi.backend_unavailable', { endpoint: path, ...error.diagnostic });
        return failure('UNAVAILABLE');
      }
      if (error instanceof ApiError) return failure(error.code);
      if (error instanceof FirestoreError) return failure(error.code === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'CONFLICT');
      return failure('INTERNAL');
    }
  };
}

export default { fetch: createApi() };
