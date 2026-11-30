import { BackendUnavailable, fetchUpstream } from '../worker/src/backendDiagnostics';
import { serviceAccount } from '../worker/src/env';
import type { Env } from '../worker/src/env';
import { createFirestore, FirestoreError } from '../worker/src/firebase/client';
import type { Write } from '../worker/src/firebase/client';
import { firestoreTokenProvider } from '../worker/src/firebase/serviceAccount';
import { generateWalletId } from '../worker/src/security/pins';
import { pinLimitKeys, recordPinFailure } from '../worker/src/security/rateLimits';

type Bindings = Env & { RUN_ID: string; RUN_GATE: string; WEB_API_KEY: string };
type Json = Record<string, any>;
const firestoreOrigin = 'https://firestore.googleapis.com';

function check(condition: unknown, code: string): asserts condition {
  if (!condition) throw new Error(code);
}

function diagnostic(error: unknown) {
  if (error instanceof BackendUnavailable) return error.diagnostic;
  if (error instanceof FirestoreError) return { code: error.code };
  const message = error instanceof Error ? error.message : '';
  return { code: /^[A-Z_]{1,48}$/.test(message) ? message : 'VALIDATION_FAILED' };
}

async function validate(env: Bindings) {
  const config = serviceAccount(env);
  const accessToken = firestoreTokenProvider(config.email, config.key);
  const root = `projects/${config.project}/databases/(default)/documents`;
  const base = `${firestoreOrigin}/v1/${root}`;
  const target = `${root}/_phase3_validation`;
  const run = env.RUN_ID;
  const fixtures = ['main', 'pair-a', 'pair-b'];
  const counterAliases = ['counter-a', 'counter-b'];
  const walletFixture = generateWalletId();
  const accountFixture = `${run}-account`;
  const rateKeys = await pinLimitKeys(walletFixture, accountFixture);
  const names = new Map(fixtures.map((id) => [`${root}/wallets/${id}`, `${target}/${run}-${id}`]));
  counterAliases.forEach((id) => names.set(`${root}/rateLimits/${id}`, `${target}/${run}-${id}`));
  rateKeys.forEach((key, index) => names.set(`${root}/rateLimits/${key}`, `${target}/${run}-rate-${index}`));
  const written = new Set<string>();
  const ownTransactions = new Set<string>();
  const observations = { aborted: 0, rollbacks: 0, conflicts: 0, failedPreconditions: 0 };
  let closeBeforeCommit = false;
  let closedCommits = 0;
  let armed = false;
  const result: Record<string, unknown> = {};
  let failed = false;

  function mapped(name: string) {
    const physical = names.get(name);
    check(physical, 'DOCUMENT_OUTSIDE_RUN');
    return physical;
  }

  async function raw(suffix: string, options: RequestInit = {}, authenticated = true) {
    const headers = new Headers(options.headers);
    if (authenticated) headers.set('Authorization', `Bearer ${await accessToken()}`);
    else headers.set('x-goog-api-key', env.WEB_API_KEY);
    return fetchUpstream('firestore', fetch, base + suffix, {
      ...options, headers, signal: options.signal ?? AbortSignal.timeout(10_000),
    });
  }

  async function scopedRequest(input: RequestInfo | URL, options?: RequestInit) {
    const url = new URL(String(input));
    check(url.origin === firestoreOrigin && url.pathname.startsWith(`/v1/${root}`) && !url.search, 'INVALID_FIRESTORE_TARGET');
    let suffix = url.pathname.slice(`/v1/${root}`.length);
    const method = options?.method ?? 'GET';
    const body = options?.body ? JSON.parse(String(options.body)) as Json : undefined;
    if (method === 'GET') {
      check(/^\/(?:wallets|rateLimits)\/[\w-]+$/.test(suffix) && !body, 'UNAPPROVED_READ');
      suffix = mapped(root + suffix).slice(root.length);
    } else {
      check(method === 'POST' && body, 'UNAPPROVED_METHOD');
      if (body.transaction) check(ownTransactions.has(body.transaction), 'FOREIGN_TRANSACTION');
      switch (suffix) {
        case ':beginTransaction': {
          const retry = body.options?.readWrite?.retryTransaction;
          if (retry) check(ownTransactions.has(retry), 'FOREIGN_TRANSACTION');
          break;
        }
        case ':batchGet':
          check(Array.isArray(body.documents) && body.transaction, 'INVALID_TRANSACTION_READ');
          body.documents = body.documents.map(mapped);
          break;
        case ':runQuery': {
          const query = body.structuredQuery;
          check(query.from?.length === 1 && query.from[0].collectionId === 'wallets'
            && query.where?.fieldFilter?.field?.fieldPath === 'ownerUid'
            && query.where.fieldFilter.op === 'EQUAL' && query.where.fieldFilter.value?.stringValue === run,
          'QUERY_OUTSIDE_RUN');
          query.from[0].collectionId = '_phase3_validation';
          break;
        }
        case ':rollback':
          check(body.transaction, 'MISSING_TRANSACTION');
          break;
        case ':commit':
          check(armed && Array.isArray(body.writes), 'UNAPPROVED_COMMIT');
          for (const write of body.writes) {
            check(typeof write.update?.name === 'string' && !write.delete, 'UNAPPROVED_WRITE');
            const name = mapped(write.update.name);
            write.update.name = name;
            if (write.currentDocument?.exists === false) {
              write.update.fields.validationRunId = { stringValue: run };
              written.add(name);
            } else {
              check(written.has(name) && write.currentDocument?.exists === true, 'UNOWNED_UPDATE');
            }
          }
          // This live check deliberately invalidates a disposable transaction before its commit.
          if (closeBeforeCommit && body.transaction) {
            const rolledBack = await raw(':rollback', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ transaction: body.transaction }),
            });
            check(rolledBack.ok, 'FORCED_ROLLBACK_FAILED');
            await rolledBack.body?.cancel();
            closedCommits++;
          }
          break;
        default:
          throw new Error('UNAPPROVED_OPERATION');
      }
    }
    const response = await fetch(base + suffix, { ...options, body: body && JSON.stringify(body) });
    if (response.ok && suffix === ':beginTransaction') {
      const started = await response.clone().json() as { transaction?: string };
      check(started.transaction, 'MISSING_TRANSACTION');
      ownTransactions.add(started.transaction);
    } else if (response.ok && suffix === ':rollback') {
      observations.rollbacks++;
    } else if (!response.ok) {
      const error = await response.clone().json().catch(() => null) as { error?: { status?: string } } | null;
      if (error?.error?.status === 'ABORTED') observations.aborted++;
      if (error?.error?.status === 'ALREADY_EXISTS') observations.conflicts++;
      if (error?.error?.status === 'FAILED_PRECONDITION') observations.failedPreconditions++;
    }
    return response;
  }

  const client = () => createFirestore(config.project, accessToken, scopedRequest);
  const db = client();
  const create = (id: string, owner = run): Write => ({
    collection: 'wallets', id, kind: 'create', data: { ownerUid: owner, mode: 'personal' },
    serverTimes: ['createdAt', 'updatedAt'],
  });
  const update = (id: string, mode: 'personal' | 'lost'): Write => ({
    collection: 'wallets', id, kind: 'patch', data: { mode }, serverTimes: ['updatedAt'],
  });
  const countWrite = (id: string, count: number): Write => ({
    collection: 'rateLimits', id, kind: 'patch', data: { count },
  });
  const physicalSuffix = (id: string) => `/_phase3_validation/${run}-${id}`;
  let step = 'preflight';
  try {
    for (const name of names.values()) {
      const response = await raw(name.slice(root.length));
      await response.body?.cancel();
      check(response.status === 404, 'TEST_NAMESPACE_NOT_EMPTY');
    }
    armed = true;

    step = 'create_read_update_query';
    await db.create({ collection: 'wallets', id: 'main', data: { ownerUid: run, mode: 'personal' }, serverTimes: ['createdAt', 'updatedAt'] });
    const initial = await db.read('wallets', 'main');
    check(initial?.mode === 'personal' && initial.ownerUid === run, 'CREATE_READ_MISMATCH');
    check(Number.isFinite(Date.parse(initial.createdAt)) && initial.createdAt === initial.updatedAt, 'MISSING_SERVER_TIMESTAMP');
    await db.update({ collection: 'wallets', id: 'main', data: { mode: 'lost' }, serverTimes: ['updatedAt'] });
    const updated = await db.read('wallets', 'main');
    check(updated?.mode === 'lost' && updated.createdAt === initial.createdAt
      && Date.parse(updated.updatedAt) > Date.parse(initial.updatedAt), 'UPDATE_MISMATCH');
    const found = await db.query('wallets', { field: 'ownerUid', value: run }, 5);
    check(found.length === 1 && found[0]?.mode === 'lost', 'QUERY_MISMATCH');
    result.documents = { creation: 'PASS', retrieval: 'PASS', update: 'PASS', filteredQuery: 'PASS', serverTimestamps: 'PASS' };

    step = 'direct_access';
    const direct = await raw(physicalSuffix('main'), {}, false);
    const directWrite = await raw(physicalSuffix('main') + '?currentDocument.updateTime=2000-01-01T00%3A00%3A00Z', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { validationFixture: { booleanValue: true } } }),
    }, false);
    const anonymousStatuses = [direct.status, directWrite.status];
    await Promise.all([direct.body?.cancel(), directWrite.body?.cancel()]);
    check(anonymousStatuses.every((status) => status === 401 || status === 403), 'DIRECT_ACCESS_NOT_DENIED');
    result.directAccess = { status: 'PASS', readHttp: direct.status, writeHttp: directWrite.status };

    step = 'preconditions_and_atomic_writes';
    const conflictsBefore = observations.conflicts + observations.failedPreconditions;
    try { await db.commit([create('main')]); } catch (error) {
      if (observations.conflicts + observations.failedPreconditions === conflictsBefore) throw error;
    }
    check(observations.conflicts + observations.failedPreconditions > conflictsBefore
      && (await db.read('wallets', 'main'))?.mode === 'lost', 'CREATE_PRECONDITION_NOT_ENFORCED');
    await db.commit([create('pair-a'), create('pair-b')]);
    check((await db.read('wallets', 'pair-a'))?.mode === 'personal'
      && (await db.read('wallets', 'pair-b'))?.mode === 'personal', 'ATOMIC_BATCH_MISMATCH');
    const rejectedBefore = observations.conflicts + observations.failedPreconditions;
    try {
      await db.transact(async (read) => {
        check(await read('wallets', 'pair-a'), 'TRANSACTION_READ_FAILED');
        return { writes: [update('pair-a', 'lost'), create('pair-b')], result: true };
      });
    } catch (error) {
      if (observations.conflicts + observations.failedPreconditions === rejectedBefore) throw error;
    }
    check(observations.conflicts + observations.failedPreconditions > rejectedBefore
      && (await db.read('wallets', 'pair-a'))?.mode === 'personal'
      && (await db.read('wallets', 'pair-b'))?.mode === 'personal', 'FAILED_TRANSACTION_WAS_PARTIAL');
    result.atomicWrites = { success: 'PASS', createPrecondition: 'PASS', failedTransactionHadNoPartialChanges: 'PASS' };

    step = 'transaction_commit_and_rollback';
    await db.transact(async (read) => {
      check(await read('wallets', 'pair-a'), 'TRANSACTION_READ_FAILED');
      return { writes: [update('pair-a', 'lost'), update('pair-b', 'lost')], result: true };
    });
    check((await db.read('wallets', 'pair-a'))?.mode === 'lost'
      && (await db.read('wallets', 'pair-b'))?.mode === 'lost', 'TRANSACTION_COMMIT_MISMATCH');
    const abort = new Error('INTENTIONAL_ROLLBACK');
    const rollbacksBefore = observations.rollbacks;
    try {
      await db.transact(async (read) => {
        check(await read('wallets', 'pair-a'), 'TRANSACTION_READ_FAILED');
        throw abort;
      });
    } catch (error) { if (error !== abort) throw error; }
    check(observations.rollbacks === rollbacksBefore + 1
      && (await db.read('wallets', 'pair-a'))?.mode === 'lost', 'ROLLBACK_NOT_CONFIRMED');
    result.transactions = { commit: 'PASS', rollback: 'PASS' };

    step = 'persistent_rate_limits';
    for (let attempt = 1; attempt <= 5; attempt++) {
      const outcome = await recordPinFailure(client(), walletFixture, accountFixture);
      check(outcome.locked === (attempt === 5), 'PERSISTENT_LIMIT_MISMATCH');
    }
    const [wallet, account] = await Promise.all(rateKeys.map((key) => db.read('rateLimits', key)));
    check(wallet?.count === 5 && account?.count === 5 && Number.isFinite(Date.parse(wallet.lockedUntil ?? '')),
      'PERSISTENT_LIMIT_MISMATCH');
    check((await recordPinFailure(client(), walletFixture, accountFixture)).locked
      && (await client().read('rateLimits', rateKeys[0]))?.count === 5, 'LOCKED_ATTEMPT_CHANGED_COUNTER');
    result.rateLimits = { status: 'PASS', walletCount: 5, accountCount: 5, lockPersisted: true };

    step = 'concurrent_transactions';
    await db.commit(counterAliases.map((id) => ({ collection: 'rateLimits', id, kind: 'create', data: { count: 0 } })));
    const beforeConcurrent = observations.aborted;
    let arrivals = 0;
    let release = () => {};
    const rendezvous = new Promise<void>((resolve) => { release = resolve; });
    const timer = setTimeout(release, 3000);
    const increment = (first: string, second: string) => {
      let firstAttempt = true;
      return client().transact(async (read) => {
        const a = await read('rateLimits', first);
        if (firstAttempt) {
          firstAttempt = false;
          if (++arrivals === 2) release();
          await rendezvous;
        }
        const b = await read('rateLimits', second);
        check(a && b, 'MISSING_CONCURRENT_COUNTER');
        return { writes: [countWrite(first, a.count + 1), countWrite(second, b.count + 1)], result: true };
      });
    };
    const concurrent = await Promise.allSettled([increment('counter-a', 'counter-b'), increment('counter-b', 'counter-a')]);
    clearTimeout(timer);
    const commits = concurrent.filter((value) => value.status === 'fulfilled').length;
    const values = await Promise.all(counterAliases.map((id) => db.read('rateLimits', id)));
    result.concurrency = { committed: commits, finalCounts: values.map((value) => value?.count),
      liveAborted: observations.aborted - beforeConcurrent };
    check(commits === 2 && values.every((value) => value?.count === commits), 'CONCURRENT_INTEGRITY_MISMATCH');

    step = 'bounded_retries';
    closeBeforeCommit = true;
    const beforeBound = observations.aborted;
    let callbacks = 0;
    let exhausted = false;
    try {
      await db.transact(async () => {
        callbacks++;
        return { writes: [countWrite('counter-a', 999)], result: true };
      });
    } catch (error) {
      exhausted = error instanceof FirestoreError && error.code === 'ABORTED';
      result.boundedRetries = { callbacks, closedCommits, liveAborted: observations.aborted - beforeBound,
        exhausted, error: diagnostic(error) };
    } finally {
      closeBeforeCommit = false;
    }
    check(exhausted && callbacks === 3 && closedCommits === 3
      && (await db.read('rateLimits', 'counter-a'))?.count === commits, 'RETRY_LIMIT_NOT_CONFIRMED');
  } catch (error) {
    failed = true;
    result.failure = { step, ...diagnostic(error) };
  } finally {
    result.observations = observations;
    let removed = 0;
    let absent = 0;
    const cleanupErrors: object[] = [];
    for (const name of written) {
      const suffix = name.slice(root.length);
      try {
        const response = await raw(suffix);
        if (response.status === 404) {
          await response.body?.cancel();
          absent++;
          continue;
        }
        check(response.ok, 'CLEANUP_READ_FAILED');
        const document = await response.json() as Json;
        check(document.fields?.validationRunId?.stringValue === run && typeof document.updateTime === 'string',
          'CLEANUP_OWNERSHIP_MISMATCH');
        const deleted = await raw(suffix + '?' + new URLSearchParams({ 'currentDocument.updateTime': document.updateTime }), {
          method: 'DELETE',
        });
        check(deleted.ok, 'CLEANUP_DELETE_FAILED');
        await deleted.body?.cancel();
        const verified = await raw(suffix);
        const status = verified.status;
        await verified.body?.cancel();
        check(status === 404, 'CLEANUP_VERIFICATION_FAILED');
        removed++;
      } catch (error) {
        cleanupErrors.push(diagnostic(error));
      }
    }
    result.cleanup = { tracked: written.size, removed, alreadyAbsent: absent, errors: cleanupErrors };
    result.deletion = removed > 0 && cleanupErrors.length === 0 ? 'PASS' : 'UNVERIFIED';
    failed ||= cleanupErrors.length > 0;
  }
  return Response.json(result, { status: failed ? 500 : 200 });
}

let used = false;
export default {
  async fetch(request: Request, env: Bindings) {
    if (used || request.method !== 'POST' || new URL(request.url).pathname !== '/validate'
      || request.headers.get('Authorization') !== `Bearer ${env.RUN_GATE}`
      || !/^phase3-[a-f0-9-]{36}$/.test(env.RUN_ID)) {
      return new Response(null, { status: 404 });
    }
    used = true;
    try {
      return await validate(env);
    } catch (error) {
      return Response.json({ failure: diagnostic(error) }, { status: 500 });
    }
  },
};
