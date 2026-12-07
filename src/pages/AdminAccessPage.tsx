import { CircleUserRound, Grid2X2, KeyRound, LayoutDashboard, LogOut, Package, QrCode, Settings, ShieldCheck } from 'lucide-react';
import { signOut } from '@firebase/auth';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet } from 'react-router';
import { apiGet, ApiClientError } from '../auth/apiClient';
import { useAuth } from '../auth/AuthContext';
import { PagePanel } from '../components/PagePanel';
import { firebaseAuth } from '../config/firebase';
import { LanguageSwitcher } from '../components/SiteLayout';
import { ThemeToggle } from '../components/ThemeToggle';
import logo from '../assets/savi-logo.png';

const sections = [
  { path: '/admin', title: 'overview', icon: LayoutDashboard },
  { path: '/admin/orders', title: 'orders', icon: Package },
  { path: '/admin/wallets', title: 'wallets', icon: Grid2X2 },
  { path: '/admin/generate', title: 'generate', icon: QrCode },
  { path: '/admin/activation', title: 'activation', icon: KeyRound },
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
  if (state === 'adminReady') return <div className="admin-shell">
    <aside className="admin-nav">
      <div className="admin-brand"><img src={logo} alt="SAVI" width="480" height="75" /></div>
      <nav aria-label={t('admin.title')}>
        {sections.map(({ path, title, icon: Icon }) =>
          <NavLink key={path} to={path} end={path === '/admin'}><Icon size={19} aria-hidden="true" />{t(`admin.${title}`)}</NavLink>)}
      </nav>
    </aside>
    <div className="admin-workspace">
      <header className="admin-topbar">
        <span>{t('admin.title')}</span>
        <div className="admin-actions">
          <LanguageSwitcher />
          <ThemeToggle />
          <details className="admin-menu">
            <summary aria-label={t('admin.account')}><CircleUserRound size={18} aria-hidden="true" /><span>{t('admin.account')}</span></summary>
            <div className="admin-menu-items">
              <Link className="button button-outline" to="/dashboard">{t('auth.accountLink')}</Link>
              <button className="button button-outline" onClick={() => {
                setLogoutError(false);
                if (firebaseAuth) void signOut(firebaseAuth).catch(() => setLogoutError(true));
              }}><LogOut size={16} aria-hidden="true" />{t('auth.logout')}</button>
              {logoutError && <p role="alert">{t('admin.loadError')}</p>}
            </div>
          </details>
        </div>
      </header>
      <section className="admin-content" key={uid}>
        <p className="sr-only" role="status">{t('auth.adminReady')}</p>
        <Outlet />
      </section>
    </div>
  </div>;
  return (
    <PagePanel icon={ShieldCheck} title={t('auth.adminTitle')}>
      <LanguageSwitcher />
      <ThemeToggle />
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
