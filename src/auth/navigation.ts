import { demoCards } from '../config/site';

export const activationPreviewPath = `/activate/${demoCards.welcome}`;

export function authDestination(value: string | null) {
  return value === activationPreviewPath || value === '/admin' ? value : '/dashboard';
}

export function nextQuery(value: string | null) {
  return value === activationPreviewPath || value === '/admin' ? `?${new URLSearchParams({ next: value })}` : '';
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
