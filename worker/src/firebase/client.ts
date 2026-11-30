import type {
  ActivationSecretDocument, AdminDocument, RateLimitDocument, UserDocument, WalletDocument,
} from './models';
import { decodeFields, encodeValue } from './values';
import type { Fields } from './values';
import { BackendUnavailable, fetchUpstream } from '../backendDiagnostics';

interface Collections {
  users: UserDocument;
  wallets: WalletDocument;
  activationSecrets: ActivationSecretDocument;
  admins: AdminDocument;
  rateLimits: RateLimitDocument;
}

type Collection = keyof Collections;
type Field<C extends Collection> = keyof Collections[C] & string;
type Reference<C extends Collection> = { collection: C; id: string };
type Create<C extends Collection> = { kind: 'create'; data: Partial<Collections[C]> };
type Patch<C extends Collection> = { kind: 'patch'; data: Partial<Collections[C]> };
export type Write = { [C in Collection]: Reference<C> & (Create<C> | Patch<C>) & { serverTimes?: Field<C>[] } }[Collection];
type Document = { name: string; fields?: Fields };

const fields = {
  users: ['uid', 'accountEmail', 'fullName', 'professionalTitle', 'bio', 'phone', 'whatsapp', 'publicEmail', 'socialLinks',
    'recoveryName', 'recoveryPhone', 'recoveryWhatsapp', 'rewardEnabled', 'rewardMessage', 'preferredLanguage', 'createdAt', 'updatedAt'],
  wallets: ['publicId', 'ownerUid', 'lifecycleStatus', 'isEnabled', 'mode', 'batchId', 'createdAt', 'activatedAt', 'updatedAt'],
  activationSecrets: ['pinVerifier', 'consumed', 'generatedAt', 'consumedAt', 'failedAttempts', 'lockedUntil'],
  admins: ['uid', 'createdAt'],
  rateLimits: ['count', 'windowStartedAt', 'lockedUntil'],
} satisfies { [C in Collection]: Field<C>[] };

const immutable = new Set(['uid', 'publicId', 'createdAt', 'batchId']);
const timestamps = new Set(['createdAt', 'updatedAt', 'activatedAt', 'generatedAt', 'consumedAt', 'lockedUntil', 'windowStartedAt']);

export class FirestoreError extends Error {
  constructor(readonly code: 'ABORTED' | 'CONFLICT' | 'UNAVAILABLE') { super(code); }
}

function reference(root: string, collection: Collection, id: string) {
  if (!Object.hasOwn(fields, collection) || !id || id.length > 160 || /[/%?#\u0000-\u001F\u007F]/.test(id)
    || id === '.' || id === '..' || /^__.*__$/.test(id)) throw new Error('invalid_document_reference');
  return `${root}/${collection}/${id}`;
}

function writeBody(root: string, write: Write) {
  if (write.collection === 'admins') throw new Error('admin_writes_require_console');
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
      if (response.ok) return response.status === 204 ? null : await response.json() as T;
      if (missing && response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      const outcome = await response.json().catch(() => null) as { error?: { status?: string } } | null;
      const status = outcome?.error?.status;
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

  async function commit(writes: readonly Write[], transaction?: string) {
    if ((!writes.length && !transaction) || writes.length > 20) throw new Error('invalid_write_count');
    await call(':commit', { writes: writes.map((write) => writeBody(root, write)), ...(transaction && { transaction }) });
  }

  async function transact<T>(operation: (readInTransaction: typeof read) => Promise<{ writes: readonly Write[]; result: T }>) {
    let retryTransaction: string | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      let transaction: string | undefined;
      try {
        transaction = (await call<{ transaction?: string }>(':beginTransaction', {
          options: { readWrite: retryTransaction ? { retryTransaction } : {} },
        }))?.transaction;
        if (!transaction) throw new FirestoreError('UNAVAILABLE');
        const current = transaction;
        const { writes, result } = await operation((collection, id) => read(collection, id, current));
        await commit(writes, current);
        return result;
      } catch (error) {
        const retry = error instanceof FirestoreError && error.code === 'ABORTED' && attempt < 2;
        if (retry) {
          retryTransaction = transaction ?? retryTransaction;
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

  return {
    read, query, commit, transact,
    create: (write: Omit<Write, 'kind'>) => commit([{ ...write, kind: 'create' } as Write]),
    update: (write: Omit<Write, 'kind'>) => commit([{ ...write, kind: 'patch' } as Write]),
  };
}

export type Firestore = ReturnType<typeof createFirestore>;
