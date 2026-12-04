import { ExternalLink } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import type { ProfileSection, ProfileView } from '../../shared/profile';
import { myProfile } from '../auth/apiClient';
import { usePageTitle } from '../components/PagePanel';
import { PersonalCardView, RecoveryCardView } from '../pages/PublicWalletProfile';
import { DashboardStatus, useDashboardResource } from './resource';
import { firstWalletPage, useWalletPicker, WalletPicker } from './WalletPicker';

export function ProfilePreviewPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const target = params.get('wallet');
  const load = useCallback(async (signal: AbortSignal) => {
    const [profile, page] = await Promise.all([myProfile(signal), firstWalletPage(signal, target)]);
    return { profile, page };
  }, [target]);
  const { data, error, retry } = useDashboardResource(load);
  usePageTitle(t('ux.previewCard'));
  return <>
    <header><h1>{t('ux.previewCard')}</h1><p>{t('dashboard.privateNote')}</p></header>
    {!data ? <DashboardStatus error={error} retry={retry} /> : <Preview profile={data.profile} page={data.page} />}
  </>;
}

function Preview({ profile, page }: { profile: ProfileView; page: Awaited<ReturnType<typeof firstWalletPage>> }) {
  const { t } = useTranslation();
  const picker = useWalletPicker(page);
  const [choice, setChoice] = useState<ProfileSection>();
  const wallet = picker.selected;
  const section = choice ?? (wallet?.mode === 'lost' ? 'recovery' : 'personal');
  const query = wallet ? `?wallet=${wallet.publicId}` : '';
  return <div className="profile-workspace preview-workspace">
    <aside className="customer-card profile-wallet">
      {page.wallets.length > 0 && <><h2>{t('ux.current')}</h2><WalletPicker picker={picker} /></>}
      <fieldset className="preview-switch">
        <legend>{t('dashboard.previewMode')}</legend>
        {(['personal', 'recovery'] as const).map((mode) => <label key={mode}>
          <input type="radio" name="preview-mode" value={mode} checked={section === mode} onChange={() => setChoice(mode)} />
          {t(mode === 'personal' ? 'dashboard.personalPreview' : 'dashboard.recoveryPreview')}
        </label>)}
      </fieldset>
      {wallet && <>
        <p className="small-copy">{t(!wallet.isEnabled ? 'wallets.disabled' : wallet.profilePublished && (wallet.mode === 'lost') === (section === 'recovery')
          ? 'publicModes.detailsPublic' : 'ux.previewPrivate')}</p>
        <Link className="button button-outline" to={'/c/' + wallet.publicId}><ExternalLink size={16} aria-hidden="true" />{t('activation.viewCard')}</Link>
      </>}
      <Link className="text-link" to={'/dashboard/' + (section === 'personal' ? 'profile' : 'recovery') + query}>
        {t(section === 'personal' ? 'dashboard.editPersonal' : 'publicModes.editRecovery')}
      </Link>
    </aside>
    <div className="preview-frame">{section === 'personal' ? <PersonalCardView profile={profile.personal} preview />
      : <RecoveryCardView profile={profile.recovery} preview />}</div>
  </div>;
}
