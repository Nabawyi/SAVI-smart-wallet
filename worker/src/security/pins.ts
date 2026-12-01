import { base64url } from 'jose';
import { ApiError } from '../http';
import { invalid, walletIdentifier } from '../validation';
import { activationPinPattern } from '../../../shared/wallets';

const pinSpace = 100_000_000;
const maxUnbiased = Math.floor(2 ** 32 / pinSpace) * pinSpace;
const utf8 = new TextEncoder();

export function generatePin(next = () => crypto.getRandomValues(new Uint32Array(1))[0]!) {
  let value = next();
  while (value >= maxUnbiased) value = next();
  return String(value % pinSpace).padStart(8, '0');
}

export function generateWalletId() {
  return base64url.encode(crypto.getRandomValues(new Uint8Array(16)));
}

function pinInput(walletId: string, pin: string) {
  walletIdentifier(walletId);
  if (!activationPinPattern.test(pin)) return invalid();
  return utf8.encode(`savi:activation:v1:${walletId}:${pin}`);
}

let importedKey: { secret: string; key: CryptoKey } | undefined;

export async function createPinSecurity(secret?: string) {
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) throw new ApiError('UNAVAILABLE');
  if (importedKey?.secret !== secret) {
    const keyBytes = Uint8Array.from(secret.match(/../g)!, (hex) => Number.parseInt(hex, 16));
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    importedKey = { secret, key };
  }
  const { key } = importedKey;
  return {
    async verifier(walletId: string, pin: string) {
      return base64url.encode(new Uint8Array(await crypto.subtle.sign('HMAC', key, pinInput(walletId, pin))));
    },
    async matches(walletId: string, pin: string, verifier: string) {
      if (!/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(verifier)) return false;
      return crypto.subtle.verify('HMAC', key, Uint8Array.from(base64url.decode(verifier)), pinInput(walletId, pin));
    },
  };
}

export function invalidatePin() {
  return { pinVerifier: '', consumed: true } as const;
}
