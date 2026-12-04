import { firstWalletPage, useWalletPicker, WalletPicker, WalletSelection } from './WalletPicker';
import { signOut } from '@firebase/auth';
import { ContactRound, Eye, LayoutDashboard, Settings, ShieldCheck, WalletCards as WalletIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation, useParams, useSearchParams } from 'react-router';
import { walletIdPattern } from '../../shared/wallets';
import type { OwnedWallet } from '../../shared/wallets';
import { myWallet } from '../auth/apiClient';
import { useAuth } from '../auth/AuthContext';
import { nextQuery } from '../auth/navigation';
import { useAuthTask } from '../auth/useAuthTask';
import { usePageTitle } from '../components/PagePanel';
import { LanguageSwitcher } from '../components/SiteLayout';
import { firebaseAuth } from '../config/firebase';
import { cardUrl } from '../config/qr';
import { MyWallets, WalletFacts } from '../pages/MyWallets';
import { DashboardStatus, useDashboardResource } from './resource';
import { WalletModeControl } from './WalletModeControl';

const navigation = [
  { path: '/dashboard/profile', label: 'ux.profile', icon: ContactRound, wallet: true },
  { path: '/dashboard/recovery', label: 'dashboard.recovery', icon: ShieldCheck, wallet: true },
  { path: '/dashboard/preview', label: 'dashboard.preview', icon: Eye, wallet: true },
  { path: '/dashboard', label: 'dashboard.overview', icon: LayoutDashboard, wallet: true },
  { path: '/dashboard/wallets', label: 'wallets.title', icon: WalletIcon, wallet: false },
  { path: '/dashboard/settings', label: 'ux.settings', icon: Settings, wallet: false },
] as const;

export function DashboardLayout() {
  const { user } = useAuth();
  return <DashboardShell key={user?.uid} />;
}

function DashboardShell() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const { key, pathname, search } = useLocation();
  const [selection, setSelection] = useState<{ key: string; id: string }>();
  const setSelected = useCallback((id: string) => setSelection({ key, id }), [key]);
  const walletPath = /^\/dashboard\/wallets\/([^/]+)$/.exec(pathname);
  const target = selection?.key === key ? selection.id : walletPath?.[1] ?? params.get('wallet') ?? selection?.id ?? '';
  const query = walletIdPattern.test(target) ? `?wallet=${target}` : '';
  return <div className="shell customer-shell">
    <aside className="customer-sidebar">
      <nav aria-label={t('dashboard.navigation')}>
        {[navigation.slice(0, 3), navigation.slice(3)].map((group, index) => <div key={index} className={index === 0 ? 'journey-nav' : 'workspace-nav'}>
          {group.map(({ path, label, icon: Icon, wallet }) => <NavLink to={path + (pathname === path ? search : wallet ? query : '')}
            key={path} end={path === '/dashboard'}>
            <Icon size={18} aria-hidden="true" /><span>{t(label)}</span>
          </NavLink>)}
        </div>)}
      </nav>
    </aside>
    <div className="customer-main"><WalletSelection.Provider value={setSelected}><Outlet /></WalletSelection.Provider></div>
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

export function DashboardOverview() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const target = params.get('wallet');
  const load = useCallback((signal: AbortSignal) => firstWalletPage(signal, target), [target]);
  const { data, error, retry } = useDashboardResource(load);
  usePageTitle(t('dashboard.overview'));
  return <>
    <header><h1>{t('dashboard.overview')}</h1></header>
    {!data ? <DashboardStatus error={error} retry={retry} wallet /> : data.wallets.length
      ? <CurrentWallet page={data} /> : <section className="customer-card"><p>{t('wallets.empty')}</p>
        <Link className="button button-primary" to="/dashboard/wallets#activate-another">{t('wallets.add')}</Link></section>}
  </>;
}

function CurrentWallet({ page }: { page: Awaited<ReturnType<typeof firstWalletPage>> }) {
  const { t } = useTranslation();
  const picker = useWalletPicker(page, true);
  const wallet = picker.selected;
  const lost = wallet?.mode === 'lost';
  const query = wallet ? '?wallet=' + wallet.publicId : '';
  return <section className="customer-card current-wallet">
    <h2>{t('ux.current')}</h2>
    <WalletPicker picker={picker} />
    {wallet && <>
      <div className="wallet-status" data-lost={lost && wallet.isEnabled}>
        <ShieldCheck size={18} aria-hidden="true" /><strong>{t(!wallet.isEnabled ? 'wallets.disabled' : lost ? 'publicModes.lostActive' : 'publicModes.protected')}</strong>
        <p>{t(wallet.profilePublished && wallet.isEnabled ? 'publicModes.detailsPublic' : 'publicModes.detailsHidden')}</p>
      </div>
      <Link className="button button-primary" to={'/dashboard/recovery' + query}>{t('publicModes.manageRecovery')}</Link>
      <div className="customer-actions">
        <Link className="text-link" to={'/dashboard/profile' + query}>{t('dashboard.editPersonal')}</Link>
        <Link className="text-link" to={'/c/' + wallet.publicId}>{t('activation.viewCard')}</Link>
        <Link className="text-link" to={'/dashboard/wallets/' + wallet.publicId}>{t('ux.walletSettings')}</Link>
      </div>
    </>}
  </section>;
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
      <LanguageSwitcher label={t('dashboard.language')} />
      {providers.includes('password') && <Link className="text-link" to={`/forgot-password${nextQuery('/dashboard/settings')}`}>{t('auth.forgot')}</Link>}
      <DashboardSignOut />
    </div>
  </section>;
}
