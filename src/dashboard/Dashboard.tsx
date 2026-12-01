import { signOut } from '@firebase/auth';
import { ContactRound, Eye, LayoutDashboard, LifeBuoy, Settings, WalletCards as WalletIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useParams } from 'react-router';
import { walletIdPattern } from '../../shared/wallets';
import type { OwnedWallet } from '../../shared/wallets';
import { myDashboard, myWallet } from '../auth/apiClient';
import { useAuth } from '../auth/AuthContext';
import { nextQuery } from '../auth/navigation';
import { useAuthTask } from '../auth/useAuthTask';
import { usePageTitle } from '../components/PagePanel';
import { InitialsAvatar } from '../components/ProfileCard';
import { LanguageSwitcher } from '../components/SiteLayout';
import { firebaseAuth } from '../config/firebase';
import { cardUrl } from '../config/qr';
import { MyWallets, WalletCards, WalletFacts } from '../pages/MyWallets';
import { DashboardStatus, useDashboardResource } from './resource';
import { WalletModeControl } from './WalletModeControl';

const navigation = [
  { path: '/dashboard', label: 'dashboard.overview', icon: LayoutDashboard },
  { path: '/dashboard/wallets', label: 'wallets.title', icon: WalletIcon },
  { path: '/dashboard/profile', label: 'dashboard.personal', icon: ContactRound },
  { path: '/dashboard/recovery', label: 'dashboard.recovery', icon: LifeBuoy },
  { path: '/dashboard/preview', label: 'dashboard.preview', icon: Eye },
  { path: '/dashboard/settings', label: 'dashboard.settings', icon: Settings },
] as const;

export function DashboardLayout() {
  const { user } = useAuth();
  return <DashboardShell key={user?.uid} />;
}

function DashboardShell() {
  const { t } = useTranslation();
  return <div className="shell customer-shell">
    <aside className="customer-sidebar">
      <nav aria-label={t('dashboard.navigation')}>
        {navigation.map(({ path, label, icon: Icon }) => <NavLink to={path} key={path} end={path === '/dashboard'}>
          <Icon size={17} aria-hidden="true" />{t(label)}
        </NavLink>)}
      </nav>
    </aside>
    <div className="customer-main"><Outlet /></div>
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
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { data, error, retry } = useDashboardResource(myDashboard);
  usePageTitle(t('auth.accountTitle'));
  const name = data?.personal.fullName || user?.displayName || '';
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  return <>
    <header className="customer-welcome">
      <InitialsAvatar name={data?.personal.fullName ?? ''} />
      <div><h1>{t('auth.accountTitle')}</h1>
        <p>{name ? t('wallets.greeting', { name }) : t('auth.accountDescription')}</p></div>
    </header>
    <div className="customer-actions"><DashboardSignOut /></div>
    {!data ? <DashboardStatus error={error} retry={retry} wallet /> : <>
      <dl className="customer-metrics">
        {(['total', 'enabled', 'disabled'] as const).map((key) => <div key={key}>
          <dt>{t(`dashboard.count.${key}`)}</dt><dd>{number.format(data.counts[key])}</dd>
        </div>)}
      </dl>
      <div className="customer-grid">
        {(['personal', 'recovery'] as const).map((key) => <section className="customer-card" key={key}>
          <h2>{t(`dashboard.${key}`)}</h2>
          <p>{t(data.readiness[key] ? 'dashboard.ready' : 'dashboard.incomplete')}</p>
          {key === 'personal' && data.personal.fullName && <bdi>{data.personal.fullName}</bdi>}
          {key === 'personal' && data.personal.professionalTitle && <bdi>{data.personal.professionalTitle}</bdi>}
          {key === 'recovery' && data.recovery.recoveryPhone && <bdi dir="ltr">{data.recovery.recoveryPhone}</bdi>}
          {key === 'recovery' && data.recovery.recoveryWhatsapp && <bdi dir="ltr">{data.recovery.recoveryWhatsapp}</bdi>}
          <Link className="text-link" to={`/dashboard/${key === 'personal' ? 'profile' : 'recovery'}`}>
            {t(key === 'personal' ? 'dashboard.editPersonal' : 'dashboard.recovery')}
          </Link>
        </section>)}
      </div>
      <section className="customer-wallets">
        <h2>{t('wallets.title')}</h2>
        <p>{t('wallets.total', { total: number.format(data.counts.total) })}</p>
        <WalletCards wallets={data.wallets} />
        <div className="customer-actions">
          <Link className="button button-outline" to="/dashboard/wallets">{t('wallets.title')}</Link>
          <Link className="button button-outline" to="/dashboard/preview">{t('dashboard.preview')}</Link>
          <Link className="button button-outline" to="/dashboard/wallets#activate-another">{t('wallets.add')}</Link>
          <Link className="button button-outline" to="/dashboard/settings">{t('dashboard.settings')}</Link>
        </div>
      </section>
    </>}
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
    <bdi dir="ltr" className="customer-url">{url}</bdi>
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
      <h2>{t('wallets.identity')}</h2><bdi dir="ltr">{wallet.publicId}</bdi>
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
