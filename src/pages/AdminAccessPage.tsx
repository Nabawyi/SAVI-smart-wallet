import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { apiGet, ApiClientError } from '../auth/apiClient';
import { useAuth } from '../auth/AuthContext';
import { PagePanel } from '../components/PagePanel';

type State = 'adminReady' | 'adminDenied' | 'adminUnavailable';

export function AdminAccessPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const uid = user?.uid;
  const [check, setCheck] = useState<{ uid: string; state: State }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!uid) return;
    const controller = new AbortController();
    void apiGet('/api/admin/health', controller.signal).then((data) => {
      if (!controller.signal.aborted) {
        setCheck({ uid, state: data.status === 'ok' && data.firestore === 'reachable' ? 'adminReady' : 'adminUnavailable' });
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        const denied = error instanceof ApiClientError && (error.status === 403 || error.status === 401);
        setCheck({ uid, state: denied ? 'adminDenied' : 'adminUnavailable' });
      }
    });
    return () => controller.abort();
  }, [uid, attempt]);

  const state = check && check.uid === uid ? check.state : undefined;
  return (
    <PagePanel icon={ShieldCheck} title={t('auth.adminTitle')}>
      <p className="notice" role={state === 'adminDenied' || state === 'adminUnavailable' ? 'alert' : 'status'}>
        {t(state ? `auth.${state}` : 'auth.working')}
      </p>
      {state === 'adminUnavailable' && (
        <button type="button" className="button button-outline" onClick={() => {
          setCheck(undefined);
          setAttempt((value) => value + 1);
        }}>{t('auth.adminRetry')}</button>
      )}
      <Link to="/dashboard" className="text-link">{t('auth.accountLink')}</Link>
    </PagePanel>
  );
}
