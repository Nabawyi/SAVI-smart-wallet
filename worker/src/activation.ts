import { activationPinPattern } from '../../shared/wallets';
import type { ActivationState } from '../../shared/wallets';
import type { Firestore } from './firebase/client';
import type { WalletDocument } from './firebase/models';
import { createPinSecurity, invalidatePin } from './security/pins';
import { pinFailureWrites, pinLimitKeys, pinLockTime } from './security/rateLimits';
import { boundedString, exactObject, invalid, readJson } from './validation';

import { activationDeliveryAllowed, projectLinkedChange, readOrder } from './orderState';

function available(wallet: WalletDocument | null, id: string): wallet is WalletDocument & { ownerUid: null; lifecycleStatus: 'unactivated'; isEnabled: true } {
  return wallet?.publicId === id && wallet.isEnabled === true
    && wallet.lifecycleStatus === 'unactivated' && wallet.ownerUid === null;
}

function activatedFor(wallet: WalletDocument | null, id: string, uid: string) {
  return wallet?.publicId === id && wallet.lifecycleStatus === 'activated' && wallet.ownerUid === uid;
}

export async function activationStatus(db: Firestore, id: string, uid: string): Promise<{ state: ActivationState }> {
  const wallet = await db.read('wallets', id);
  if (activatedFor(wallet, id, uid)) return { state: 'activated' };
  if (!wallet || wallet.publicId !== id) return { state: 'missing' };
  if (wallet.isEnabled !== true) return { state: 'disabled' };
  if (wallet.lifecycleStatus === 'activated') return { state: 'claimed' };
  if (!available(wallet, id)) return { state: 'unavailable' };
  if (wallet.orderId && !activationDeliveryAllowed(await readOrder(db.read, wallet.orderId))) return { state: 'pendingPin' };
  return { state: wallet.pinStatus === 'issued' ? 'ready' : 'pendingPin' };
}

type ActivationOutcome =
  | { state: 'activated' }
  | { error: 'CONFLICT' | 'INVALID_PIN' }
  | { error: 'RATE_LIMITED'; retryAfterSeconds: number };

function locked(lockedUntil: number, now: number): ActivationOutcome {
  return { error: 'RATE_LIMITED', retryAfterSeconds: Math.ceil((lockedUntil - now) / 1000) };
}

export async function activateWallet(db: Firestore, id: string, uid: string, request: Request, secret?: string) {
  const body = exactObject(await readJson(request, 256), ['pin']);
  const pin = boundedString(body.pin, 8, 8);
  if (!activationPinPattern.test(pin)) return invalid();
  const keys = await pinLimitKeys(id, uid);

  return db.transact<ActivationOutcome>(async (read, batch) => {
    const [wallet, activation, walletLimit, accountLimit] = await batch([
      { collection: 'wallets', id },
      { collection: 'activationSecrets', id },
      { collection: 'rateLimits', id: keys[0] },
      { collection: 'rateLimits', id: keys[1] },
    ]);
    if (activatedFor(wallet, id, uid)) return { writes: [], result: { state: 'activated' } };
    if (!available(wallet, id) || wallet.pinStatus !== 'issued' || activation?.consumed !== false) {
      return { writes: [], result: { error: 'CONFLICT' } };
    }

    const order = wallet.orderId ? await readOrder(read, wallet.orderId) : undefined;
    if (order && !activationDeliveryAllowed(order)) return { writes: [], result: { error: 'CONFLICT' } };
    const records = [walletLimit, accountLimit];
    const now = Date.now();
    const lockedUntil = Math.max(pinLockTime(records), Date.parse(activation.lockedUntil ?? '') || 0);
    if (lockedUntil > now) return { writes: [], result: locked(lockedUntil, now) };

    const security = await createPinSecurity(secret);
    if (!(await security.matches(id, pin, activation.pinVerifier))) {
      const failures = pinFailureWrites(keys, records, now);
      return {
        writes: [...failures.writes, {
          kind: 'patch', collection: 'activationSecrets', id,
          data: { failedAttempts: Math.min(Number.MAX_SAFE_INTEGER, (activation.failedAttempts ?? 0) + 1),
            lockedUntil: failures.walletLockedUntil ? new Date(failures.walletLockedUntil).toISOString() : null },
        }],
        result: failures.lockedUntil > now ? locked(failures.lockedUntil, now) : { error: 'INVALID_PIN' },
      };
    }

    return {
      writes: [{
        kind: 'patch', collection: 'wallets', id,
        data: { ownerUid: uid, lifecycleStatus: 'activated', mode: 'personal', pinStatus: 'consumed' },
        serverTimes: ['activatedAt', 'updatedAt'],
      }, {
        kind: 'patch', collection: 'activationSecrets', id,
        data: invalidatePin(),
        serverTimes: ['consumedAt'],
      }, ...await projectLinkedChange({ read, readBatch: batch }, { ...wallet, ownerUid: uid, lifecycleStatus: 'activated', pinStatus: 'consumed' }, undefined, order)],
      result: { state: 'activated' },
    };
  });
}
