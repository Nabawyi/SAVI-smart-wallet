import { pinDelivery } from './security/pinDelivery';
import { generationChunkSize } from '../../shared/wallets';
import type { AdminWallet, PublicCard, WalletPage, WalletStats } from '../../shared/wallets';
import { FirestoreError } from './firebase/client';
import type { Firestore, WalletCursor, WalletFilter, Write } from './firebase/client';
import type { WalletDocument, WalletGenerationDocument } from './firebase/models';
import { ApiError, success } from './http';
import { parsePersonal, parseRecovery } from './profile';
import { createPinSecurity, generatePin, generateWalletId } from './security/pins';
import { boundedInteger, boundedString, exactObject, invalid, readJson, walletIdentifier, walletLifecycle, walletMode } from './validation';

import { conflict, projectLinkedChange, readOrder, type OrderGuard } from './orderState';

export function walletSummary(wallet: WalletDocument): AdminWallet {
  return {
    ...(wallet.orderId && { orderId: wallet.orderId }),
    publicId: wallet.publicId, lifecycleStatus: wallet.lifecycleStatus, isEnabled: wallet.isEnabled,
    mode: wallet.mode, batchId: wallet.batchId ?? null, batchLabel: wallet.batchLabel ?? '',
    createdAt: wallet.createdAt, activatedAt: wallet.activatedAt ?? null,
    pinStatus: wallet.pinStatus ?? 'notIssued', pinVersion: wallet.pinVersion ?? 0,
  };
}

async function findWallet(db: Pick<Firestore, 'read'>, id: string) {
  const wallet = await db.read('wallets', id);
  if (!wallet || wallet.publicId !== id) throw new ApiError('NOT_FOUND');
  return wallet;
}

function omitEmptyFields<T extends Record<string, string | unknown[]>>(profile: T): Partial<T> {
  return Object.fromEntries(Object.entries(profile).filter(([, value]) => value.length > 0)) as Partial<T>;
}

export async function publicCard(db: Pick<Firestore, 'read' | 'readPublicProfile'>, id: string) {
  const wallet = await findWallet(db, id);
  if (wallet.isEnabled !== true) return success({ state: 'disabled' });
  if (wallet.lifecycleStatus === 'unactivated') return success({ state: 'unactivated' });
  if (wallet.lifecycleStatus !== 'activated') throw new ApiError('NOT_FOUND');
  const mode = wallet.mode === 'lost' ? 'lost' : 'personal';
  const fallback: PublicCard = mode === 'lost' ? { state: 'activated', mode } : { state: 'activated' };
  if (!wallet.ownerUid || wallet.mode !== mode || wallet.publishedMode !== mode) return success(fallback);
  const sharedRecovery = mode === 'lost' && wallet.sharedLostProfile === true;
  const doc = await db.readPublicProfile(wallet.ownerUid, mode === 'personal' ? 'personal' : sharedRecovery ? 'sharedRecovery' : 'recovery');
  if (!doc || doc.uid !== wallet.ownerUid) return success(fallback);
  if (sharedRecovery) {
    const { phone, whatsapp, publicEmail, hiddenPersonalContacts } = parsePersonal(doc, true);
    return success({ state: 'activated', mode, profile: omitEmptyFields({
      recoveryPhone: hiddenPersonalContacts?.includes('phone') ? '' : phone,
      recoveryWhatsapp: hiddenPersonalContacts?.includes('whatsapp') ? '' : whatsapp,
      publicEmail: hiddenPersonalContacts?.includes('publicEmail') ? '' : publicEmail,
      rewardMessage: parseRecovery(doc, true).rewardMessage,
    }) });
  }
  if (mode === 'lost') {
    const { hiddenRecoveryContacts, ...profile } = parseRecovery(doc, true);
    for (const field of hiddenRecoveryContacts ?? []) profile[field] = '';
    return success({ state: 'activated', mode, profile: omitEmptyFields(profile) });
  }
  const { hiddenPersonalContacts, ...profile } = parsePersonal(doc, true);
  for (const field of hiddenPersonalContacts ?? []) profile[field] = '';
  profile.socialLinks = profile.socialLinks.flatMap(({ visible, platform, label, url }) =>
    visible === false ? [] : [{ platform, label, url }]);
  return success({ state: 'activated', mode, profile: omitEmptyFields(profile) });
}

export async function walletStats(db: Firestore): Promise<WalletStats> {
  const [total, activated, unactivated, lost, disabled, pinsIssued] = await Promise.all([
    db.countWallets(),
    db.countWallets({ field: 'lifecycleStatus', value: 'activated' }),
    db.countWallets({ field: 'lifecycleStatus', value: 'unactivated' }),
    db.countWallets({ field: 'mode', value: 'lost' }),
    db.countWallets({ field: 'isEnabled', value: false }),
    db.countWallets({ field: 'pinStatus', value: 'issued' }),
  ]);
  return { total, activated, unactivated, personal: Math.max(0, total - lost), lost, disabled, pinsIssued };
}

function readCursor(input: string): WalletCursor {
  const [createdAt, id, extra] = input.split('|');
  if (!createdAt || extra !== undefined
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(createdAt)
    || createdAt.startsWith('0000-') || !Number.isFinite(Date.parse(createdAt))
    || new Date(createdAt).toISOString().slice(0, 19) !== createdAt.slice(0, 19)) return invalid();
  return { createdAt, id: walletIdentifier(id) };
}

function filterBy(field: string | null, value: string | null): WalletFilter | undefined {
  if (field === null && value === null) return undefined;
  switch (field) {
    case 'batchId': return { field, value: walletIdentifier(value) };
    case 'mode': return { field, value: walletMode(value) };
    case 'lifecycleStatus': return { field, value: walletLifecycle(value) };
    case 'isEnabled':
      if (value === 'true' || value === 'false') return { field, value: value === 'true' };
      break;
    case 'pinStatus':
      if (value === 'notIssued' || value === 'issued' || value === 'consumed') return { field, value };
      break;
  }
  return invalid();
}

export async function walletList(db: Firestore, params: URLSearchParams): Promise<WalletPage> {
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length || keys.some((key) => !['id', 'filter', 'value', 'cursor', 'limit'].includes(key))) return invalid();
  const limitParam = params.get('limit');
  if (limitParam !== null && !/^\d{1,2}$/.test(limitParam)) return invalid();
  const limit = boundedInteger(limitParam === null ? 20 : Number(limitParam), 1, 25);
  const filter = filterBy(params.get('filter'), params.get('value'));
  const cursorParam = params.get('cursor');
  if (params.has('id')) {
    if (filter || cursorParam !== null) return invalid();
    const id = walletIdentifier(params.get('id'));
    const wallet = await db.read('wallets', id);
    return { wallets: wallet?.publicId === id ? [walletSummary(wallet)] : [], nextCursor: null };
  }
  const rows = await db.listWallets(limit + 1, filter, cursorParam === null ? undefined : readCursor(cursorParam));
  const last = rows[limit - 1];
  return {
    wallets: rows.slice(0, limit).map(walletSummary),
    nextCursor: rows.length > limit && last ? `${last.createdAt}|${last.publicId}` : null,
  };
}

export async function generateWallets(db: Firestore, request: Request, administratorUid: string) {
  const input = exactObject(await readJson(request), ['requestId', 'batchId', 'batchLabel', 'quantity'], ['requestId', 'batchId', 'quantity']);
  const requestId = walletIdentifier(input.requestId);
  const batchId = walletIdentifier(input.batchId);
  const batchLabel = input.batchLabel === undefined ? '' : boundedString(input.batchLabel, 0, 64).trim();
  if (/[\p{Cc}\p{Cf}]/u.test(batchLabel)) return invalid();
  const quantity = boundedInteger(input.quantity, 1, generationChunkSize);
  const replay = (receipt: WalletGenerationDocument) => {
    if (receipt.administratorUid !== administratorUid || receipt.batchId !== batchId
      || receipt.batchLabel !== batchLabel || receipt.walletIds.length !== quantity) throw new ApiError('CONFLICT');
    return { batchId, walletIds: receipt.walletIds };
  };

  const existing = await db.read('walletGenerations', requestId);
  if (existing) return replay(existing);
  for (let attempt = 0; attempt < 2; attempt++) {
    const walletIds = Array.from({ length: quantity }, generateWalletId);
    if (new Set(walletIds).size !== quantity) continue;
    try {
      await db.commit([{
        kind: 'create', collection: 'walletGenerations', id: requestId,
        data: { administratorUid, batchId, batchLabel, walletIds }, serverTimes: ['createdAt'],
      }, ...walletIds.map((publicId): Write => ({
        kind: 'create', collection: 'wallets', id: publicId,
        data: { publicId, ownerUid: null, lifecycleStatus: 'unactivated', isEnabled: true,
          mode: 'personal', batchId, batchLabel, activatedAt: null, pinStatus: 'notIssued' },
        serverTimes: ['createdAt', 'updatedAt'],
      }))]);
      return { batchId, walletIds };
    } catch (error) {
      if (!(error instanceof FirestoreError) || error.code !== 'CONFLICT') throw error;
      const concurrent = await db.read('walletGenerations', requestId);
      if (concurrent) return replay(concurrent);
    }
  }
  throw new ApiError('CONFLICT');
}

export async function issueWalletPin(db: Firestore, id: string, expectedVersion: number | null, secret: string | undefined,
  guard?: OrderGuard & { pinVersion: number; uid: string }, deliveryKey?: string) {
  const security = await createPinSecurity(secret);
  const rateId = `pin-regeneration:${id}`;
  const regenerate = expectedVersion !== null;
  const candidate = generatePin();
  const candidateVerifier = await security.verifier(id, candidate);
  return db.transact(async (read, readBatch) => {
    const wallet = await read('wallets', id);
    if (!wallet || wallet.publicId !== id) throw new ApiError('NOT_FOUND');
    const pinVersion = wallet.pinVersion ?? 0;
    if ((wallet.orderId ?? null) !== (guard?.id ?? null) || (guard && guard.pinVersion !== pinVersion)) conflict();
    const order = guard ? await readOrder(read, guard.id, guard.version) : undefined;
    if (order && order.delivery !== 'delivered') conflict();
    if (wallet.lifecycleStatus !== 'unactivated' || wallet.ownerUid !== null || wallet.isEnabled !== true
      || (regenerate && expectedVersion !== pinVersion) || wallet.pinStatus === 'consumed'
      || (!regenerate && wallet.pinStatus === 'issued')) throw new ApiError('CONFLICT');
    const previous = await read('activationSecrets', id);
    if (previous?.consumed || Boolean(previous) !== regenerate) throw new ApiError('CONFLICT');

    const delivery = deliveryKey ? await pinDelivery(deliveryKey) : undefined;
    const previousDelivery = delivery ? await read('activationDeliveries', id) : null;
    const writes: Write[] = [];
    if (regenerate) {
      const rate = await read('rateLimits', rateId);
      const windowMs = 15 * 60_000;
      const sameWindow = Boolean(rate && Date.now() - Date.parse(rate.windowStartedAt) < windowMs);
      if (sameWindow && rate && rate.count >= 3) throw new ApiError('RATE_LIMITED');
      writes.push({ kind: rate ? 'patch' : 'create', collection: 'rateLimits', id: rateId,
        data: { count: sameWindow && rate ? rate.count + 1 : 1 },
        ...(!sameWindow && { serverTimes: ['windowStartedAt'] }) });
    }

    let pin = candidate;
    let pinVerifier = candidateVerifier;
    while (previous && pinVerifier === previous.pinVerifier) {
      pin = generatePin();
      pinVerifier = await security.verifier(id, pin);
    }
    writes.push({
      kind: previous ? 'patch' : 'create', collection: 'activationSecrets', id,
      data: previous ? { pinVerifier } : { pinVerifier, consumed: false, consumedAt: null, failedAttempts: 0, lockedUntil: null },
      serverTimes: ['generatedAt'],
    });
    if (delivery) writes.push({ kind: previousDelivery ? 'patch' : 'create', collection: 'activationDeliveries', id,
      data: await delivery.encrypt(id, pinVersion + 1, pin), serverTimes: ['updatedAt'] });
    const update = { pinStatus: 'issued' as const, pinVersion: pinVersion + 1,
      ...(order && { sentAt: null, sentVersion: null, sentChannel: null, sentBy: null }) };
    writes.push({ kind: 'patch', collection: 'wallets', id, data: update, serverTimes: ['updatedAt'] },
      ...await projectLinkedChange({ read, readBatch }, { ...wallet, ...update }, guard?.uid, order));
    return { writes, result: { pin, pinStatus: 'issued' as const, pinVersion: pinVersion + 1 } };
  });
}

export async function setAvailability(db: Firestore, id: string, enabled: boolean, uid?: string) {
  return db.transact(async (read, readBatch) => {
    const wallet = await findWallet({ read }, id);
    const writes: Write[] = wallet.isEnabled === enabled ? [] : [{
      kind: 'patch', collection: 'wallets', id, data: { isEnabled: enabled }, serverTimes: ['updatedAt'],
    }];
    if (writes.length) writes.push(...await projectLinkedChange({ read, readBatch }, { ...wallet, isEnabled: enabled }, uid));
    return { writes, result: walletSummary({ ...wallet, isEnabled: enabled }) };
  });
}

export async function walletDetails(db: Firestore, id: string) {
  return walletSummary(await findWallet(db, id));
}
