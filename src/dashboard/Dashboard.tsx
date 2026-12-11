import { WalletSelection } from './WalletPicker';
import { signOut } from '@firebase/auth';
import { ContactRound, Eye, ShieldCheck, WalletCards } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation, useParams } from 'react-router';
import { walletIdPattern } from '../../shared/wallets';
import type { OwnedWallet } from '../../shared/wallets';
import { myWallet } from '../auth/apiClient';
import { useAuth } from '../auth/AuthContext';
import { nextQuery } from '../auth/navigation';
import { useAuthTask } from '../auth/useAuthTask';
import { usePageTitle } from '../components/PagePanel';
import { firebaseAuth } from '../config/firebase';
import { cardUrl } from '../config/qr';
import { MyWallets, WalletFacts } from '../pages/MyWallets';
import { DashboardStatus, useDashboardResource } from './resource';
import { WalletModeControl } from './WalletModeControl';

const navigation = [
  { path: '/dashboard/profile', label: 'ux.profile', icon: ContactRound },
  { path: '/dashboard/recovery', label: 'dashboard.recovery', icon: ShieldCheck },
  { path: '/dashboard/preview', label: 'dashboard.preview', icon: Eye },
] as const;

export function DashboardLayout() {
  const { user } = useAuth();
  return <DashboardShell key={user?.uid} />;
}

function DashboardShell() {
  const { t } = useTranslation();
  const { key, pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const [selection, setSelection] = useState<{ key: string; id: string }>();
  const setSelected = useCallback((id: string) => setSelection({ key, id }), [key]);
  const walletPath = /^\/dashboard\/wallets\/([^/]+)$/.exec(pathname);
  const target = selection?.key === key ? selection.id : walletPath?.[1] ?? params.get('wallet') ?? selection?.id ?? '';
  const query = walletIdPattern.test(target) ? `?wallet=${target}` : '';
  return <div className="shell customer-shell">
    <div className="customer-main"><WalletSelection.Provider value={setSelected}><Outlet /></WalletSelection.Provider></div>
    <nav className="customer-nav" aria-label={t('dashboard.navigation')}>
      <div className="customer-nav-links">
        {navigation.map(({ path, label, icon: Icon }) => {
          const active = pathname === path || pathname.startsWith(path + '/') || (pathname === '/dashboard' && path.endsWith('/profile'));
          return <Link key={path} to={path + query} aria-current={active ? 'page' : undefined}>
            <span className="customer-nav-icon"><Icon size={21} aria-hidden="true" /></span>
            <span>{t(label)}</span>
          </Link>;
        })}
      </div>
    </nav>
  </div>;
}

function DashboardSignOut() {
  const { t } = useTranslation();
  const task = useAuthTask();
  return <>
    <button type="button" className="button button-outline" disabled={task.pending} onClick={() => {
      if (firebaseAuth) void task.run(() => signOut(firebaseAuth!));
    }}>{t('auth.logout')}</button>
    {task.feedback && <p role="alert" className="notice">{task.feedback.text}</p>}
  </>;
}

export function DashboardWallets() {
  const { t } = useTranslation();
  usePageTitle(t('wallets.title'));
  return <><h1>{t('wallets.title')}</h1><MyWallets hideTitle /></>;
}

function CardQr({ url }: { url: string }) {
  const { t } = useTranslation();
  const [image, setImage] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [copy, setCopy] = useState<'ok' | 'failed'>();
  useEffect(() => {
    let active = true;
    void import('../admin/qrExport').then(({ qrImage }) => qrImage(url)).then((src) => {
      if (active) setImage(src);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [url]);
  return <section className="customer-card">
    <h2>{t('dashboard.qrTitle')}</h2>
    {image ? <img className="customer-qr" src={image} alt={t('dashboard.qrAlt')} width={240} height={240} />
      : <p role={failed ? 'alert' : 'status'}>{t(failed ? 'dashboard.qrUnavailable' : 'auth.working')}</p>}

    <div className="customer-actions">
      <button type="button" className="button button-outline" onClick={() => {
        void Promise.resolve().then(() => navigator.clipboard.writeText(url)).then(() => setCopy('ok')).catch(() => setCopy('failed'));
      }}>{t('dashboard.copyQr')}</button>
      <a className="button button-primary" href={url} target="_blank" rel="noopener noreferrer">{t('activation.viewCard')}</a>
    </div>
    {copy && <p role={copy === 'ok' ? 'status' : 'alert'}>{t(copy === 'ok' ? 'admin.copied' : 'admin.copyFailed')}</p>}
  </section>;
}

export function DashboardWalletDetails() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  usePageTitle(t('dashboard.walletDetails'));
  const load = useCallback((signal: AbortSignal) => myWallet(id, signal), [id]);
  const { data, error, retry } = useDashboardResource(load);
  return <>
    <Link to="/dashboard/wallets" className="text-link">{t('wallets.title')}</Link>
    <h1>{t('dashboard.walletDetails')}</h1>
    {!data ? <DashboardStatus error={walletIdPattern.test(id) ? error : 'FORBIDDEN'} retry={retry} wallet />
      : <WalletDetails key={data.publicId} initial={data} />}
  </>;
}

function WalletDetails({ initial }: { initial: OwnedWallet }) {
  const { t } = useTranslation();
  const [wallet, setWallet] = useState(initial);
  const url = cardUrl(wallet.publicId);
  return <div className="customer-grid">
    <section className="customer-card">
      <h2>{t('ux.walletSettings')}</h2>
      <WalletFacts wallet={wallet} />
      <WalletModeControl wallet={wallet} onChange={setWallet} />
    </section>
    {url ? <CardQr key={url} url={url} /> : <p className="notice">{t('dashboard.qrUnavailable')}</p>}
  </div>;
}

export function DashboardSettings() {
  const { t } = useTranslation();
  const { user } = useAuth();
  usePageTitle(t('dashboard.settings'));
  const providers = [...new Set(user?.providerData.map(({ providerId }) => providerId))];
  return <section className="customer-card">
    <h1>{t('dashboard.settings')}</h1>
    <dl className="wallet-facts">
      <dt>{t('auth.email')}</dt><dd><bdi dir="ltr">{user?.email}</bdi></dd>
      <dt>{t('dashboard.verification')}</dt><dd>{t('dashboard.verified')}</dd>
      {!!providers.length && <>
        <dt>{t('dashboard.providers')}</dt>
        <dd>{providers.map((provider) => t(provider === 'password' ? 'dashboard.passwordProvider' : provider === 'google.com'
          ? 'dashboard.googleProvider' : 'dashboard.otherProvider')).join(' · ')}</dd>
      </>}
    </dl>
    <div className="customer-actions">
      <Link className="button button-outline" to="/dashboard/wallets"><WalletCards size={18} aria-hidden="true" />{t('wallets.title')}</Link>
      {providers.includes('password') && <Link className="text-link" to={`/forgot-password${nextQuery('/dashboard/settings')}`}>{t('auth.forgot')}</Link>}
      <DashboardSignOut />
    </div>
  </section>;
}
