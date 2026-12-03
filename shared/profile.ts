import parsePhoneNumber, { type CountryCode } from 'libphonenumber-js/max';
import type { OwnedWallet } from './wallets';

export const platforms = ['facebook', 'instagram', 'linkedin', 'tiktok', 'snapchat', 'x', 'youtube', 'custom'] as const;
export type Platform = (typeof platforms)[number];
export type SocialLink = { platform: Platform; label: string; url: string };
export type PersonalProfile = {
  fullName: string;
  professionalTitle: string;
  bio: string;
  phone: string;
  whatsapp: string;
  publicEmail: string;
  website: string;
  socialLinks: SocialLink[];
};
export type RecoveryProfile = { recoveryPhone: string; recoveryWhatsapp: string; rewardMessage: string };
export type ProfileSections = { personal: PersonalProfile; recovery: RecoveryProfile };
export type ProfileSection = keyof ProfileSections;
export type ProfileView = ProfileSections & {
  eligible: boolean;
  versions: Record<ProfileSection, number>;
  readiness: Record<ProfileSection, boolean>;
};
export type DashboardView = ProfileView & {
  wallets: OwnedWallet[];
  counts: { total: number; enabled: number; disabled: number };
};

export const emptyPersonal: PersonalProfile = {
  fullName: '', professionalTitle: '', bio: '', phone: '', whatsapp: '', publicEmail: '', website: '', socialLinks: [],
};
export const emptyRecovery: RecoveryProfile = { recoveryPhone: '', recoveryWhatsapp: '', rewardMessage: '' };
export const profileLimits = {
  fullName: 80, professionalTitle: 80, bio: 320, phone: 40, whatsapp: 40, publicEmail: 254, website: 768,
  recoveryPhone: 40, recoveryWhatsapp: 40, rewardMessage: 180, label: 48, url: 768, socialLinks: 10,
} as const;

const unsafeText = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const hostedPlatforms: Record<Exclude<Platform, 'custom'>, readonly string[]> = {
  facebook: ['facebook.com', 'm.facebook.com'],
  instagram: ['instagram.com'],
  linkedin: ['linkedin.com'],
  tiktok: ['tiktok.com'],
  snapchat: ['snapchat.com'],
  x: ['x.com', 'twitter.com'],
  youtube: ['youtube.com'],
};

export function normalizeProfileText(value: unknown, max: number, multiline = false): string | null {
  if (typeof value !== 'string' || value.length > max) return null;
  const clean = value.replace(/\r\n/g, '\n').trim();
  if (unsafeText.test(clean) || (!multiline && /[\n\t]/u.test(clean))) return null;
  return clean;
}

export function normalizeProfilePhone(value: unknown, country: CountryCode = 'EG'): string | null {
  const text = normalizeProfileText(value, profileLimits.phone);
  if (!text) return text;
  const number = text.replace(/[\u0660-\u0669\u06f0-\u06f9]/gu, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/[ ().-]/g, '').replace(/^00/, '+');
  if (!/^\+?\d{4,15}$/.test(number)) return null;
  if (number.startsWith('+20') || (country === 'EG' && !number.startsWith('+'))) {
    const national = number.startsWith('+20') ? number.slice(3) : number.replace(/^0/, '');
    return /^1[0125]\d{8}$/.test(national) ? '+20' + national : null;
  }
  const parsed = parsePhoneNumber(number, { defaultCountry: country, extract: false });
  return parsed?.isValid() ? parsed.number : null;
}

export function normalizeContactEmail(value: unknown): string | null {
  const email = normalizeProfileText(value, profileLimits.publicEmail);
  if (!email) return email;
  const [local, domain, extra] = email.split('@');
  if (!local || local.length > 64 || !domain || extra !== undefined
    || !/^[\p{L}\p{M}\p{N}!#$%&'*+\-/=?^_`{|}~]+(?:\.[\p{L}\p{M}\p{N}!#$%&'*+\-/=?^_`{|}~]+)*$/u.test(local)) return null;
  const labels = domain.split('.');
  return labels.length >= 2 && labels.every((label) =>
    /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]{0,61}[\p{L}\p{M}\p{N}])?$/u.test(label)) ? email : null;
}

export function normalizeProfileUrl(value: unknown): string | null {
  const text = normalizeProfileText(value, profileLimits.url);
  if (!text) return text;
  if (!/^https:\/\//i.test(text) || /[\s\\\p{Cf}]/u.test(text)) return null;
  const url = URL.parse(text);
  if (!url || url.protocol !== 'https:' || !url.hostname || url.username || url.password
    || url.href.length > profileLimits.url) return null;
  return url.href;
}

export function normalizeSocialUrl(value: unknown, platform: Platform): string | null {
  if (platform !== 'custom' && typeof value === 'string' && /^@?[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}$/.test(value)
    && !value.includes('..')) {
    const prefix = { linkedin: 'in/', tiktok: '@', youtube: '@', snapchat: 'add/', facebook: '', instagram: '', x: '' }[platform];
    value = 'https://' + hostedPlatforms[platform][0] + '/' + prefix + value.replace(/^@/, '');
  }
  const href = normalizeProfileUrl(value);
  if (!href || platform === 'custom') return href;
  const url = new URL(href);
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/%([\da-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
  if (url.port || !hostedPlatforms[platform].includes(host) || path === '/'
    || /^\/(?:l\.php|flx\/warn|redirect(?:\/|$)|url(?:\/|$))/i.test(path)) return null;
  return href;
}

export function profileReadiness(personal: PersonalProfile, recovery: RecoveryProfile): ProfileView['readiness'] {
  return {
    personal: Boolean(personal.fullName && (personal.phone || personal.whatsapp || personal.publicEmail || personal.website || personal.socialLinks.length)),
    recovery: Boolean(recovery.recoveryPhone || recovery.recoveryWhatsapp),
  };
}

export function profileInitials(name: string, locale?: string): string {
  return name.trim().split(/\s+/u).filter(Boolean).slice(0, 2).map((word) =>
    (Array.from(word)[0] ?? '').toLocaleUpperCase(locale)).join('') || 'S';
}
