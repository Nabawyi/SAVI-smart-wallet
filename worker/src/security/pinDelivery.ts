import { base64url } from 'jose';
import { ApiError } from '../http';
import { walletIdentifier } from '../validation';
import { activationPinPattern } from '../../../shared/wallets';

export type EncryptedPin = { ciphertext: string; nonce: string; pinVersion: number; keyId?: string };

export async function pinDelivery(secret?: string) {
  let active = 'legacy';
  let keys: Record<string, string>;
  try {
    if (secret && /^[a-f0-9]{64}$/i.test(secret)) keys = { legacy: secret };
    else {
      const ring = JSON.parse(secret || '');
      if (!ring || typeof ring.active !== 'string' || !ring.keys || typeof ring.keys !== 'object') throw new Error();
      active = ring.active;
      keys = ring.keys;
      if (!Object.hasOwn(keys, active) || Object.keys(keys).length > 8 ||
        Object.entries(keys).some(([id, value]) => !/^[a-zA-Z0-9_-]{1,32}$/.test(id) ||
          typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value))) throw new Error();
    }
  } catch { throw new ApiError('UNAVAILABLE'); }
  async function importKey(id: string) {
    const value = Object.hasOwn(keys, id) ? keys[id] : undefined;
    if (!value) throw new ApiError('UNAVAILABLE');
    return crypto.subtle.importKey('raw',
      Uint8Array.from(value.match(/../g)!, byte => parseInt(byte, 16)), 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  const key = await importKey(active);
  function context(id: string, version: number) {
    walletIdentifier(id);
    if (!Number.isSafeInteger(version) || version < 1) throw new ApiError('CONFLICT');
    return new TextEncoder().encode(JSON.stringify(['savi-pin-delivery-v1', id, version]));
  }
  return {
    async encrypt(id: string, pinVersion: number, pin: string): Promise<EncryptedPin> {
      if (!activationPinPattern.test(pin)) throw new ApiError('CONFLICT');
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt({
        name: 'AES-GCM', iv: nonce, additionalData: context(id, pinVersion),
      }, key, new TextEncoder().encode(pin));
      return { ciphertext: base64url.encode(new Uint8Array(ciphertext)), nonce: base64url.encode(nonce), pinVersion, keyId: active };
    },
    async decrypt(id: string, version: number, record: EncryptedPin) {
      if (record.pinVersion !== version) throw new ApiError('CONFLICT');
      try {
        const plaintext = await crypto.subtle.decrypt({
          name: 'AES-GCM', iv: Uint8Array.from(base64url.decode(record.nonce)),
          additionalData: context(id, version),
        }, await importKey(record.keyId || 'legacy'), Uint8Array.from(base64url.decode(record.ciphertext)));
        const pin = new TextDecoder().decode(plaintext);
        if (!activationPinPattern.test(pin)) throw new Error();
        return pin;
      } catch { throw new ApiError('UNAVAILABLE'); }
    },
  };
}
