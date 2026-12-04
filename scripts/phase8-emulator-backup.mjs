import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFile, writeFile, stat, realpath } from 'node:fs/promises';

import { dirname, basename, join, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const schema = {
  wallets: 'publicId ownerUid lifecycleStatus isEnabled mode publishedMode modeVersion batchId batchLabel pinStatus pinVersion createdAt activatedAt updatedAt orderId sentBy sentChannel sentAt sentVersion',
  users: 'uid accountEmail fullName professionalTitle bio phone whatsapp publicEmail website socialLinks personalVersion recoveryVersion recoveryName recoveryPhone recoveryWhatsapp rewardEnabled rewardMessage preferredLanguage createdAt updatedAt',
  admins: 'uid createdAt',
  activationSecrets: 'pinVerifier consumed generatedAt consumedAt failedAttempts lockedUntil',
  walletGenerations: 'administratorUid batchId batchLabel walletIds createdAt',
  rateLimits: 'count windowStartedAt lockedUntil',
  orders: 'id reference customer phone email notes delivery walletIds version createdAt updatedAt createdBy updatedBy counts filterKeys',
  orderTotals: 'awaitingDelivery awaitingPin sent activated',
  orderReleases: 'orderId walletId administratorUid pinVersion createdAt',
};
const collections = Object.keys(schema);

function validateFields(collection, fields) {
  const allowed = schema[collection].split(' ');
  for (const [field, value] of Object.entries(fields)) {
    if (!allowed.includes(field)) throw Error('Unknown backup field; review schema before continuing');
    if (field === 'counts') {
      const entries = Object.entries(value.mapValue?.fields ?? {});
      if (entries.length !== 4 || entries.some(([key, entry]) =>
        !schema.orderTotals.split(' ').includes(key) || !/^\d+$/.test(entry.integerValue))) throw Error('Invalid order counts');
    } else if (['socialLinks','walletIds','filterKeys'].includes(field)) {
      if (!value.arrayValue) throw Error('Invalid array');
      for (const item of value.arrayValue.values ?? []) {
        if (field !== 'socialLinks' && typeof item.stringValue === 'string') continue;
        if (field === 'socialLinks' && item.mapValue && Object.entries(item.mapValue.fields ?? {}).every(
          ([key, entry]) => ['platform','label','url'].includes(key) && typeof entry.stringValue === 'string')) continue;
        throw Error('Unexpected nested field');
      }
    } else if (Object.keys(value).length !== 1 || !['stringValue','integerValue','booleanValue','timestampValue','nullValue'].includes(Object.keys(value)[0])) {
      throw Error('Unexpected field type');
    }
  }
}
const cap = 100;
const magic = Buffer.from('SAVI-DEMO-1\n');

export async function snapshot(action, project, file, key) {
  if (!/^demo-[a-z0-9-]{1,24}$/.test(project) || key.length !== 32) throw Error('Invalid emulator project or key');
  const repository = await realpath(fileURLToPath(new URL('..', import.meta.url)));
  const directory = await realpath(dirname(file));
  const rel = relative(repository, directory);
  if ((!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+sep)) || !file.endsWith('.savi-backup')) {
    throw Error('Choose an external private directory and .savi-backup extension');
  }
  file = join(directory, basename(file));
  const root = 'projects/' + project + '/databases/(default)/documents';
  const endpoint = 'http://127.0.0.1:8187/v1/' + root;
  if (action === 'backup') {
    const docs = [];
    for (const collection of collections) {
      const reply = await fetch(endpoint + '/' + collection + '?pageSize=' + (cap + 1), { signal:AbortSignal.timeout(15000), redirect: 'error', headers: {Authorization:'Bearer owner'} });
      if (!reply.ok) throw Error('Collection read failed');
      const page = await reply.json();
      for (const {name, fields = {}} of page.documents ?? []) {
        validateFields(collection, fields);
        docs.push({name, fields});
      }
      if (docs.length > cap || page.nextPageToken) throw Error('Backup budget exceeded');
    }
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = JSON.stringify({ version: 2, project, collections, count: docs.length, docs });
    if (Buffer.byteLength(data) > 8_000_000) throw Error('Backup size exceeded');
    const ciphertext = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
    await writeFile(file, Buffer.concat([magic, iv, cipher.getAuthTag(), ciphertext]), {flag:'wx', mode:0o600});
    return docs.length;
  }
  if (action !== 'restore' || (await stat(file)).size > 8_001_000) throw Error('Invalid restore');
  const bytes = await readFile(file);
  if (!bytes.subarray(0,magic.length).equals(magic)) throw Error('Invalid backup format');
  const offset = magic.length;
  const decipher = createDecipheriv('aes-256-gcm',key,bytes.subarray(offset,offset+12));
  decipher.setAuthTag(bytes.subarray(offset+12,offset+28));
  const backup = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(offset+28)),decipher.final()]).toString());
  const manifestCollections = backup.version === 1 ? collections.slice(0,6) : collections;
  if (![1,2].includes(backup.version) || backup.project !== project || !Array.isArray(backup.docs) ||
      backup.count !== backup.docs.length || backup.count > cap || JSON.stringify(backup.collections)!==JSON.stringify(manifestCollections)) throw Error('Invalid manifest');
  const writes = backup.docs.map(({name,fields}) => {
    const [collection,id,...rest] = name.slice(root.length+1).split('/');
    if (!name.startsWith(root+'/') || !manifestCollections.includes(collection) || !id || rest.length) throw Error('Unexpected document path');
    validateFields(collection, fields);
    return { update:{name,fields}, currentDocument:{exists:false} };
  });
  const reply = await fetch(endpoint+':commit',{method:'POST',signal:AbortSignal.timeout(15000),redirect:'error',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({writes})});
  if (!reply.ok) throw Error('Create-only restore rejected');
  return writes.length;
}
