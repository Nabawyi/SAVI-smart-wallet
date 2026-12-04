import { Globe2, Mail, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { normalizeContactEmail, normalizeProfilePhone, normalizeProfileUrl, normalizeSocialUrl, profileInitials } from '../../shared/profile';
import type { PersonalProfile } from '../../shared/profile';
import { BrandIcon } from './BrandIcon';

export function InitialsAvatar({ name }: { name: string }) {
  const { i18n } = useTranslation();
  return <span className="customer-avatar" aria-hidden="true">{profileInitials(name, i18n.resolvedLanguage)}</span>;
}

export function ContactActions({ phone, whatsapp, email, message }: {
  phone?: string; whatsapp?: string; email?: string; message?: string;
}) {
  const { t } = useTranslation();
  const telephone = normalizeProfilePhone(phone);
  const address = normalizeContactEmail(email);
  const chat = normalizeProfilePhone(whatsapp);
  const actions = [
    telephone && { href: 'tel:' + telephone, label: 'dashboard.call' as const, icon: <Phone size={19} aria-hidden="true" /> },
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
