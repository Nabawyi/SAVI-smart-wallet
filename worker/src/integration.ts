import { integrationDefaults, type IntegrationSettings, type IntegrationStatus } from '../../shared/integration';
import type { Env } from './env';
import type { Firestore } from './firebase/client';
import { boundedInteger, exactObject, invalid, readJson } from './validation';
import { conflict } from './orderState';
import { pinDelivery } from './security/pinDelivery';

export async function integrationStatus(db: Firestore, env: Env, origin: string): Promise<IntegrationStatus> {
  const settings = await db.read('integrationSettings', 'easyorders') ?? integrationDefaults;
  const events = await db.read('integrationEvents', 'easyorders');
  let deliveryConfigured = false;
  try { await pinDelivery(env.ACTIVATION_DELIVERY_KEY); deliveryConfigured = true; } catch { /* No secret material leaves this module. */ }
  const missing = ['EASYORDERS_STORE_ID', 'EASYORDERS_WEBHOOK_SECRET', 'EASYORDERS_READ_API_KEY']
    .filter(name => !env[name as keyof Env]);
  if (!deliveryConfigured) missing.push('ACTIVATION_DELIVERY_KEY');
  return { settings: { walletProducts: settings.walletProducts, version: settings.version, duplicateMinutes: settings.duplicateMinutes, addressHours: settings.addressHours,
    messageEn: settings.messageEn, messageAr: settings.messageAr },
    webhookUrl: origin + '/api/webhooks/easyorders',
    configured: !!env.EASYORDERS_STORE_ID && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(env.EASYORDERS_STORE_ID) && !!env.EASYORDERS_WEBHOOK_SECRET,
    statusUpdatesConfigured: !!env.EASYORDERS_READ_API_KEY, deliveryConfigured, missing,
    lastAccepted: events?.lastAccepted ?? null, lastFailed: events?.lastFailed ?? null,
    events: (events?.recent ?? []).map(({ at, outcome }) => ({ at, outcome })) };
}

export async function saveIntegration(db: Firestore, request: Request, uid: string) {
  const body = exactObject(await readJson(request), ['walletProducts', 'version', 'duplicateMinutes', 'addressHours', 'messageEn', 'messageAr']);
  if (typeof body.walletProducts !== 'string' || body.walletProducts.length > 8000 || body.walletProducts.split(/\s+/).filter(Boolean).length > 50 || body.walletProducts.split(/\s+/).filter(Boolean).some(id => !/^[a-zA-Z0-9_-]{1,160}$/.test(id))) return invalid();
  const version = boundedInteger(body.version, 0, Number.MAX_SAFE_INTEGER - 1);
  const duplicateMinutes = boundedInteger(body.duplicateMinutes, 1, 1440);
  const addressHours = boundedInteger(body.addressHours, 1, 24);
  for (const text of [body.messageEn, body.messageAr]) {
    if (typeof text !== 'string' || text.length > 2000 || (text && (!text.includes('{{wallets}}') && !text.includes('{{activation_code}}')))
      || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) return invalid();
  }
  const settings: IntegrationSettings = { walletProducts: (body.walletProducts as string).trim(), version: version + 1, duplicateMinutes, addressHours,
    messageEn: body.messageEn as string, messageAr: body.messageAr as string };
  await db.transact(async read => {
    const current = await read('integrationSettings', 'easyorders');
    if ((current?.version ?? 0) !== version) conflict();
    return { writes: [{ kind: current ? 'patch' : 'create', collection: 'integrationSettings', id: 'easyorders',
      data: { ...settings, updatedBy: uid }, serverTimes: ['updatedAt'] }], result: null };
  });
  return settings;
}

// Bounded operational history, without request bodies, identities, credentials or error text.
export async function recordIntegrationEvent(db: Firestore, outcome: 'accepted' | 'failed') {
  await db.transact(async read => {
    const current = await read('integrationEvents', 'easyorders');
    const recent = [{ at: new Date().toISOString(), outcome }, ...(current?.recent ?? [])].slice(0, 12);
    return { writes: [{ kind: current ? 'patch' : 'create', collection: 'integrationEvents', id: 'easyorders', data: { recent, ...(outcome === 'accepted' ? { lastAccepted: recent[0]!.at } : { lastFailed: recent[0]!.at }) } }], result: null };
  });
}
