import { Grid2X2, LayoutDashboard, Package, QrCode, Settings, ShieldCheck } from 'lucide-react';
import { signOut } from '@firebase/auth';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet } from 'react-router';
import { apiGet, ApiClientError } from '../auth/apiClient';
import { useAuth } from '../auth/AuthContext';
import { PagePanel } from '../components/PagePanel';
import { firebaseAuth } from '../config/firebase';

const sections = [
  { path: '/admin', title: 'overview', icon: LayoutDashboard },
  { path: '/admin/generate', title: 'generate', icon: QrCode },
  { path: '/admin/wallets', title: 'wallets', icon: Grid2X2 },
  { path: '/admin/orders', title: 'orders', icon: Package },
  { path: '/admin/settings', title: 'settings', icon: Settings },
] as const;

type State = 'adminReady' | 'adminDenied' | 'adminUnavailable';

export function AdminAccessPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const uid = user?.uid;
  const [check, setCheck] = useState<{ uid: string; state: State }>();
  const [attempt, setAttempt] = useState(0);
  const [logoutError, setLogoutError] = useState(false);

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
  if (state === 'adminReady') return <div className="shell admin-shell">
    <aside className="admin-nav">
      <Link to="/admin" className="admin-brand"><ShieldCheck size={20} aria-hidden="true" />{t('admin.title')}</Link>
      <nav aria-label={t('admin.title')}>
        {sections.map(({ path, title, icon: Icon }) =>
          <NavLink key={path} to={path} end={path === '/admin'}><Icon size={17} aria-hidden="true" />{t(`admin.${title}`)}</NavLink>)}
      </nav>
      <button className="button button-outline" onClick={() => {
        setLogoutError(false);
        if (firebaseAuth) void signOut(firebaseAuth).catch(() => setLogoutError(true));
      }}>{t('auth.logout')}</button>
      {logoutError && <p role="alert">{t('admin.loadError')}</p>}
    </aside>
    <section className="admin-content" key={uid}>
      <p className="sr-only" role="status">{t('auth.adminReady')}</p>
      <Outlet />
    </section>
  </div>;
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
