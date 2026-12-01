import { walletIdPattern } from '../../shared/wallets';

const developmentOrigin = 'https://savi-dev.savi-smart-platform.workers.dev';
const productionOrigin = 'https://id.mysavi.net';
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

interface QrConfig {
  MODE?: string;
  VITE_QR_ENVIRONMENT?: string;
  VITE_QR_LOCAL_BASE_URL?: string;
  VITE_QR_DEVELOPMENT_BASE_URL?: string;
  VITE_QR_PRODUCTION_BASE_URL?: string;
  VITE_QR_PRODUCTION_VERIFIED?: string;
}

function parseOrigin(value: string) {
  const url = URL.parse(value);
  return url && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash ? url : null;
}

export function qrEnvironment(
  current = window.location.origin,
  env: QrConfig = import.meta.env,
): { key: 'local' | 'development' | 'production' | 'unavailable'; base: string | null } {
  const here = parseOrigin(current);
  if (!here) return { key: 'unavailable', base: null };
  const mode = env.VITE_QR_ENVIRONMENT || (env.MODE === 'savi-dev' || here.origin === developmentOrigin
    ? 'development' : loopback.has(here.hostname) ? 'local' : 'production');
  if (mode === 'local' && loopback.has(here.hostname)) {
    const local = parseOrigin(env.VITE_QR_LOCAL_BASE_URL || current);
    if (local && loopback.has(local.hostname) && ['http:', 'https:'].includes(local.protocol)) {
      return { key: 'local', base: local.origin };
    }
  }
  if (mode === 'development' && here.origin === developmentOrigin) {
    const dev = parseOrigin(env.VITE_QR_DEVELOPMENT_BASE_URL || developmentOrigin);
    if (dev?.origin === developmentOrigin) return { key: 'development', base: dev.origin };
  }
  if (mode === 'production' && here.origin === productionOrigin) {
    const production = parseOrigin(env.VITE_QR_PRODUCTION_BASE_URL || productionOrigin);
    return { key: 'production', base: production?.origin === productionOrigin && env.VITE_QR_PRODUCTION_VERIFIED === 'true'
      ? productionOrigin : null };
  }
  return { key: 'unavailable', base: null };
}

export function cardUrl(id: string, environment = qrEnvironment()) {
  return environment.base && walletIdPattern.test(id) ? `${environment.base}/c/${id}` : null;
}

export function walletLookup(input: string) {
  const value = input.trim();
  if (walletIdPattern.test(value)) return value;
  const url = URL.parse(value);
  if (!url || url.username || url.password || !(
    url.origin === developmentOrigin || url.origin === productionOrigin
    || (loopback.has(url.hostname) && ['http:', 'https:'].includes(url.protocol))
  )) return null;
  const id = /^\/c\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  return id && walletIdPattern.test(id) ? id : null;
}
