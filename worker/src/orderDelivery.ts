import { integrationDefaults } from '../../shared/integration';
﻿import type { Firestore } from './firebase/client';
import { activationDeliveryAllowed, conflict, readOrder } from './orderState';
import { createPinSecurity } from './security/pins';
import { pinDelivery } from './security/pinDelivery';

export async function prepareOrderDelivery(db: Firestore, id: string, version: number, secret?: string, deliveryKey?: string) {
  const delivery = await pinDelivery(deliveryKey);
  const security = await createPinSecurity(secret);
  return db.transact(async (read, readBatch) => {
    const settings = await read('integrationSettings', 'easyorders') ?? integrationDefaults;
    const order = await readOrder(read, id, version);
    const required = order.easyOrders?.items.reduce((sum, item) => sum + (item.walletRequired === false ? 0 : item.quantity), 0) ?? order.walletIds.length;
    if (!activationDeliveryAllowed(order) || !required || required > 20 || order.walletIds.length !== required) conflict();
    const wallets = await readBatch(order.walletIds.map(id => ({ collection: 'wallets' as const, id })));
    const credentials = await readBatch(order.walletIds.map(id => ({ collection: 'activationSecrets' as const, id })));
    const encrypted = await readBatch(order.walletIds.map(id => ({ collection: 'activationDeliveries' as const, id })));
    const pins = [];
    for (let index = 0; index < order.walletIds.length; index++) {
      const walletId = order.walletIds[index]!;
      const wallet = wallets[index];
      const activation = credentials[index];
      const record = encrypted[index];
      if (!wallet || wallet.publicId !== walletId || wallet.orderId !== id || !wallet.isEnabled ||
        wallet.lifecycleStatus !== 'unactivated' || wallet.ownerUid !== null || wallet.pinStatus !== 'issued' ||
        !activation || activation.consumed || !record) conflict();
      const pinVersion = wallet.pinVersion ?? 0;
      const pin = await delivery.decrypt(walletId, pinVersion, record);
      if (!await security.matches(walletId, pin, activation.pinVerifier)) conflict();
      pins.push({ walletId, pin, pinVersion });
    }
    return { writes: [], result: { pins, templates: { en: settings.messageEn, ar: settings.messageAr } } };
  });
}
