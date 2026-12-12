import { prepareOrderDelivery } from './orderDelivery';
import { closedDelivery, deliveryStates, maxOrderWallets, orderIdPattern, orderStates } from '../../shared/orders';
import type { Delivery, OrderDetails, OrderRow } from '../../shared/orders';
import { normalizeContactEmail, normalizeProfilePhone, normalizeProfileText } from '../../shared/profile';
import type { Firestore, TransactionWrite } from './firebase/client';
import type { OrderDocument, WalletDocument } from './firebase/models';
import { ApiError } from './http';
import { activationDeliveryAllowed, conflict, digest, emptyCounts, folded, orderWallets, projectOrder, readOrder, searchToken, summary } from './orderState';
import { boundedInteger, exactObject, invalid, readJson, walletIdentifier } from './validation';
import { assignImportedWallet } from './importedAssignment';
import { issueWalletPin } from './wallets';
import { pinDelivery } from './security/pinDelivery';
import { createPinSecurity } from './security/pins';

const contactFields = ['customer','phone','email','notes'];
function contact(input: Record<string, unknown>) {
  const customer = normalizeProfileText(input.customer, 80);
  const phone = normalizeProfilePhone(input.phone);
  const email = normalizeContactEmail(input.email === undefined ? '' : input.email);
  const notes = normalizeProfileText(input.notes === undefined ? '' : input.notes, 500, true);
  if (!customer || !phone || email === null || notes === null) return invalid();
  return { customer, phone, email, notes };
}

function version(value: unknown) { return boundedInteger(value, 0, Number.MAX_SAFE_INTEGER - 1); }
function orderId(value: unknown) {
  if (typeof value !== 'string' || !orderIdPattern.test(value)) return invalid();
  return value;
}
function deliveryStatus(value: unknown) {
  if (!deliveryStates.includes(value as Delivery)) return invalid();
  return value as Delivery;
}

async function createOrder(db: Firestore, body: unknown, uid: string) {
  const input = exactObject(body, ['reference', ...contactFields], ['reference','customer','phone']);
  const details = contact(input);
  const reference = normalizeProfileText(input.reference, 64);
  if (!reference || !folded(reference)) return invalid();
  const id = await digest(folded(reference));
  return db.transact(async (read, readBatch) => {
    if (await read('orders', id)) conflict();
    const data = { ...details, reference, id, delivery: 'preparing' as const, walletIds: [], createdBy: uid };
    const initial: OrderDocument = { ...data, version: 0, counts: emptyCounts(), filterKeys: [], createdAt: '', updatedAt: '', updatedBy: uid };
    return { writes: await projectOrder({ read, readBatch }, initial, data, { create: true, uid }), result: { id } };
  });
}

async function list(db: Firestore, body: unknown) {
  const input = exactObject(body, ['search','delivery','state','cursor'], []);
  const search = normalizeProfileText(input.search === undefined ? '' : input.search, 80);
  if (search === null) return invalid();
  const delivery = input.delivery === undefined || input.delivery === '' ? '' : deliveryStatus(input.delivery);
  const state = input.state === undefined ? '' : input.state;
  if (state !== '' && !orderStates.some(s => s === state)) return invalid();
  const key = [await searchToken(search), delivery, state].join('|');
  const rows = await db.searchOrders(key, input.cursor === undefined ? undefined : orderId(input.cursor));
  const orders: OrderRow[] = rows.slice(0, 20).map(({ id, reference, customer, phone, delivery, walletIds, updatedAt, filterKeys, counts, easyOrders, review }) => {
    const required = easyOrders?.items.reduce((n, item) => n + (item.walletRequired === false ? 0 : item.quantity), 0) ?? Math.max(1, walletIds.length);
    const category = review?.pending || !required || required > 20 || !phone ? 'needsReview'
      : walletIds.length < required ? 'newOrder' : counts.activated >= required ? 'complete' : counts.sent >= required ? 'awaiting' : 'ready';
    return { category, required, activatedCount: counts.activated, ...(easyOrders && {providerStatus: easyOrders.status}),
    id, reference, customer, phone, delivery, updatedAt, walletCount: walletIds.length,
    states: orderStates.filter(state => filterKeys.includes(`||${state}`)),
  }; });
  return { orders, nextCursor: rows.length > 20 ? orders[19]!.id : null };
}

async function details(db: Firestore, id: string): Promise<OrderDetails> {
  return db.transact(async (read, readBatch) => {
    const order = await readOrder(read, id);
    const { reference, customer, phone, email, notes, delivery, version, createdAt, updatedAt } = order;
    const wallets = await orderWallets({ read, readBatch }, order);
    const imported = order.easyOrders && { status: order.easyOrders.status, items: order.easyOrders.items.map(({ name, variant, quantity, walletRequired }) => ({ name, variant, quantity, walletRequired: walletRequired !== false })) };
    return { writes: [], result: { ...(imported && { imported }), ...(order.review && { review: { pending: order.review.pending, related: order.review.related, reason: order.review.reason } }), id, reference, customer, phone, email, notes, delivery, version, createdAt, updatedAt, wallets } };
  });
}

async function edit(db: Firestore, id: string, body: unknown, uid: string) {
  const input = exactObject(body, [...contactFields, 'version','delivery'], ['version']);
  const changes: Partial<OrderDocument> = 'delivery' in input ? { delivery: deliveryStatus(input.delivery) } : contact(exactObject(input, [...contactFields,'version']));
  if ('delivery' in input && Object.keys(input).length !== 2) return invalid();
  return db.transact(async (read, readBatch) => {
    const order = await readOrder(read, id, version(input.version));
    if (order.easyOrders || closedDelivery(order.delivery)) conflict();
    if (changes.delivery && order.delivery === 'delivered' && !closedDelivery(changes.delivery)) conflict();
    if (!changes.delivery && order.walletIds.length) {
      const wallets = await orderWallets({ read, readBatch }, order);
      if (wallets.some(w => w.pinStatus !== 'notIssued') &&
        ('customer' in changes && (changes.customer !== order.customer || changes.phone !== order.phone || changes.email !== order.email))) conflict();
    }
    return { writes: await projectOrder({ read, readBatch }, order, changes, { uid }), result: { id } };
  });
}

async function changeWallet(db: Firestore, id: string, action: string, body: unknown, uid: string) {
  const keys = ['version','walletId','pinVersion'];
  if (action === 'release') keys.push('recovered');
  if (action === 'confirm-sent') keys.push('channel');
  const input = exactObject(body, keys);
  const walletId = walletIdentifier(input.walletId);
  const pinVersion = version(input.pinVersion);
  if (action === 'release' && input.recovered !== true) return invalid();
  const channel = input.channel;
  if (action === 'confirm-sent' && channel !== 'whatsapp' && channel !== 'email') return invalid();
  return db.transact(async (read, readBatch) => {
    const order = await readOrder(read, id, version(input.version));
    if (order.easyOrders && action !== 'confirm-sent' && action !== 'release') conflict();
    const wallet = await read('wallets', walletId);
    if (!wallet || wallet.publicId !== walletId) throw new ApiError('NOT_FOUND');
    if ((wallet.pinVersion ?? 0) !== pinVersion) conflict();
    const writes: TransactionWrite[] = [];
    let walletIds = order.walletIds;
    let update: Partial<WalletDocument>;
    if (action === 'confirm-sent') {
      if (wallet.orderId !== id || !walletIds.includes(walletId) || !wallet.isEnabled || !activationDeliveryAllowed(order) ||
        !['issued','consumed'].includes(wallet.pinStatus ?? '') || !pinVersion ||
        wallet.sentVersion === pinVersion || (channel === 'email' && !order.email)) conflict();
      update = { sentBy: uid, sentVersion: pinVersion, sentChannel: channel === 'email' ? 'email' : 'whatsapp' };
    } else {
      if (wallet.lifecycleStatus !== 'unactivated' || wallet.ownerUid !== null) conflict();
      const release = action === 'release';
      if (release) {
        if (!(order.easyOrders ? ['canceled', 'refunded'].includes(order.easyOrders.status) : closedDelivery(order.delivery)) || wallet.orderId !== id || !walletIds.includes(walletId)) conflict();
        walletIds = walletIds.filter(value => value !== walletId);
        writes.push({ kind: 'create', collection: 'orderReleases', id: crypto.randomUUID(),
          data: { orderId: id, walletId, administratorUid: uid, pinVersion }, serverTimes: ['createdAt'] });
      } else {
        if (closedDelivery(order.delivery) || !wallet.isEnabled || wallet.orderId || walletIds.includes(walletId) || walletIds.length >= maxOrderWallets) conflict();
        walletIds = [...walletIds, walletId];
      }
      const secret = await read('activationSecrets', walletId);
      if (secret?.consumed || wallet.pinStatus === 'consumed') conflict();
      if (secret) writes.push({ kind: 'withdrawPin', collection: 'activationSecrets', id: walletId });
      update = { orderId: release ? null : id, pinStatus: 'notIssued', pinVersion: pinVersion + 1,
        sentChannel: null, sentBy: null, sentVersion: null, sentAt: null };
    }
    writes.push({ kind: 'patch', collection: 'wallets', id: walletId, data: update,
      serverTimes: action === 'confirm-sent' ? ['updatedAt','sentAt'] : ['updatedAt'] });
    writes.push(...await projectOrder({ read, readBatch }, order, { walletIds }, { wallet: { ...wallet, ...update }, uid }));
    return { writes, result: { id } };
  });
}

export const orderPath = /^\/api\/admin\/orders(?:\/(search|summary|[a-f0-9]{32})(?:\/(review|prepare-delivery|assign-imported|link|release|confirm-sent|generate-pin|regenerate-pin|delivery-pin))?)?$/;
export function orderMethod(match: RegExpExecArray, method: string) {
  if (match[1] === 'summary') return 'GET';
  if (match[1] && orderIdPattern.test(match[1]) && !match[2]) return method === 'PATCH' ? 'PATCH' : 'GET';
  return 'POST';
}

export async function orderRoute(db: Firestore, match: RegExpExecArray, request: Request, uid: string, secret?: string, deliveryKey?: string) {
  const [, target, action] = match;
  if (!action && target === 'summary') return summary(db);
  if (action && !orderIdPattern.test(target ?? '')) return invalid();
  if (!action && request.method === 'GET') return details(db, orderId(target));
  const body = await readJson(request);
  if (!target) return createOrder(db, body, uid);
  if (target === 'search') return list(db, body);
  const id = orderId(target);
  if (!action) return edit(db, id, body, uid);
  if (action === 'assign-imported') return assignImportedWallet(db, id, body, uid, secret, deliveryKey);
  if (action === 'review') {
    const input = exactObject(body, ['version', 'decision']);
    if (input.decision !== 'approve' && input.decision !== 'dismiss') return invalid();
    return db.transact(async (read, readBatch) => {
      const order = await readOrder(read, id, version(input.version));
      if (!order.review?.pending) conflict();
      const review = { ...order.review, pending: false, decision: String(input.decision), decidedBy: uid };
      return { writes: await projectOrder({ read, readBatch }, order, { review }, { uid }), result: { id } };
    });
  }
  if (action === 'prepare-delivery') {
    const input = exactObject(body, ['version']);
    return prepareOrderDelivery(db, id, version(input.version), secret, deliveryKey);
  }
  if (action === 'delivery-pin') {
    const input = exactObject(body, ['version', 'walletId', 'pinVersion']);
    const walletId = walletIdentifier(input.walletId);
    const expected = version(input.pinVersion);
    const delivery = await pinDelivery(deliveryKey);
    const verifier = await createPinSecurity(secret);
    return db.transact(async (read) => {
      const order = await readOrder(read, id, version(input.version));
      const wallet = await read('wallets', walletId);
      const activation = await read('activationSecrets', walletId);
      const encrypted = await read('activationDeliveries', walletId);
      if (!activationDeliveryAllowed(order) || !order.walletIds.includes(walletId) || wallet?.orderId !== id ||
        !wallet.isEnabled || wallet.ownerUid !== null || wallet.lifecycleStatus !== 'unactivated' ||
        wallet.pinStatus !== 'issued' || wallet.pinVersion !== expected || !activation || activation.consumed || !encrypted) conflict();
      const pin = await delivery.decrypt(walletId, expected, encrypted);
      if (!await verifier.matches(walletId, pin, activation.pinVerifier)) conflict();
      return { writes: [], result: { pin, pinVersion: expected } };
    });
  }
  if (action === 'generate-pin' || action === 'regenerate-pin') {
    const regenerate = action === 'regenerate-pin';
    const input = exactObject(body, ['version','walletId','pinVersion', ...(regenerate ? ['confirm'] : [])]);
    if (regenerate && input.confirm !== true) return invalid();
    return issueWalletPin(db, walletIdentifier(input.walletId), regenerate ? version(input.pinVersion) : null, secret,
      { id, version: version(input.version), pinVersion: version(input.pinVersion), uid }, deliveryKey);
  }
  return changeWallet(db, id, action, body, uid);
}
