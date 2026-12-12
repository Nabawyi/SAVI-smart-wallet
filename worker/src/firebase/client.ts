import type { IntegrationSettings } from '../../../shared/integration';
import type {
  ActivationSecretDocument, AdminDocument, RateLimitDocument, UserDocument, WalletDocument, WalletGenerationDocument,
} from './models';
import { decodeFields, encodeValue } from './values';
import type { Fields } from './values';
import type { ProfileSection } from '../../../shared/profile';
import { BackendUnavailable, fetchUpstream } from '../backendDiagnostics';

import type { OrderDocument } from './models';
import type { OrderCounts } from '../../../shared/orders';

interface Collections {
  integrationSettings: IntegrationSettings & { updatedBy?: string; updatedAt?: string };
  integrationEvents: { lastAccepted?: string; lastFailed?: string; recent: { at: string; outcome: 'accepted' | 'failed' }[] };
  duplicateBuckets: { orderIds: string[]; saturated: boolean };
  orderAssignments: { orderId: string; walletId: string; administratorUid: string; credentialAction?: string; createdAt: string };
  activationDeliveries: { keyId?: string; ciphertext: string; nonce: string; pinVersion: number; updatedAt: string };
  webhookEvents: { orderId: string; eventType: string; outcome: string; revision: string; createdAt: string };
  orders: OrderDocument;
  orderTotals: OrderCounts;
  orderReleases: { orderId: string; walletId: string; administratorUid: string; pinVersion: number; createdAt: string };
  users: UserDocument;
  wallets: WalletDocument;
  activationSecrets: ActivationSecretDocument;
  admins: AdminDocument;
  rateLimits: RateLimitDocument;
  walletGenerations: WalletGenerationDocument;
}

type Collection = keyof Collections;
type Field<C extends Collection> = keyof Collections[C] & string;
type Reference<C extends Collection> = { collection: C; id: string };
type BatchDocuments<R extends readonly Reference<Collection>[]> = {
  [K in keyof R]: R[K] extends Reference<infer C> ? Collections[C] | null : never;
};
type Create<C extends Collection> = { kind: 'create'; data: Partial<Collections[C]> };
type Patch<C extends Collection> = { kind: 'patch'; data: Partial<Collections[C]> };
export type Write = { [C in Collection]: Reference<C> & (Create<C> | Patch<C>) & { serverTimes?: Field<C>[] } }[Collection];
export type TransactionWrite = Write | { kind: 'withdrawPin'; collection: 'activationSecrets'; id: string };
type Document = { name: string; fields?: Fields };
type RestError = { error?: { status?: string } };

const fields = {
  integrationSettings: ['walletProducts', 'version', 'duplicateMinutes', 'addressHours', 'messageEn', 'messageAr', 'updatedBy', 'updatedAt'],
  integrationEvents: ['recent', 'lastAccepted', 'lastFailed'],
  duplicateBuckets: ['orderIds', 'saturated'],
  orderAssignments: ['orderId', 'walletId', 'administratorUid', 'credentialAction', 'createdAt'],
  activationDeliveries: ['keyId', 'ciphertext', 'nonce', 'pinVersion', 'updatedAt'],
  webhookEvents: ['orderId','eventType','outcome','revision','createdAt'],
  users: ['uid', 'accountEmail', 'fullName', 'professionalTitle', 'bio', 'phone', 'whatsapp', 'publicEmail', 'website', 'socialLinks', 'personalVersion', 'recoveryVersion',
    'recoveryName', 'recoveryPhone', 'recoveryWhatsapp', 'hiddenPersonalContacts', 'hiddenRecoveryContacts', 'rewardEnabled', 'rewardMessage', 'preferredLanguage', 'createdAt', 'updatedAt'],
  wallets: ['publicId', 'ownerUid', 'lifecycleStatus', 'isEnabled', 'mode', 'publishedMode', 'sharedLostProfile', 'modeVersion',
    'batchId', 'batchLabel', 'pinStatus', 'pinVersion', 'orderId', 'sentVersion', 'sentBy', 'sentChannel', 'sentAt', 'createdAt', 'activatedAt', 'updatedAt'],
  activationSecrets: ['pinVerifier', 'consumed', 'generatedAt', 'consumedAt', 'failedAttempts', 'lockedUntil'],
  orders: ['id','reference','customer','phone','email','notes','delivery','walletIds','version','createdAt','updatedAt','createdBy','updatedBy','counts','filterKeys','easyOrders','review'],
  orderTotals: ['awaitingDelivery','awaitingPin','sent','activated'],
  orderReleases: ['orderId','walletId','administratorUid','pinVersion','createdAt'],
  admins: ['uid', 'createdAt'],
  rateLimits: ['count', 'windowStartedAt', 'lockedUntil'],
  walletGenerations: ['administratorUid', 'batchId', 'batchLabel', 'walletIds', 'createdAt'],
} satisfies { [C in Collection]: Field<C>[] };

const immutable = new Set(['uid', 'publicId', 'createdAt', 'batchId', 'batchLabel']);
const timestamps = new Set(['createdAt', 'updatedAt', 'activatedAt', 'sentAt', 'generatedAt', 'consumedAt', 'lockedUntil', 'windowStartedAt']);

export class FirestoreError extends Error {
  constructor(readonly code: 'ABORTED' | 'CONFLICT' | 'UNAVAILABLE') { super(code); }
}

function reference(root: string, collection: Collection, id: string) {
  if (!Object.hasOwn(fields, collection) || !id || id.length > 160 || /[/%?#\u0000-\u001F\u007F]/.test(id)
    || id === '.' || id === '..' || /^__.*__$/.test(id)) throw new Error('invalid_document_reference');
  return `${root}/${collection}/${id}`;
}

function writeBody(root: string, write: TransactionWrite) {
  if (write.kind === 'withdrawPin') return { delete: reference(root, 'activationSecrets', write.id), currentDocument: { exists: true } };
  if (write.collection === 'admins') throw new Error('admin_writes_require_console');
  if (write.collection === 'walletGenerations' && write.kind !== 'create') throw new Error('read_only_document');
  const name = reference(root, write.collection, write.id);
  const allowed: readonly string[] = fields[write.collection];
  const entries = Object.entries(write.data);
  const transforms = write.serverTimes ?? [];
  const keys = [...entries.map(([field]) => field), ...transforms];
  if (!keys.length || new Set(keys).size !== keys.length
    || keys.some((field) => !allowed.includes(field) || (write.kind === 'patch' && immutable.has(field)))
    || transforms.some((field) => !timestamps.has(field))) throw new Error('invalid_write_fields');
  return {
    update: { name, fields: Object.fromEntries(entries.map(([field, value]) => [field, encodeValue(value, timestamps.has(field))])) },
    ...(write.kind === 'patch' && { updateMask: { fieldPaths: entries.map(([field]) => field) } }),
    currentDocument: { exists: write.kind === 'patch' },
    ...(transforms.length && { updateTransforms: transforms.map((fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })) }),
  };
}

export type WalletFilter = { field: 'batchId' | 'lifecycleStatus' | 'isEnabled' | 'mode' | 'pinStatus'; value: string | boolean };
export type WalletCursor = { createdAt: string; id: string };

export function createFirestore(project: string, accessToken: (invalidToken?: string) => Promise<string>, request = fetch) {
  if (!/^[a-z][a-z0-9-]{4,29}$/.test(project)) throw new Error('invalid_project');
  const root = `projects/${project}/databases/(default)/documents`;
  const base = `https://firestore.googleapis.com/v1/${root}`;

  async function call<T>(suffix: string, body?: object, missing = false): Promise<T | null> {
    try {
      const send = (token: string) => fetchUpstream('firestore', request, base + suffix, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      const token = await accessToken();
      let response = await send(token);
      if (response.status === 401) {
        await response.body?.cancel();
        response = await send(await accessToken(token));
      }
      if (response.status === 204) return null;
      if (missing && response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      const outcome: unknown = response.ok ? await response.json() : await response.json().catch(() => null);
      // Streaming Firestore methods wrap errors in the same array format as document results.
      const info = Array.isArray(outcome)
        ? (outcome as (RestError | null)[]).find((entry) => entry?.error)?.error
        : (outcome as RestError | null)?.error;
      if (response.ok && !info) return outcome as T;
      const status = info?.status;
      if (status === 'ABORTED' || status === 'ALREADY_EXISTS') {
        throw new FirestoreError(status === 'ABORTED' ? 'ABORTED' : 'CONFLICT');
      }
      throw new BackendUnavailable('firestore', 'UPSTREAM_HTTP_ERROR', response.status, status);
    } catch (error) {
      if (error instanceof FirestoreError || error instanceof BackendUnavailable) throw error;
      throw new BackendUnavailable('firestore', 'INVALID_RESPONSE');
    }
  }

  async function read<C extends Collection>(collection: C, id: string, transaction?: string): Promise<Collections[C] | null> {
    const name = reference(root, collection, id);
    const document = transaction
      ? (await call<{ found?: Document }[]>(':batchGet', { documents: [name], transaction }))?.[0]?.found
      : await call<Document>(`/${collection}/${encodeURIComponent(id)}`, undefined, true);
    return document ? decodeFields(document.fields) as unknown as Collections[C] : null;
  }

  async function readPublicProfile(uid: string, section: ProfileSection | 'sharedRecovery') {
    reference(root, 'users', uid);
    const paths = section === 'personal'
      ? ['uid', 'fullName', 'professionalTitle', 'bio', 'phone', 'whatsapp', 'publicEmail', 'website', 'socialLinks', 'hiddenPersonalContacts']
      : section === 'sharedRecovery' ? ['uid', 'phone', 'whatsapp', 'publicEmail', 'hiddenPersonalContacts', 'rewardMessage']
        : ['uid', 'recoveryPhone', 'recoveryWhatsapp', 'rewardMessage', 'hiddenRecoveryContacts'];
    const search = new URLSearchParams(paths.map((field) => ['mask.fieldPaths', field]));
    const doc = await call<Document>(`/users/${encodeURIComponent(uid)}?${search}`, undefined, true);
    return doc ? decodeFields(doc.fields) : null;
  }

  async function readBatch<const R extends readonly Reference<Collection>[]>(references: R, transaction?: string) {
    const names = references.map(({ collection, id }) => reference(root, collection, id));
    const rows = await call<{ found?: Document; missing?: string }[]>(':batchGet', { documents: names, transaction });
    const documents = new Map<string, Record<string, unknown> | null>();
    for (const { found, missing } of rows ?? []) {
      if (found) documents.set(found.name, decodeFields(found.fields));
      else if (missing) documents.set(missing, null);
    }
    if (names.some((name) => !documents.has(name))) throw new BackendUnavailable('firestore', 'INVALID_RESPONSE');
    return names.map((name) => documents.get(name)) as BatchDocuments<R>;
  }

  async function commit(writes: readonly TransactionWrite[], transaction?: string) {
    if ((!writes.length && !transaction) || writes.length > 20) throw new Error('invalid_write_count');
    await call(':commit', { writes: writes.map((write) => writeBody(root, write)), ...(transaction && { transaction }) });
  }

  async function transact<T>(operation: (
    readInTransaction: typeof read,
    readBatchInTransaction: <const R extends readonly Reference<Collection>[]>(references: R) => Promise<BatchDocuments<R>>,
  ) => Promise<{ writes: readonly TransactionWrite[]; result: T }>) {
    let retryTransaction: string | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      let transaction: string | undefined;
      try {
        transaction = (await call<{ transaction?: string }>(':beginTransaction', {
          options: { readWrite: retryTransaction ? { retryTransaction } : {} },
        }))?.transaction;
        if (!transaction) throw new FirestoreError('UNAVAILABLE');
        const current = transaction;
        const { writes, result } = await operation(
          (collection, id) => read(collection, id, current),
          (references) => readBatch(references, current),
        );
        await commit(writes, current);
        return result;
      } catch (error) {
        const retry = error instanceof FirestoreError && error.code === 'ABORTED' && attempt < 2;
        if (retry) {
          retryTransaction = transaction ?? retryTransaction;
          // Competing operations can abort at the same time. Back off so their retries do not collide again.
          const jitter = crypto.getRandomValues(new Uint8Array(1))[0]! / 255;
          await new Promise((resolve) => setTimeout(resolve, (20 + jitter * 45) * (attempt + 1)));
          continue;
        }
        if (transaction) await call(':rollback', { transaction }).catch(() => {});
        throw error;
      }
    }
    throw new FirestoreError('ABORTED');
  }

  async function query<C extends Collection>(collection: C, filter: { field: Field<C>; value: string | number | boolean | null }, limit: number) {
    const allowed: Record<string, readonly string[]> = { wallets: ['ownerUid', 'batchId', 'lifecycleStatus', 'isEnabled', 'mode'] };
    if (!Object.hasOwn(allowed, collection) || !allowed[collection]?.includes(filter.field)
      || !Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('invalid_query');
    const rows = await call<{ document?: Document }[]>(':runQuery', {
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: { fieldFilter: { field: { fieldPath: filter.field }, op: 'EQUAL', value: encodeValue(filter.value) } },
        limit,
      },
    });
    return (rows ?? []).flatMap(({ document }) => document ? [decodeFields(document.fields) as unknown as Collections[C]] : []);
  }

  function walletQuery(filter?: WalletFilter) {
    return {
      from: [{ collectionId: 'wallets' }],
      ...(filter && { where: {
        fieldFilter: { field: { fieldPath: filter.field }, op: 'EQUAL', value: encodeValue(filter.value) },
      } }),
    };
  }

  async function listWallets(limit: number, filter?: WalletFilter, cursor?: WalletCursor) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 26) throw new Error('invalid_query');
    const rows = await call<{ document?: Document }[]>(':runQuery', {
      structuredQuery: {
        ...walletQuery(filter),
        orderBy: ['createdAt', '__name__'].map((fieldPath) => ({ field: { fieldPath }, direction: 'DESCENDING' })),
        ...(cursor && { startAt: { before: false, values: [
          { timestampValue: cursor.createdAt }, { referenceValue: reference(root, 'wallets', cursor.id) },
        ] } }),
        limit,
      },
    });
    return (rows ?? []).flatMap(({ document }) => document
      ? [decodeFields(document.fields) as unknown as WalletDocument] : []);
  }

  function ownedWalletQuery(uid: string, enabled?: boolean) {
    return {
      from: [{ collectionId: 'wallets' }],
      where: { compositeFilter: {
        op: 'AND',
        filters: Object.entries({ ownerUid: uid, lifecycleStatus: 'activated', ...(enabled !== undefined && { isEnabled: enabled }) }).map(([fieldPath, value]) => ({
          fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: encodeValue(value) },
        })),
      } },
    };
  }

  async function listOwnedWallets(uid: string, limit: number, cursor?: string, readTime?: string) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 26) throw new Error('invalid_query');
    const rows = await call<{ document?: Document }[]>(':runQuery', {
      structuredQuery: {
        ...ownedWalletQuery(uid),
        select: { fields: ['publicId', 'ownerUid', 'lifecycleStatus', 'isEnabled', 'mode', 'modeVersion', 'publishedMode', 'activatedAt']
          .map((fieldPath) => ({ fieldPath })) },
        orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
        ...(cursor && { startAt: { before: false, values: [{ referenceValue: reference(root, 'wallets', cursor) }] } }),
        limit,
      },
      ...(readTime && { readTime }),
    });
    return (rows ?? []).flatMap(({ document }) => document
      ? [{ id: document.name.slice(document.name.lastIndexOf('/') + 1),
        wallet: decodeFields(document.fields) as unknown as WalletDocument }] : []);
  }

  async function countWalletDocuments(structuredQuery: ReturnType<typeof walletQuery> | ReturnType<typeof ownedWalletQuery>, readTime?: string) {
    const rows = await call<{ readTime?: string; result?: { aggregateFields?: Fields } }[]>(':runAggregationQuery', {
      structuredAggregationQuery: {
        structuredQuery,
        aggregations: [{ alias: 'count', count: {} }],
      },
      ...(readTime && { readTime }),
    });
    const row = rows?.find((entry) => entry.result);
    const count = decodeFields(row?.result?.aggregateFields).count;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
      throw new BackendUnavailable('firestore', 'INVALID_RESPONSE');
    }
    return { count, readTime: row?.readTime };
  }

  async function searchOrders(key: string, cursor?: string) {
    const projection = ['id', 'reference', 'customer', 'phone', 'delivery', 'walletIds', 'updatedAt', 'filterKeys', 'counts', 'easyOrders', 'review'] as const satisfies readonly (keyof OrderDocument)[];
    const rows = await call<{ document?: Document }[]>(':runQuery', { structuredQuery: {
      from: [{ collectionId: 'orders' }],
      select: { fields: projection.map(fieldPath => ({ fieldPath })) },
      where: { fieldFilter: { field: { fieldPath: 'filterKeys' }, op: 'ARRAY_CONTAINS', value: encodeValue(key) } },
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      ...(cursor && { startAt: { before: false, values: [{ referenceValue: reference(root, 'orders', cursor) }] } }),
      limit: 21,
    } });
    return (rows ?? []).flatMap(({ document }) => document
      ? [decodeFields(document.fields) as Pick<OrderDocument, typeof projection[number]>] : []);
  }

  async function ownedWalletOverview(uid: string) {
    const { count: total, readTime } = await countWalletDocuments(ownedWalletQuery(uid));
    if (total === 0) return { counts: { total: 0, enabled: 0, disabled: 0 }, documents: [] };
    if (!readTime || !Number.isFinite(Date.parse(readTime))) throw new BackendUnavailable('firestore', 'INVALID_RESPONSE');
    const [{ count: enabled }, documents] = await Promise.all([
      countWalletDocuments(ownedWalletQuery(uid, true), readTime),
      listOwnedWallets(uid, 4, undefined, readTime),
    ]);
    if (enabled > total) throw new BackendUnavailable('firestore', 'INVALID_RESPONSE');
    return { counts: { total, enabled, disabled: total - enabled }, documents };
  }

  return {
    read, readBatch, searchOrders, readPublicProfile, query, commit, transact, listWallets, listOwnedWallets, ownedWalletOverview,
    countWallets: async (filter?: WalletFilter) => (await countWalletDocuments(walletQuery(filter))).count,
    countOwnedWallets: async (uid: string) => (await countWalletDocuments(ownedWalletQuery(uid))).count,
    create: (write: Omit<Write, 'kind'>) => commit([{ ...write, kind: 'create' } as Write]),
    update: (write: Omit<Write, 'kind'>) => commit([{ ...write, kind: 'patch' } as Write]),
  };
}

export type Firestore = ReturnType<typeof createFirestore>;
