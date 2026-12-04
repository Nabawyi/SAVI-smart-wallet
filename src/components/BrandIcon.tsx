import { Globe2, Video } from 'lucide-react';
import { faFacebook, faInstagram, faLinkedin, faSnapchat, faTelegram, faWhatsapp, faXTwitter, faYoutube } from '@fortawesome/free-brands-svg-icons';
import type { Platform } from '../../shared/profile';

const marks = { facebook: faFacebook, instagram: faInstagram, linkedin: faLinkedin, snapchat: faSnapchat,
  telegram: faTelegram, whatsapp: faWhatsapp, x: faXTwitter, youtube: faYoutube };

export function BrandIcon({ platform }: { platform: Platform | 'whatsapp' }) {
  if (platform === 'custom') return <Globe2 size={20} aria-hidden="true" />;
  if (platform === 'tiktok') return <Video size={20} aria-hidden="true" />;
  const [width, height, , , paths] = marks[platform].icon;
  return <svg className={'brand-icon brand-' + platform} width="20" height="20" viewBox={['0', '0', width, height].join(' ')}
    aria-hidden="true" focusable="false" fill="currentColor">
    {(Array.isArray(paths) ? paths : [paths]).map((path) => <path key={path} d={path} />)}
  </svg>;
}
