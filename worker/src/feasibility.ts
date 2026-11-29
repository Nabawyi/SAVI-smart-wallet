import { probeFirestore } from './firebase/firestore';
import { firestoreAccessToken } from './firebase/serviceAccount';
import { verifyFirebaseToken } from './firebase/token';
import worker from './index';

type Env = {
  FIREBASE_PROJECT_ID?: string;
  GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?: string;
  SAVI_FEASIBILITY_UID?: string;
};

function respond(status: number, body: object) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request: Request, env: Env) {
    if (new URL(request.url).pathname !== '/api/feasibility') return worker.fetch(request);
    const { FIREBASE_PROJECT_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY, SAVI_FEASIBILITY_UID } = env;
    if (!FIREBASE_PROJECT_ID || !GOOGLE_SERVICE_ACCOUNT_EMAIL || !GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || !SAVI_FEASIBILITY_UID) {
      return respond(503, { error: 'probe_unconfigured' });
    }
    if (request.method !== 'POST') return respond(405, { error: 'method_not_allowed' });
    const token = /^Bearer ([^\s]+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!token) return respond(401, { error: 'unauthorized' });
    const user = await verifyFirebaseToken(token, FIREBASE_PROJECT_ID).catch(() => null);
    if (!user) return respond(401, { error: 'unauthorized' });
    if (!user.emailVerified || user.uid !== SAVI_FEASIBILITY_UID) return respond(403, { error: 'forbidden' });

    const checks = { firebaseToken: true, oauth: false, write: false, read: false, transaction: false, cleanup: false };
    try {
      const accessToken = await firestoreAccessToken(GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY);
      checks.oauth = true;
      await probeFirestore(FIREBASE_PROJECT_ID, accessToken, checks);
    } catch {
      return respond(502, { checks });
    }
    return respond(Object.values(checks).every(Boolean) ? 200 : 502, { checks });
  },
};
