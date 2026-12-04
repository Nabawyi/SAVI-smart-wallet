import { ContactRound, Eye, EyeOff, Link2, MessageSquare, Phone, Shield, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { InitialsAvatar } from '../components/ProfileCard';
import { usePageTitle } from '../components/PagePanel';
import type { ProfileView } from '../../shared/profile';
import { CustomerIntro, CustomerRow, WalletStatus } from './CustomerSections';
import { DashboardStatus, useCustomerProfile } from './resource';
import { firstWalletPage, useWalletPicker, WalletPicker } from './WalletPicker';
import { WalletModeControl } from './WalletModeControl';

const profileRows = [
  { panel: 'identity', label: 'approved.identity', icon: UserRound },
  { panel: 'contact', label: 'ux.contacts', icon: ContactRound },
  { panel: 'social', label: 'approved.social', icon: Link2 },
  { panel: 'visibility', label: 'ux.visibility', icon: EyeOff },
] as const;

export function CustomerHome({ recovery = false }: { recovery?: boolean }) {
  const { t } = useTranslation();
  const { data, error, retry } = useCustomerProfile();
  const heading = t(recovery ? 'dashboard.recovery' : 'dashboard.personal');
  usePageTitle(heading);
  return <div className="customer-journey">
    <CustomerIntro title={heading} description={t(recovery ? 'approved.recoveryHelp' : 'approved.profileHelp')}>
      {recovery ? <span className="recovery-emblem"><Shield size={32} strokeWidth={1.6} aria-hidden="true" /></span>
        : <InitialsAvatar name={data?.personal.fullName ?? ''} />}
    </CustomerIntro>
    {data ? <CustomerCards key={recovery ? 'recovery' : 'profile'} data={data} recovery={recovery} />
      : <DashboardStatus error={error} retry={retry} wallet />}
  </div>;
}

export function RecoveryHome() {
  return <CustomerHome recovery />;
}

function CustomerCards({ data, recovery }: {
  data: ProfileView & { page: Awaited<ReturnType<typeof firstWalletPage>> }; recovery: boolean;
}) {
  const { t } = useTranslation();
  const picker = useWalletPicker(data.page, true);
  const wallet = picker.selected;
  const query = wallet ? '?wallet=' + wallet.publicId : '';
  return <>
    <section className="customer-card journey-status-card">
      {wallet ? recovery ? <WalletModeControl key={wallet.publicId} wallet={wallet} profile={data} onChange={picker.update} />
        : <><WalletStatus wallet={wallet} /><Link className="button button-primary full-width" to={'/dashboard/recovery' + query}>
          {t('publicModes.manageRecovery')}</Link></>
        : <><h2>{t(data.page.total ? 'ux.current' : 'wallets.empty')}</h2>
          <p>{t(data.page.total ? 'ux.choose' : 'wallets.addInstructions')}</p>
          {!data.page.total && <Link className="button button-primary full-width" to="/dashboard/wallets#activate-another">{t('wallets.add')}</Link>}</>}
      {picker.hasChoices && <WalletPicker picker={picker} />}
    </section>
    <ul className="customer-card customer-rows" aria-label={t(recovery ? 'approved.recoverySettings' : 'approved.profileSettings')}>
      {recovery ? <>
        <CustomerRow to={'/dashboard/recovery/message' + query} label={t('ux.finderMessage')} icon={MessageSquare} />
        <CustomerRow to={'/dashboard/recovery/contact' + query} label={t('approved.contactMethods')} icon={Phone} />
        <CustomerRow to={'/dashboard/preview' + query}
          label={t(wallet?.mode === 'lost' && wallet.isEnabled ? 'approved.previewRecovery' : 'approved.previewPublic')} icon={Eye} />
      </> : profileRows.map(({ panel, label, icon }) => <CustomerRow key={panel} to={'/dashboard/profile/' + panel + query} label={t(label)} icon={icon} />)}
    </ul>
  </>;
}
