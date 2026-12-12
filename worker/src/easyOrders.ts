import { integrationDefaults } from '../../shared/integration';
import { recordIntegrationEvent } from './integration';
import { duplicateReview } from './duplicateReview';
import { FirestoreError } from './firebase/client';
import { normalizeContactEmail, normalizeProfilePhone, normalizeProfileText } from '../../shared/profile';
import type { Env } from './env';
import type { Firestore, Write } from './firebase/client';
import type { OrderDocument } from './firebase/models';
import { ApiError } from './http';
import { conflict, digest, emptyCounts, projectOrder } from './orderState';
import { invalid, readJson } from './validation';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const unavailable = () => new ApiError('UNAVAILABLE');
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function text(value: unknown, limit = 160) { return normalizeProfileText(value, limit) || ''; }
function money(value: unknown) {
  return typeof value === 'number' && value >= 0 && value <= Number.MAX_SAFE_INTEGER ? value : null;
}
// Canonical UTC strings preserve the provider's sub-millisecond ordering.
function revision(value: unknown) {
  if (typeof value !== 'string') return '';
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(Z|[+-]\d\d:\d\d)$/.exec(value);
  if (!match) return '';
  const instant = Date.parse(match[1]! + match[3]!);
  if (!Number.isFinite(instant)) return '';
  return new Date(instant).toISOString().slice(0, 19) + '.' + (match[2] || '').padEnd(9, '0') + 'Z';
}

async function matches(value: string, configured?: string) {
  if (!configured || !value || value.length > 2048) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(configured), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign','verify']);
  const challenge = encoder.encode('savi-easyorders-webhook');
  const candidate = await crypto.subtle.importKey('raw', encoder.encode(value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.verify('HMAC', key, await crypto.subtle.sign('HMAC', candidate, challenge), challenge);
}

async function currentOrder(id: string, key?: string) {
  if (!key) throw unavailable();
  try {
    const response = await fetch('https://api.easy-orders.net/api/v1/external-apps/orders/' + id, {
      headers: { 'Api-Key': key }, redirect: 'manual', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw unavailable();
    return object(await readJson(response, 262144));
  } catch { throw unavailable(); }
}

export async function receiveEasyOrders(request: Request, env: Env, connect: () => Firestore) {
  if (!env.EASYORDERS_STORE_ID || !uuid.test(env.EASYORDERS_STORE_ID) || !env.EASYORDERS_WEBHOOK_SECRET) throw unavailable();
  const supplied = request.headers.get('secret') || '';
  const [creation, status] = await Promise.all([matches(supplied, env.EASYORDERS_WEBHOOK_SECRET),
    matches(supplied, env.EASYORDERS_STATUS_SECRET || env.EASYORDERS_WEBHOOK_SECRET)]);
  if (!creation && !status) throw new ApiError('FORBIDDEN');
  try {
    const body = object(await readJson(request, 262144));
    const update = body.event_type === 'order-status-update';
    if (body.event_type !== undefined && !update) return invalid();
    if (update ? !status : !creation) throw new ApiError('FORBIDDEN');
    const externalId = text(update ? body.order_id : body.id).toLowerCase();
    if (!uuid.test(externalId)) return invalid();
    if (update && (!text(body.old_status) || !text(body.new_status))) return invalid();
    const order = update ? await currentOrder(externalId, env.EASYORDERS_READ_API_KEY) : body;
    if (update && (!revision(order.updated_at) || !text(order.status))) throw unavailable();
    const storeId = env.EASYORDERS_STORE_ID.toLowerCase();
    if (text(order.store_id).toLowerCase() !== storeId || text(order.id).toLowerCase() !== externalId) throw new ApiError('FORBIDDEN');
    const items = Array.isArray(order.cart_items) ? order.cart_items : [];
    if (items.length > 200) return invalid();
    const source = {
      externalId, storeId, status: text(order.status), revision: revision(order.updated_at), orderedAt: revision(order.created_at),
      alternatePhone: normalizeProfilePhone(order.phone_alt) || '', governorate: text(order.government), city: text(order.city),
      address: text(order.address, 1000), total: money(order.total_cost), shipping: money(order.shipping_cost), payment: text(order.payment_method),
      items: items.map(raw => {
        const item = object(raw), product = object(item.product), variant = object(item.variant);
        const props = Array.isArray(variant.variation_props) ? variant.variation_props : [];
        return { walletRequired: true, lineId: text(item.id), productId: text(item.product_id), variantId: text(item.variant_id),
          sku: text(variant.taager_code) || text(product.sku), name: text(product.name),
          variant: props.slice(0, 16).map(v => text(object(v).variation_prop)).filter(Boolean).join(' / '),
          quantity: Number.isSafeInteger(item.quantity) && Number(item.quantity) > 0 ? Number(item.quantity) : 0 };
      }),
    };
    const contact = { customer: text(order.full_name, 80), phone: normalizeProfilePhone(order.phone) || '',
      notes: normalizeProfileText(order.note, 500, true) || '', email: normalizeContactEmail(order.email) || '' };
    const id = await digest(JSON.stringify(['easyorders', storeId, externalId]));
    const eventType = update ? 'order-status-update' : 'order-created';
    const eventId = await digest(JSON.stringify([id, eventType, source, contact]));
    const db = connect();
    const result = await db.transact(async (read, readBatch) => {
      if (await read('webhookEvents', eventId)) return { writes: [], result: { accepted: true } };
      const prior = await read('orders', id);
      if (prior && (prior.easyOrders?.storeId !== storeId || prior.easyOrders.externalId !== externalId)) conflict();
      const fresh = !prior || Boolean(source.revision && source.revision > prior.easyOrders!.revision);
      const writes: Write[] = [];
      if (fresh) {
        const settings = await read('integrationSettings', 'easyorders') ?? integrationDefaults;
        const products = settings.walletProducts.split(/\s+/).filter(Boolean);
        for (const item of source.items) {
          const existing = prior?.easyOrders?.items.find(previous => previous.productId === item.productId && previous.variantId === item.variantId);
          item.walletRequired = existing ? existing.walletRequired !== false : !products.length || products.includes(item.productId);
        }
        const initial = { id, reference: externalId, walletIds: [], delivery: 'preparing' as const, createdBy: 'easyorders', ...contact };
        const baseline: OrderDocument = prior || { ...initial, version: 0, counts: emptyCounts(), filterKeys: [], updatedBy: '', createdAt: '', updatedAt: '' };
        const duplicate = !prior ? await duplicateReview(read, source, contact.phone, id) : undefined;
        if (duplicate) writes.push(...duplicate.writes);
        const review = duplicate && { pending: !!duplicate.related.length || !!duplicate.saturated, related: duplicate.related, reason: duplicate.saturated ? 'capacity' : 'similarOrder' };
        const changes = { ...(prior ? contact : initial), easyOrders: source, ...(review && { review }) };
        writes.push(...await projectOrder({ read, readBatch }, baseline, changes, { create: !prior, uid: 'easyorders' }));
      }
      writes.push({ kind: 'create', collection: 'webhookEvents', id: eventId,
        data: { orderId: id, eventType, outcome: fresh ? 'applied' : 'superseded', revision: source.revision }, serverTimes: ['createdAt'] });
      return { writes, result: { accepted: true } };
    }).catch(async error => {
      if (error instanceof FirestoreError && (error.code === 'CONFLICT' || error.code === 'ABORTED') &&
        await db.read('webhookEvents', eventId)) return { accepted: true };
      throw error;
    });
    await recordIntegrationEvent(db, 'accepted').catch(() => undefined);
    return result;
  } catch (error) {
    await recordIntegrationEvent(connect(), 'failed').catch(() => undefined);
    throw error;
  }
}
