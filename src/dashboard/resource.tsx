import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { ApiClientError, myProfile } from '../auth/apiClient';
import { firstWalletPage } from './WalletPicker';

export function useCustomerProfile() {
  const [params] = useSearchParams();
  const target = params.get('wallet');
  const load = useCallback(async (signal: AbortSignal) => {
    const [profile, page] = await Promise.all([myProfile(signal), firstWalletPage(signal, target)]);
    return { ...profile, page };
  }, [target]);
  return useDashboardResource(load);
}

export function useDashboardResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ load: typeof load; attempt: number; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ load, attempt, data });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ load, attempt, error: error instanceof ApiClientError ? error.code : 'UNAVAILABLE' });
    });
    return () => controller.abort();
  }, [load, attempt]);
  return { ...(result?.load === load && result.attempt === attempt ? result : undefined), retry: () => setAttempt((value) => value + 1) };
}

export function DashboardStatus({ error, retry, wallet = false }: { error?: string; retry: () => void; wallet?: boolean }) {
  const { t } = useTranslation();
  if (!error) return <p role="status">{t('auth.working')}</p>;
  if (error === 'FORBIDDEN' && wallet) return <p role="alert" className="notice">{t('dashboard.walletUnavailable')}</p>;
  return <div className="notice">
    <p role="alert">{t(wallet ? 'wallets.failed' : 'dashboard.loadError')}</p>
    <button type="button" className="button button-outline" onClick={retry}>{t('wallets.retry')}</button>
  </div>;
}
