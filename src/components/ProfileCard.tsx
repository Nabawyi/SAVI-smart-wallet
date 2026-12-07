import { Globe2, Mail, Phone, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { normalizeContactEmail, normalizeProfilePhone, normalizeProfileUrl, normalizeSocialUrl } from '../../shared/profile';
import type { PersonalProfile } from '../../shared/profile';
import { BrandIcon } from './BrandIcon';

export function ProfileEmblem() {
  return <span className="profile-emblem" aria-hidden="true"><UserRound size={32} strokeWidth={1.5} /></span>;
}

export function ContactActions({ phone, whatsapp, email, message, recovery = false }: {
  phone?: string; whatsapp?: string; email?: string; message?: string; recovery?: boolean;
}) {
  const { t } = useTranslation();
  const telephone = normalizeProfilePhone(phone);
  const address = normalizeContactEmail(email);
  const chat = normalizeProfilePhone(whatsapp);
  const actions = [
    telephone && { href: 'tel:' + telephone, label: recovery ? 'publicModes.callOwner' : 'dashboard.call', icon: <Phone size={19} aria-hidden="true" /> } as const,
    chat && {
      href: 'https://wa.me/' + chat.slice(1) + (message ? '?' + new URLSearchParams({ text: message }) : ''),
      label: 'dashboard.message' as const, icon: <BrandIcon platform="whatsapp" />, external: true,
    },
    address && {
      href: 'mailto:' + encodeURIComponent(address).replace('%40', '@'),
      label: 'dashboard.emailAction' as const, icon: <Mail size={19} aria-hidden="true" />,
    },
  ].filter((action) => !!action);
  if (!actions.length) return null;
  return <div className="finder-contacts">
    {actions.map(({ href, label, icon, external }, index) => <a key={label}
      className={'button ' + (index ? 'button-outline' : 'button-primary')} href={href}
      target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}>
      {icon}{t(label)}
    </a>)}
  </div>;
}

export function SocialActions({ profile }: { profile: Partial<PersonalProfile> }) {
  const { t } = useTranslation();
  const website = normalizeProfileUrl(profile.website);
  const links = (profile.socialLinks ?? []).flatMap(({ label, url, platform }) => {
    const href = normalizeSocialUrl(url, platform);
    return href ? [{ label, href, platform }] : [];
  });
  if (!website && !links.length) return null;
  return <ul className="finder-socials" aria-label={t('approved.social')}>
    {website && <li><a href={website} target="_blank" rel="noopener noreferrer" aria-label={t('dashboard.fields.website')}
      title={t('dashboard.fields.website')}><Globe2 size={20} aria-hidden="true" /></a></li>}
    {links.map(({ label, href, platform }, index) => <li key={index}>
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}>
        <BrandIcon platform={platform} />
      </a>
    </li>)}
  </ul>;
}
