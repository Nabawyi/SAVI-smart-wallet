import { walletIdPattern } from '../../shared/wallets';
import { normalizeProfilePhone, recoveryContactFields } from '../../shared/profile';
import type { OwnedWallet, OwnedWalletPage } from '../../shared/wallets';
import type { Firestore } from './firebase/client';
import type { WalletDocument } from './firebase/models';
import type { Identity } from './firebase/token';
import { requireWalletOwner } from './authorization';
import { BackendUnavailable } from './backendDiagnostics';
import { ApiError } from './http';
import { boundedInteger, exactObject, invalid, readJson, walletIdentifier, walletMode } from './validation';

const pageSize = 12;

export function ownedWalletSummary(wallet: WalletDocument): OwnedWallet {
  const mode = wallet.mode === 'lost' ? 'lost' : 'personal';
  const version = wallet.modeVersion;
  return {
    publicId: wallet.publicId,
    activatedAt: wallet.activatedAt ?? null,
    isEnabled: wallet.isEnabled === true,
    mode,
    modeVersion: typeof version === 'number' && Number.isSafeInteger(version) && version > 0 ? version : 0,
    profilePublished: wallet.mode === mode && wallet.publishedMode === mode,
  };
}

export async function setOwnedWalletMode(db: Firestore, identity: Identity, id: string, request: Request) {
  walletIdentifier(id);
  const input = exactObject(await readJson(request), ['mode', 'version', 'publish', 'recoveryVersion', 'sharedProfile'], ['mode']);
  const mode = walletMode(input.mode);
  const expectedVersion = input.version === undefined ? undefined : boundedInteger(input.version, 0, Number.MAX_SAFE_INTEGER);
  if (input.publish !== undefined && typeof input.publish !== 'boolean') return invalid();
  const shared = input.sharedProfile === true;
  if (input.sharedProfile !== undefined && (!shared || expectedVersion === undefined || input.publish !== undefined || input.recoveryVersion !== undefined)) return invalid();
  const recoveryVersion = input.recoveryVersion === undefined ? undefined : boundedInteger(input.recoveryVersion, 0, Number.MAX_SAFE_INTEGER);
  if (recoveryVersion !== undefined && (mode !== 'lost' || input.publish === false)) return invalid();
  return db.transact(async (read) => {
    const wallet = await requireWalletOwner(identity, id, { read });
    const current = ownedWalletSummary(wallet);
    if (!current.isEnabled || (expectedVersion !== undefined && current.modeVersion !== expectedVersion)) {
      throw new ApiError('CONFLICT');
    }
    const publishedMode = (shared ? current.profilePublished : input.publish !== false) ? mode : null;
    if (!shared && publishedMode === null && mode !== current.mode) return invalid();
    if (recoveryVersion !== undefined) {
      const profile = await read('users', identity.uid);
      const hidden = profile?.hiddenRecoveryContacts;
      const validVisibility = hidden === undefined || (Array.isArray(hidden) && hidden.length <= recoveryContactFields.length
        && hidden.every((field) => recoveryContactFields.includes(field)));
      const hasContact = validVisibility && recoveryContactFields.some((field) => !hidden?.includes(field) && normalizeProfilePhone(profile?.[field]));
      if ((profile?.recoveryVersion ?? 0) !== recoveryVersion || !hasContact) throw new ApiError('CONFLICT');
    }
    if (current.mode === mode && current.profilePublished === (publishedMode !== null)) return { writes: [], result: current };
    if (current.modeVersion === Number.MAX_SAFE_INTEGER) throw new ApiError('CONFLICT');
    const data = { mode, publishedMode, modeVersion: current.modeVersion + 1, ...(shared && { sharedLostProfile: true }) };
    return {
      writes: [{ kind: 'patch', collection: 'wallets', id, data, serverTimes: ['updatedAt'] }],
      result: ownedWalletSummary({ ...wallet, ...data }),
    };
  });
}

export function validateOwnedDocuments(documents: Awaited<ReturnType<Firestore['listOwnedWallets']>>, uid: string) {
  if (documents.some(({ id, wallet }) => !walletIdPattern.test(id) || wallet.publicId !== id
    || wallet.ownerUid !== uid || wallet.lifecycleStatus !== 'activated')) {
    throw new BackendUnavailable('firestore', 'INVALID_RESPONSE');
  }
}

export async function ownedWallets(db: Firestore, uid: string, params: URLSearchParams): Promise<OwnedWalletPage> {
  const cursor = params.get('cursor');
  if (params.size !== (cursor === null ? 0 : 1)) return invalid();
  const after = cursor === null ? undefined : walletIdentifier(cursor);
  const [documents, total] = await Promise.all([
    db.listOwnedWallets(uid, pageSize + 1, after),
    after ? undefined : db.countOwnedWallets(uid),
  ]);
  const last = documents[pageSize - 1]?.id;
  validateOwnedDocuments(documents, uid);
  const nextCursor = documents.length > pageSize && last ? last : null;
  const wallets = documents.slice(0, pageSize).map(({ wallet }) => ownedWalletSummary(wallet));
  return { wallets, nextCursor, ...(total !== undefined && { total }) };
}
