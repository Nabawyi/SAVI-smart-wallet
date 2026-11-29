type ProbeDocument = { fields?: { value?: { integerValue?: string }; updatedAt?: { timestampValue?: string } } };

export async function probeFirestore(
  projectId: string,
  accessToken: string,
  results: Record<ProbeStep, boolean>,
  request = fetch,
) {
  const root = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const id = crypto.randomUUID();
  const path = `/_saviFeasibility/${id}`;
  const name = `projects/${projectId}/databases/(default)/documents${path}`;

  async function call<T>(suffix: string, method = 'GET', body?: object) {
    const response = await request(root + suffix, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error('firestore_request_failed');
    return response.status === 204 || method === 'DELETE' ? undefined as T : response.json() as Promise<T>;
  }

  function write(value: '1' | '2') {
    return {
      update: { name, fields: { value: { integerValue: value } } },
      currentDocument: { exists: value === '2' },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    };
  }

  let transaction: string | undefined;
  try {
    await call(':commit', 'POST', { writes: [write('1')] });
    results.write = true;
    const document = await call<ProbeDocument>(path);
    results.read = document.fields?.value?.integerValue === '1' && Boolean(document.fields?.updatedAt?.timestampValue);
    if (!results.read) throw new Error('unexpected_document');
    const started = await call<{ transaction: string }>(':beginTransaction', 'POST', { options: { readWrite: {} } });
    transaction = started.transaction;
    if (!transaction) throw new Error('missing_transaction');
    const prior = await call<{ found?: ProbeDocument }[]>(':batchGet', 'POST', { documents: [name], transaction });
    if (prior[0]?.found?.fields?.value?.integerValue !== '1') throw new Error('unexpected_value');
    await call(':commit', 'POST', { transaction, writes: [write('2')] });
    transaction = undefined;
    const after = await call<ProbeDocument>(path);
    results.transaction = after.fields?.value?.integerValue === '2';
  } finally {
    if (transaction) await call(':rollback', 'POST', { transaction }).catch(() => {});
    results.cleanup = await call(path, 'DELETE').then(() => true, () => false);
  }
}

export type ProbeStep = 'write' | 'read' | 'transaction' | 'cleanup';
