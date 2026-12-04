import { Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { normalizeProfilePhone } from '../../shared/profile';
import type { PublicCard } from '../../shared/wallets';
import logo from '../assets/savi-logo.png';
import { ContactActions, InitialsAvatar, SocialActions } from '../components/ProfileCard';

export function FinderLayout({ children, lost = false }: { children: ReactNode; lost?: boolean }) {
  const { t } = useTranslation();
  return <div className="finder-shell">
    <header className="finder-brand"><Link to="/" aria-label={t('common.home')}><img src={logo} alt="SAVI" width="480" height="75" /></Link></header>
    <div className={lost ? 'finder-body finder-body-lost' : 'finder-body'}>{children}</div>
    <footer className="finder-footer"><Link to="/">{t('approved.poweredBy')}</Link></footer>
  </div>;
}

export function PublicWalletView({ card, preview = false, demo = false, children }: {
  card: PublicCard; preview?: boolean; demo?: boolean; children?: ReactNode;
}) {
  const { t } = useTranslation();
  const Heading = preview ? 'h2' : 'h1';
  if (card.state !== 'activated') {
    return <FinderLayout><div className="finder-empty">
      <Heading>{t(card.state === 'disabled' ? 'card.disabledTitle' : 'card.welcomeTitle')}</Heading>
      <p>{t(card.state === 'disabled' ? 'card.disabledDescription' : 'card.welcomeDescription')}</p>
      {card.state === 'disabled' && <Link className="text-link" to="/support">{t('common.support')}</Link>}
    </div></FinderLayout>;
  }
  if (card.mode === 'lost') {
    const phone = normalizeProfilePhone(card.profile?.recoveryPhone) || undefined;
    const whatsapp = normalizeProfilePhone(card.profile?.recoveryWhatsapp) || undefined;
    return <FinderLayout lost>
      <article className="finder-card finder-card-lost">
        <div className="finder-banner">
          <Wallet size={34} strokeWidth={1.55} aria-hidden="true" />
          <p className="finder-state">{t('approved.reportedLost')}</p>
        </div>
        <div className="finder-content">
          {demo && <p className="finder-state">{t('common.demoCard')}</p>}
          <Heading>{t('publicModes.foundHeading')}</Heading>
          <p className="profile-plain-text" dir="auto">{card.profile?.rewardMessage || t('publicModes.recoveryInstructions')}</p>
          <ContactActions phone={phone} whatsapp={whatsapp} message={t('publicModes.whatsappMessage')} />
          {!phone && !whatsapp && <p>{t('publicModes.recoveryFallback')} <Link className="text-link" to="/support">{t('common.support')}</Link></p>}
          {children}
        </div>
      </article>
    </FinderLayout>;
  }
  const profile = card.mode === 'personal' ? card.profile : undefined;
  return <FinderLayout>
    <article className="finder-card finder-card-personal">
      <div className="finder-cover" aria-hidden="true" />
      <div className="finder-content">
        {profile?.fullName && <InitialsAvatar name={profile.fullName} />}
        {demo && <p className="finder-state">{t('common.demoCard')}</p>}
        <Heading dir="auto">{profile?.fullName || t('publicModes.personalHeading')}</Heading>
        {profile?.professionalTitle && <p className="finder-role" dir="auto">{profile.professionalTitle}</p>}
        {profile?.bio && <p className="profile-plain-text" dir="auto">{profile.bio}</p>}
        {profile && Object.keys(profile).length > 0 ? <>
          <ContactActions phone={profile.phone} whatsapp={profile.whatsapp} email={profile.publicEmail} />
          <SocialActions profile={profile} />
        </> : <p>{t('publicModes.personalFallback')}</p>}
        {children ?? <Link to="/support" className="text-link finder-help">{t('card.found')}</Link>}
      </div>
    </article>
  </FinderLayout>;
}
