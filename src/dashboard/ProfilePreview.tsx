import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { PersonalProfile, ProfileSection, RecoveryProfile } from '../../shared/profile';
import { myProfile } from '../auth/apiClient';
import { usePageTitle } from '../components/PagePanel';
import { ContactActions, PersonalProfileContent } from '../components/ProfileCard';
import { DashboardStatus, useDashboardResource } from './resource';

export function PersonalPreview({ profile }: { profile: PersonalProfile }) {
  const { t } = useTranslation();
  return <section className="customer-card customer-preview">
    <PersonalProfileContent profile={profile} heading={t('dashboard.personalPreview')} emptyText={t('dashboard.emptyPersonal')} />
  </section>;
}

export function RecoveryPreview({ profile }: { profile: RecoveryProfile }) {
  const { t } = useTranslation();
  return <section className="customer-card customer-preview">
    <ShieldAlert size={26} aria-hidden="true" />
    <h2>{t('dashboard.lostHeading')}</h2>
    <ContactActions phone={profile.recoveryPhone} whatsapp={profile.recoveryWhatsapp} />
    {profile.rewardMessage && <p className="profile-plain-text" dir="auto">{profile.rewardMessage}</p>}
    {!profile.recoveryPhone && !profile.recoveryWhatsapp && !profile.rewardMessage && <p>{t('dashboard.emptyRecovery')}</p>}
  </section>;
}

export function ProfilePreviewPage() {
  const { t } = useTranslation();
  const [section, setSection] = useState<ProfileSection>('personal');
  const { data, error, retry } = useDashboardResource(myProfile);
  usePageTitle(t('dashboard.preview'));
  return <>
    <header><h1>{t('dashboard.preview')}</h1><p>{t('dashboard.privateNote')}</p></header>
    <fieldset className="customer-actions preview-switch">
      <legend className="sr-only">{t('dashboard.previewMode')}</legend>
      {(['personal', 'recovery'] as const).map((mode) => <label key={mode}>
        <input type="radio" name="preview-mode" value={mode} checked={section === mode} onChange={() => setSection(mode)} />
        {t(mode === 'personal' ? 'dashboard.personalPreview' : 'dashboard.recoveryPreview')}
      </label>)}
    </fieldset>
    {!data ? <DashboardStatus error={error} retry={retry} /> : section === 'personal'
      ? <PersonalPreview profile={data.personal} /> : <RecoveryPreview profile={data.recovery} />}
    <Link className="text-link" to={section === 'personal' ? '/dashboard/profile' : '/dashboard/recovery'}>
      {t(section === 'personal' ? 'dashboard.editPersonal' : 'dashboard.recovery')}
    </Link>
  </>;
}
