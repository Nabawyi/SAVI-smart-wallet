import { ApiError } from './http';
import { walletIdPattern } from '../../shared/wallets';
import type { WalletMode } from '../../shared/wallets';

export function invalid(): never {
  throw new ApiError('BAD_REQUEST');
}

export async function readJson(request: Pick<Request, 'headers' | 'body'>, limit = 16_384) {
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw new ApiError('UNSUPPORTED_MEDIA_TYPE');
  }
  if (Number(request.headers.get('Content-Length')) > limit) throw new ApiError('PAYLOAD_TOO_LARGE');
  const reader = request.body?.getReader();
  if (!reader) return invalid();
  const bytes = new Uint8Array(limit);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > limit) {
        await reader.cancel().catch(() => {});
        throw new ApiError('PAYLOAD_TOO_LARGE');
      }
      bytes.set(value, offset);
      offset += value.length;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset))) as unknown;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return invalid();
  } finally {
    reader.releaseLock();
  }
}

export function exactObject(value: unknown, allowed: readonly string[], required: readonly string[] = allowed) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype
    || Object.keys(value).some((key) => !allowed.includes(key))
    || required.some((key) => !Object.hasOwn(value, key))) return invalid();
  return value as Record<string, unknown>;
}

export function boundedString(value: unknown, min: number, max: number) {
  if (typeof value !== 'string' || value.length < min || value.length > max) return invalid();
  return value;
}

export function boundedInteger(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) return invalid();
  return value;
}

export function walletIdentifier(value: unknown) {
  const id = boundedString(value, 22, 22);
  if (!walletIdPattern.test(id)) return invalid();
  return id;
}

export function walletMode(value: unknown): WalletMode {
  if (value !== 'personal' && value !== 'lost') return invalid();
  return value;
}

export function walletLifecycle(value: unknown) {
  if (value !== 'unactivated' && value !== 'activated') return invalid();
  return value;
}

export function emailAddress(value: unknown) {
  const email = boundedString(value, 3, 254);
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(email) || /[\u0000-\u001f\u007f]/.test(email)) return invalid();
  return email;
}

export function phoneNumber(value: unknown) {
  const phone = boundedString(value, 8, 16);
  if (!/^\+[1-9][0-9]{6,14}$/.test(phone)) return invalid();
  return phone;
}

export function websiteUrl(value: unknown) {
  const input = boundedString(value, 1, 2048);
  if (!/^https?:\/\//i.test(input) || /[\s\u0000-\u001f\u007f\\]/.test(input)) return invalid();
  const url = URL.parse(input);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname || url.username || url.password) return invalid();
  return url.href;
}

export function socialLinks(value: unknown) {
  if (!Array.isArray(value) || value.length > 10) return invalid();
  return value.map((entry) => {
    const link = exactObject(entry, ['label', 'url']);
    return { label: boundedString(link.label, 1, 48), url: websiteUrl(link.url) };
  });
}
