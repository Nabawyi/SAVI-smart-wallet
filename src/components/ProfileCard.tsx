import { Globe2, Mail, Phone } from 'lucide-react';
import { BrandIcon } from './BrandIcon';
import { useTranslation } from 'react-i18next';
import { normalizeContactEmail, normalizeProfilePhone, normalizeProfileUrl, normalizeSocialUrl, platforms, profileInitials } from '../../shared/profile';
import type { PersonalProfile } from '../../shared/profile';

export function InitialsAvatar({ name }: { name: string }) {
  const { i18n } = useTranslation();
  return <span className="avatar customer-avatar" aria-hidden="true">{profileInitials(name, i18n.resolvedLanguage)}</span>;
}

export function whatsAppUrl(phone: string, message?: string) {
  const number = normalizeProfilePhone(phone);
  if (!number) return null;
  return `https://wa.me/${number.slice(1)}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

export function ContactActions({ phone, whatsapp, email, message, priority = false }: {
  phone?: string; whatsapp?: string; email?: string; message?: string; priority?: boolean;
}) {
  const { t } = useTranslation();
  const telephone = normalizeProfilePhone(phone);
  const address = normalizeContactEmail(email);
  const chat = whatsAppUrl(whatsapp ?? '', message);
  if (!telephone && !chat && !address) return null;
  return <div className="customer-actions">
    {telephone && <a className={`button ${priority ? 'button-primary' : 'button-outline'}`} href={`tel:${telephone}`}><Phone size={16} aria-hidden="true" />{t('dashboard.call')}</a>}
    {chat && <a className={`button ${priority && !telephone ? 'button-primary' : 'button-outline'}`} href={chat} target="_blank" rel="noopener noreferrer">
      <BrandIcon platform="whatsapp" />{t('dashboard.message')}</a>}
    {address && <a className="button button-outline" href={`mailto:${encodeURIComponent(address).replace('%40', '@')}`}>
      <Mail size={16} aria-hidden="true" />{t('dashboard.emailAction')}</a>}
  </div>;
}

export function PersonalProfileContent({ profile, heading, emptyText, standalone = false }: {
  profile: Partial<PersonalProfile>; heading: string; emptyText: string; standalone?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const website = normalizeProfileUrl(profile.website);
  const links = (profile.socialLinks ?? []).flatMap(({ label, url, platform }) => {
    const href = platforms.includes(platform) && normalizeSocialUrl(url, platform);
    return href ? [{ label, href, platform }] : [];
  });
  const Heading = standalone ? 'h1' : 'h2';
  const hasDetails = Object.values(profile).some((value) => value?.length);
  return <>
    <div className="customer-welcome">
      {profile.fullName && <InitialsAvatar name={profile.fullName} />}
      <div><Heading dir="auto">{profile.fullName || heading}</Heading>
        {profile.professionalTitle && <p dir="auto">{profile.professionalTitle}</p>}</div>
    </div>
    {profile.bio && <p className="profile-plain-text" dir="auto">{profile.bio}</p>}
    <ContactActions phone={profile.phone} whatsapp={profile.whatsapp} email={profile.publicEmail} />
    {(website || links.length > 0) && <ul className="customer-preview-links">
      {website && <li><a href={website} className="text-link customer-url" target="_blank" rel="noopener noreferrer">
        <Globe2 size={16} aria-hidden="true" /> {t('dashboard.fields.website')}</a></li>}
      {links.map(({ label, href, platform }, index) => <li key={index}><a className="text-link" dir="auto" href={href}
        target="_blank" rel="noopener noreferrer"><BrandIcon platform={platform} /> {platform === 'tiktok' &&
          !['ar', 'en'].some((lng) => label.trim().toLowerCase() === i18n.t('dashboard.platforms.tiktok', { lng }).toLowerCase())
          && <span>{t('dashboard.platforms.tiktok')} · </span>}{label}</a></li>)}
    </ul>}
    {!hasDetails && <p>{emptyText}</p>}
  </>;
}
