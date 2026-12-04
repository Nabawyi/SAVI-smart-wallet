import { demoCards } from '../config/site';
import { walletIdPattern } from '../../shared/wallets';

export const activationPreviewPath = `/activate/${demoCards.welcome}`;

function safeDestination(value: string | null): value is string {
  if (!value) return false;
  if (value === activationPreviewPath || /^\/admin(?:\/(?:generate|wallets|activation|settings|orders(?:\/[0-9a-f]{32})?))?$/.test(value)) return true;
  if (/^\/dashboard\/(?:wallets|profile|recovery|preview|settings)$/.test(value)) return true;
  const selected = /^\/dashboard(?:\/(?:profile(?:\/(?:identity|contact|social|visibility))?|recovery(?:\/(?:message|contact))?|preview))?(?:\?wallet=([^&]+))?$/.exec(value);
  if (selected && (selected[1] ? walletIdPattern.test(selected[1]) : value !== '/dashboard')) return true;
  const match = /^\/(?:activate|admin\/wallets|dashboard\/wallets)\/([^/]+)$/.exec(value);
  return Boolean(match?.[1] && walletIdPattern.test(match[1]));
}

export function authDestination(value: string | null) {
  return safeDestination(value) ? value : '/dashboard';
}

export function nextQuery(value: string | null) {
  return safeDestination(value) ? `?${new URLSearchParams({ next: value })}` : '';
}

export function emailActionDestination(continueUrl: string | null) {
  if (!continueUrl) return null;
  try {
    const target = new URL(continueUrl);
    if (target.origin === window.location.origin && target.pathname === '/verify-email') {
      return target.searchParams.get('next');
    }
  } catch {
    return null;
  }
  return null;
}
