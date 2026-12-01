import { base64url } from 'jose';
import type { Firestore, Write } from '../firebase/client';
import type { RateLimitDocument } from '../firebase/models';
import { walletIdentifier } from '../validation';

const interval = 15 * 60_000;
const thresholds = [5, 10] as const;

async function hashKey(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return base64url.encode(new Uint8Array(digest));
}

export async function pinLimitKeys(walletId: string, uid: string): Promise<[string, string]> {
  return Promise.all([hashKey(`savi:pin-limit:v1:wallet:${walletIdentifier(walletId)}`), hashKey(`savi:pin-limit:v1:account:${uid}`)]);
}

export function profileWriteKey(uid: string) {
  return hashKey(`savi:profile-write:v1:${uid}`);
}

export function pinLockTime(records: readonly (RateLimitDocument | null)[]) {
  return Math.max(0, ...records.map((record) => Date.parse(record?.lockedUntil ?? '') || 0));
}

export function pinFailureWrites(keys: readonly [string, string], records: readonly (RateLimitDocument | null)[], now: number) {
  let lockedUntil = pinLockTime(records);
  let walletLockedUntil = pinLockTime([records[0] ?? null]);
  if (lockedUntil > now) return { writes: [], lockedUntil, walletLockedUntil };
  const writes = keys.map((id, index): Write => {
    const record = records[index];
    const reset = !record || now >= Date.parse(record.windowStartedAt) + interval
      || Boolean(record.lockedUntil && Date.parse(record.lockedUntil) <= now);
    const count = reset ? 1 : record.count + 1;
    const lock = count >= thresholds[index]! ? now + interval : 0;
    if (index === 0) walletLockedUntil = lock;
    lockedUntil = Math.max(lockedUntil, lock);
    return {
      kind: record ? 'patch' : 'create', collection: 'rateLimits', id,
      data: { count, lockedUntil: lock ? new Date(lock).toISOString() : null },
      ...(reset && { serverTimes: ['windowStartedAt'] }),
    };
  });
  return { writes, lockedUntil, walletLockedUntil };
}

export async function recordPinFailure(db: Pick<Firestore, 'transact'>, walletId: string, verifiedUid: string) {
  const keys = await pinLimitKeys(walletId, verifiedUid);
  return db.transact(async (read) => {
    const records = await Promise.all(keys.map((key) => read('rateLimits', key)));
    const now = Date.now();
    const { writes, lockedUntil } = pinFailureWrites(keys, records, now);
    return { writes, result: { locked: lockedUntil > now, retryAfterSeconds: Math.max(0, Math.ceil((lockedUntil - now) / 1000)) } };
  });
}
