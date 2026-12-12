import { integrationDefaults } from '../../shared/integration';
import type { Firestore, Write } from './firebase/client';
import type { OrderDocument } from './firebase/models';
import { digest, folded } from './orderState';

export async function duplicateReview(read: Firestore['read'], source: NonNullable<OrderDocument['easyOrders']>, phone: string, id: string) {
  const settings = await read('integrationSettings', 'easyorders') ?? integrationDefaults;
  const time = Date.parse(source.orderedAt);
  if (!phone || !Number.isFinite(time) || !source.items.length) return { writes: [] as Write[], related: [] as string[] };
  const products = new Map<string, number>();
  for (const item of source.items) {
    const key = JSON.stringify([item.productId, item.variantId]);
    products.set(key, (products.get(key) ?? 0) + item.quantity);
  }
  const signature = await digest(JSON.stringify([source.storeId, phone, [...products].sort(([a], [b]) => a.localeCompare(b))]));
  const day = Math.floor(time / 86400000);
  const buckets = await Promise.all([-1, 0, 1].map(offset => read('duplicateBuckets', signature + '-' + (day + offset))));
  const ids = [...new Set(buckets.flatMap(bucket => bucket?.orderIds ?? []))].filter(value => value !== id);
  const related: string[] = [];
  const candidates = await Promise.all(ids.map(candidateId => read('orders', candidateId)));
  for (const [index, candidate] of candidates.entries()) {
    const candidateId = ids[index]!;
    const prior = candidate?.easyOrders;
    if (!prior || candidate?.phone !== phone || ['canceled', 'refunded', 'returning_from_delivery'].includes(prior.status)) continue;
    const priorProducts = new Map<string, number>();
    for (const item of prior.items) {
      const key = JSON.stringify([item.productId, item.variantId]);
      priorProducts.set(key, (priorProducts.get(key) ?? 0) + item.quantity);
    }
    if (products.size !== priorProducts.size || [...products].some(([key, quantity]) => priorProducts.get(key) !== quantity)) continue;
    const difference = Math.abs(time - Date.parse(prior.orderedAt));
    const address = folded(source.address).replace(/[^\p{L}\p{N}]/gu, '');
    const priorAddress = folded(prior.address).replace(/[^\p{L}\p{N}]/gu, '');
    if (difference <= settings.duplicateMinutes * 60000 || difference <= settings.addressHours * 3600000 && address && address === priorAddress) related.push(candidateId);
  }
  const current = buckets[1];
  const orderIds = [...new Set([...(current?.orderIds ?? []), id])];
  const saturated = orderIds.length > 30 || buckets.some(bucket => bucket?.saturated);
  const writes: Write[] = [{ kind: current ? 'patch' : 'create', collection: 'duplicateBuckets', id: signature + '-' + day,
    data: { orderIds: orderIds.slice(-30), saturated: !!saturated } }];
  return { writes, related: related.slice(0, 20), saturated };
}
