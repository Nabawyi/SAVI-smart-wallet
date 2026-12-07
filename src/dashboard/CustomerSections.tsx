import { ChevronRight, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { OwnedWallet } from '../../shared/wallets';

export function CustomerIntro({ title, description, children }: {
  title: string; description?: string; children?: ReactNode;
}) {
  return <header className="customer-intro">
    {children}
    <h1>{title}</h1>
    {description && <p>{description}</p>}
  </header>;
}

export function CustomerRow({ to, label, icon: Icon }: { to: string; label: string; icon: LucideIcon }) {
  return <li><Link className="customer-row" to={to}>
    <Icon size={20} aria-hidden="true" />
    <span>{label}</span>
    <ChevronRight size={18} className="directional-chevron" aria-hidden="true" />
  </Link></li>;
}

export function WalletStatus({ wallet }: { wallet: OwnedWallet }) {
  const { t } = useTranslation();
  const lost = wallet.mode === 'lost' && wallet.isEnabled;
  const Icon = !wallet.isEnabled ? ShieldOff : lost ? ShieldAlert : ShieldCheck;
  return <div className="wallet-status" data-lost={lost}>
    <Icon size={22} aria-hidden="true" />
    <div>
      <h2>{t(wallet.isEnabled ? 'publicModes.currentMode' : 'wallets.disabled')}</h2>
      {wallet.isEnabled && <strong>{t(lost ? 'publicModes.lostActive' : 'approved.personalMode')}</strong>}
      <p>{t(!wallet.isEnabled ? 'publicModes.modeDisabled' : !wallet.profilePublished ? 'publicModes.detailsHidden'
        : lost ? 'publicModes.lostSummary' : 'publicModes.personalSummary')}</p>
    </div>
  </div>;
}
