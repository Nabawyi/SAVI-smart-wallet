import { closedDelivery, type Delivery, type LinkedWallet, type OrderCounts, type OrderState } from '../../shared/orders';
import { normalizeProfilePhone } from '../../shared/profile';
import type { Firestore, Write } from './firebase/client';
import type { OrderDocument, WalletDocument } from './firebase/models';
import { ApiError } from './http';

type Reader = Pick<Firestore, 'read' | 'readBatch'>;
export type OrderGuard = { id: string; version: number };
export const emptyCounts = (): OrderCounts => ({ awaitingDelivery: 0, awaitingPin: 0, sent: 0, activated: 0 });
const metrics = Object.keys(emptyCounts()) as (keyof OrderCounts)[];

export function conflict(): never { throw new ApiError('CONFLICT'); }

export async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes, 0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function folded(value: string) { return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase(); }
export async function searchToken(text: string) {
  return text ? digest(normalizeProfilePhone(text) || folded(text)) : '';
}

export function linkedWallet(wallet: WalletDocument, delivery: Delivery): LinkedWallet {
  const activated = wallet.lifecycleStatus === 'activated';
  const sentChannel = wallet.sentVersion != null && wallet.sentVersion === wallet.pinVersion ? wallet.sentChannel ?? null : null;
  let state: OrderState;
  if (activated) state = 'activated';
  else if (!wallet.isEnabled) state = 'disabled';
  else if (delivery === 'cancelled' || delivery === 'returned') state = delivery;
  else if (delivery !== 'delivered') state = 'awaitingDelivery';
  else if (wallet.pinStatus !== 'issued') state = 'awaitingPin';
  else state = sentChannel ? 'sent' : 'issued';
  return { id: wallet.publicId, state, activated, enabled: wallet.isEnabled, pinStatus: wallet.pinStatus ?? 'notIssued',
    pinVersion: wallet.pinVersion ?? 0, sentChannel };
}

export async function readOrder(read: Firestore['read'], id: string, version?: number) {
  const record = await read('orders', id);
  if (!record || record.id !== id) throw new ApiError('NOT_FOUND');
  if (version !== undefined && version !== record.version) conflict();
  return record;
}

export async function orderWallets(db: Reader, order: OrderDocument, changed?: WalletDocument) {
  const ids = order.walletIds.filter(id => id !== changed?.publicId);
  const records = ids.length ? await db.readBatch(ids.map(id => ({ collection: 'wallets' as const, id }))) : [];
  return order.walletIds.map(id => {
    const wallet = id === changed?.publicId ? changed : records[ids.indexOf(id)];
    if (!wallet || wallet.publicId !== id || wallet.orderId !== order.id) return conflict();
    return linkedWallet(wallet, order.easyOrders ? (['canceled', 'refunded', 'returning_from_delivery'].includes(order.easyOrders.status) ? 'cancelled' : activationDeliveryAllowed(order) ? 'delivered' : order.delivery) : order.delivery);
  });
}

export async function summary(db: Pick<Firestore,'readBatch'>) {
  const shards = await db.readBatch(Array.from({ length: 8 }, (_, i) => ({ collection: 'orderTotals' as const, id: String(i) })));
  const total = emptyCounts();
  for (const shard of shards) if (shard) for (const key of metrics) total[key] += shard[key];
  return total;
}

// Rebuild this bounded order's search projection and apply only its change to a summary shard.
export async function projectOrder(db: Reader, order: OrderDocument, changes: Partial<OrderDocument>,
  options: { create?: boolean; wallet?: WalletDocument; uid?: string } = {}): Promise<Write[]> {
  const next = { ...order, ...changes };
  const wallets = await orderWallets(db, next, options.wallet);
  const counts = emptyCounts();
  counts.awaitingDelivery = Number(next.delivery === 'preparing' || next.delivery === 'shipped');
  for (const wallet of wallets) {
    if (wallet.state === 'awaitingPin' || wallet.state === 'activated') counts[wallet.state]++;
    if (wallet.sentChannel) counts.sent++;
  }
  const states = new Set<string>(['', ...wallets.map(w => w.state)]);
  if (next.review?.pending) states.add('needsReview');
  if (closedDelivery(next.delivery)) states.add(next.delivery);
  if (counts.awaitingDelivery) states.add('awaitingDelivery');
  const tokens = await Promise.all(['', next.reference, next.customer, next.phone, ...next.walletIds, ...folded(next.customer).split(' ')].map(searchToken));
  const filterKeys = new Set<string>();
  for (const token of tokens) for (const delivery of ['', next.delivery]) for (const state of states) {
    filterKeys.add([token, delivery, state].join('|'));
  }
  const writes: Write[] = [{ kind: options.create ? 'create' : 'patch', collection: 'orders', id: order.id,
    data: { ...changes, version: order.version + 1, counts, filterKeys: [...filterKeys], ...(options.uid && { updatedBy: options.uid }) },
    serverTimes: options.create ? ['createdAt','updatedAt'] : ['updatedAt'] }];
  if (metrics.some(key => counts[key] !== order.counts[key])) {
    const shard = String(parseInt(order.id.slice(0, 2), 16) % 8);
    const previous = await db.read('orderTotals', shard);
    const totals = { ...(previous ?? emptyCounts()) };
    for (const key of metrics) totals[key] += counts[key] - order.counts[key];
    writes.push({ kind: previous ? 'patch' : 'create', collection: 'orderTotals', id: shard, data: totals });
  }
  return writes;
}

export async function projectLinkedChange(db: Reader, wallet: WalletDocument, uid?: string, checkedOrder?: OrderDocument) {
  if (!wallet.orderId) return [];
  const order = checkedOrder ?? await readOrder(db.read, wallet.orderId);
  if (order.id !== wallet.orderId || !order.walletIds.includes(wallet.publicId)) return conflict();
  return projectOrder(db, order, {}, { wallet, uid });
}

export function activationDeliveryAllowed(order: OrderDocument) {
  return !order.review?.pending && (order.easyOrders ? ['pending', 'confirmed', 'paid', 'processing', 'waiting_for_pickup', 'in_delivery', 'delivered'].includes(order.easyOrders.status) : order.delivery === 'delivered');
}
