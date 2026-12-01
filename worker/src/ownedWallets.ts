import { walletIdPattern } from '../../shared/wallets';
import type { OwnedWallet, OwnedWalletPage } from '../../shared/wallets';
import type { Firestore } from './firebase/client';
import type { WalletDocument } from './firebase/models';
import { BackendUnavailable } from './backendDiagnostics';
import { invalid, walletIdentifier } from './validation';

const pageSize = 12;

export function ownedWalletSummary(wallet: WalletDocument): OwnedWallet {
  return {
    publicId: wallet.publicId,
    activatedAt: wallet.activatedAt ?? null,
    isEnabled: wallet.isEnabled === true,
    mode: wallet.mode === 'lost' ? 'lost' : 'personal',
  };
}

export async function ownedWallets(db: Firestore, uid: string, params: URLSearchParams): Promise<OwnedWalletPage> {
  const cursor = params.get('cursor');
  if (params.size !== (cursor === null ? 0 : 1)) return invalid();
  const after = cursor === null ? undefined : walletIdentifier(cursor);
  const documents = await db.listOwnedWallets(uid, pageSize + 1, after);
  const last = documents[pageSize - 1]?.id;
  if (documents.some(({ id, wallet }) => !walletIdPattern.test(id) || wallet.publicId !== id
    || wallet.ownerUid !== uid || wallet.lifecycleStatus !== 'activated')) {
    throw new BackendUnavailable('firestore', 'INVALID_RESPONSE');
  }
  const nextCursor = documents.length > pageSize && last ? last : null;
  const wallets = documents.slice(0, pageSize).map(({ wallet }) => ownedWalletSummary(wallet));
  if (after) return { wallets, nextCursor };
  return { wallets, nextCursor, total: nextCursor ? await db.countOwnedWallets(uid) : wallets.length };
}
