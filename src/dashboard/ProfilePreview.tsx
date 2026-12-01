import { Globe2, Mail, MessageCircle, Phone, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { PersonalProfile, ProfileSection, RecoveryProfile } from '../../shared/profile';
import { myProfile } from '../auth/apiClient';
import { usePageTitle } from '../components/PagePanel';
import { InitialsAvatar } from './Dashboard';
import { DashboardStatus, useDashboardResource } from './resource';

function ContactButtons({ phone, whatsapp, email }: { phone: string; whatsapp: string; email?: string }) {
  const { t } = useTranslation();
  if (!phone && !whatsapp && !email) return null;
  return <div className="customer-actions">
    {phone && <a className="button button-outline" href={`tel:${phone}`}><Phone size={16} aria-hidden="true" />{t('dashboard.call')}</a>}
    {whatsapp && <a className="button button-outline" href={`https://wa.me/${whatsapp.slice(1)}`} target="_blank" rel="noopener noreferrer">
      <MessageCircle size={16} aria-hidden="true" />{t('dashboard.message')}</a>}
    {email && <a className="button button-outline" href={`mailto:${encodeURIComponent(email).replace('%40', '@')}`}>
      <Mail size={16} aria-hidden="true" />{t('dashboard.emailAction')}</a>}
  </div>;
}

export function PersonalPreview({ profile }: { profile: PersonalProfile }) {
  const { t } = useTranslation();
  return <section className="customer-card customer-preview">
    <div className="customer-welcome">
      <InitialsAvatar name={profile.fullName} />
      <div><h2 dir="auto">{profile.fullName || t('dashboard.personalPreview')}</h2>
        {profile.professionalTitle && <p dir="auto">{profile.professionalTitle}</p>}</div>
    </div>
    {profile.bio && <p className="profile-plain-text" dir="auto">{profile.bio}</p>}
    <ContactButtons phone={profile.phone} whatsapp={profile.whatsapp} email={profile.publicEmail} />
    {profile.website && <a href={profile.website} className="text-link customer-url" target="_blank" rel="noopener noreferrer">
      <Globe2 size={16} aria-hidden="true" /> {t('dashboard.fields.website')}</a>}
    {profile.socialLinks.length > 0 && <ul className="customer-preview-links">
      {profile.socialLinks.map((link, index) => <li key={index}><a className="text-link" dir="auto" href={link.url}
        target="_blank" rel="noopener noreferrer">{link.label}</a></li>)}
    </ul>}
    {!Object.values(profile).some((value) => value.length) && <p>{t('dashboard.emptyPersonal')}</p>}
  </section>;
}

export function RecoveryPreview({ profile }: { profile: RecoveryProfile }) {
  const { t } = useTranslation();
  return <section className="customer-card customer-preview">
    <ShieldAlert size={26} aria-hidden="true" />
    <h2>{t('dashboard.lostHeading')}</h2>
    <ContactButtons phone={profile.recoveryPhone} whatsapp={profile.recoveryWhatsapp} />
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
