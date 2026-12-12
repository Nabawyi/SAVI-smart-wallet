import type { Firestore, Write } from './firebase/client';
import { normalizeProfilePhone } from '../../shared/profile';
import { ApiError } from './http';
import { conflict, projectOrder, readOrder } from './orderState';
import { boundedInteger, exactObject, walletIdentifier } from './validation';
import { pinDelivery } from './security/pinDelivery';
import { generatePin, createPinSecurity } from './security/pins';

export async function assignImportedWallet(db: Firestore, id: string, body: unknown, uid: string, secret?: string, deliveryKey?: string) {
  const input = exactObject(body, ['version', 'walletId', 'pinVersion', 'originalPin', 'reissue'], ['version', 'walletId', 'pinVersion']);
  if (input.originalPin !== undefined && (typeof input.originalPin !== 'string' || !/^\d{8}$/.test(input.originalPin))) throw new ApiError('BAD_REQUEST');
  if (input.reissue !== undefined && input.reissue !== true) throw new ApiError('BAD_REQUEST');
  if (input.reissue && input.originalPin) throw new ApiError('BAD_REQUEST');
  const walletId = walletIdentifier(input.walletId);
  const version = boundedInteger(input.version, 0, Number.MAX_SAFE_INTEGER - 1);
  const pinVersion = boundedInteger(input.pinVersion, 0, Number.MAX_SAFE_INTEGER - 1);
  const delivery = await pinDelivery(deliveryKey);
  const verifier = await createPinSecurity(secret);
  const outcome = await db.transact<{ error: true } | { pin: string; pinVersion: number; walletId: string }>(async (read, readBatch) => {
    const order = await readOrder(read, id, version);
    const source = order.easyOrders;
    if (order.review?.pending || !source || !normalizeProfilePhone(order.phone) || !order.customer ||
      !['pending', 'confirmed', 'paid', 'processing', 'waiting_for_pickup'].includes(source.status)) conflict();
    const quantity = source.items.reduce((sum, item) => sum + (item.walletRequired === false ? 0 : item.quantity), 0);
    if (!source.items.length || source.items.some(item => !Number.isSafeInteger(item.quantity) || item.quantity < 1) ||
      quantity > 20 || order.walletIds.length >= quantity) conflict();
    const wallet = await read('wallets', walletId);
    const activation = await read('activationSecrets', walletId);
    const encrypted = await read('activationDeliveries', walletId);
    if (!wallet || wallet.publicId !== walletId || wallet.orderId || !wallet.isEnabled ||
      wallet.ownerUid !== null || wallet.lifecycleStatus !== 'unactivated' ||
      (wallet.pinVersion ?? 0) !== pinVersion || activation?.consumed || wallet.pinStatus === 'consumed') conflict();
    const credentialWrites: Write[] = [];
    let nextVersion = pinVersion;
    let pin: string;
    const firstIssue = !activation && (!encrypted || encrypted.pinVersion < pinVersion) && (wallet.pinStatus ?? 'notIssued') === 'notIssued' && !input.originalPin;
    if (firstIssue || input.reissue || input.originalPin) {
      const rateId = 'admin-pin:' + walletId;
      const rate = await read('rateLimits', rateId);
      const sameWindow = !!rate && Date.now() - Date.parse(rate.windowStartedAt) < 900000;
      if (sameWindow && rate.count >= 5) throw new ApiError('RATE_LIMITED');
      credentialWrites.push({ kind: rate ? 'patch' : 'create', collection: 'rateLimits', id: rateId,
        data: { count: sameWindow ? rate!.count + 1 : 1 }, ...(!sameWindow && { serverTimes: ['windowStartedAt'] }) });
      if (firstIssue || input.reissue) {
        pin = generatePin();
        while (activation && await verifier.matches(walletId, pin, activation.pinVerifier)) pin = generatePin();
        nextVersion++;
        credentialWrites.push({ kind: activation ? 'patch' : 'create', collection: 'activationSecrets', id: walletId,
          data: { pinVerifier: await verifier.verifier(walletId, pin), consumed: false, consumedAt: null,
            failedAttempts: activation?.failedAttempts ?? 0, lockedUntil: activation?.lockedUntil ?? null },
          serverTimes: ['generatedAt'] });
      } else {
        pin = input.originalPin as string;
        if (!activation || wallet.pinStatus !== 'issued' || !await verifier.matches(walletId, pin, activation.pinVerifier))
          return { writes: credentialWrites, result: { error: true as const } };
      }
      credentialWrites.push({ kind: encrypted ? 'patch' : 'create', collection: 'activationDeliveries', id: walletId,
        data: await delivery.encrypt(walletId, nextVersion, pin), serverTimes: ['updatedAt'] });
    } else {
      if (activation && wallet.pinStatus === 'issued' && (!encrypted || encrypted.pinVersion !== pinVersion)) throw new ApiError('LEGACY_PIN_REQUIRED');
      if (!activation || wallet.pinStatus !== 'issued' || !encrypted) conflict();
      pin = await delivery.decrypt(walletId, pinVersion, encrypted);
      if (!await verifier.matches(walletId, pin, activation.pinVerifier)) conflict();
    }
    const update = { orderId: id, pinVersion: nextVersion, pinStatus: 'issued' as const };

    const walletIds = [...order.walletIds, walletId];
    const writes: Write[] = [...credentialWrites,
      { kind: 'patch', collection: 'wallets', id: walletId, data: update, serverTimes: ['updatedAt'] },
      { kind: 'create', collection: 'orderAssignments', id: crypto.randomUUID(),
        data: { orderId: id, walletId, administratorUid: uid, credentialAction: firstIssue ? 'issued' : input.reissue ? 'reissued' : input.originalPin ? 'verified' : 'retrieved' }, serverTimes: ['createdAt'] },
      ...await projectOrder({ read, readBatch }, order, { walletIds }, { wallet: { ...wallet, ...update }, uid }),
    ];
    return { writes, result: { pin, pinVersion: nextVersion, walletId } };
  });
  if ('error' in outcome) throw new ApiError('INVALID_PIN');
  return outcome;
}
