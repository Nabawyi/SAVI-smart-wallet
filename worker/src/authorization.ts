import { ApiError } from './http';
import { BackendUnavailable } from './backendDiagnostics';
import { verifyFirebaseToken } from './firebase/token';
import type { Identity } from './firebase/token';
import type { Firestore } from './firebase/client';
import { projectId } from './env';
import { walletIdentifier } from './validation';

export async function requireAuth(request: Request, project: string | undefined, verify = verifyFirebaseToken) {
  const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
    request.headers.get('Authorization') ?? '',
  )?.[1];
  if (!token || token.length > 8192) throw new ApiError('UNAUTHORIZED');
  const firebaseProject = projectId(project);
  try {
    return await verify(token, firebaseProject);
  } catch (error) {
    if (error instanceof BackendUnavailable) throw error;
    throw new ApiError('UNAUTHORIZED');
  }
}

export function requireVerifiedEmail(identity: Identity) {
  if (!identity.emailVerified || !identity.email) throw new ApiError('FORBIDDEN');
}

export async function isAdmin(identity: Identity, db: Pick<Firestore, 'read'>) {
  return identity.emailVerified && Boolean(identity.email)
    && (await db.read('admins', identity.uid))?.uid === identity.uid;
}

export async function requireAdmin(identity: Identity, connect: () => Pick<Firestore, 'read'>) {
  requireVerifiedEmail(identity);
  if (!(await isAdmin(identity, connect()))) throw new ApiError('FORBIDDEN');
}

export async function requireWalletOwner(identity: Identity, walletId: string, db: Pick<Firestore, 'read'>) {
  const wallet = await db.read('wallets', walletIdentifier(walletId));
  if (!wallet || wallet.publicId !== walletId || wallet.ownerUid !== identity.uid || wallet.lifecycleStatus !== 'activated') {
    throw new ApiError('FORBIDDEN');
  }
  return wallet;
}
