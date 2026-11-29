import { CreditCard, KeyRound, Link2, Mail, MapPin, MessageCircle, Phone, ScanLine, ShieldAlert, ShieldOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { PagePanel } from '../components/PagePanel';
import { useAuth } from '../auth/AuthContext';
import { demoCards } from '../config/site';

function UnavailableCard({ disabled = false }: { disabled?: boolean }) {
  const { t } = useTranslation();

  return (
    <PagePanel
      icon={disabled ? ShieldOff : ScanLine}
      label={disabled ? t('common.demoCard') : undefined}
      title={t(disabled ? 'card.disabledTitle' : 'card.invalidTitle')}
      description={t(disabled ? 'card.disabledDescription' : 'card.invalidDescription')}
    >
      <Link to={disabled ? '/support' : '/'} className="button button-outline">{t(disabled ? 'common.support' : 'common.backHome')}</Link>
    </PagePanel>
  );
}

function WelcomeCard() {
  const { t } = useTranslation();

  return (
    <PagePanel title={t('card.welcomeTitle')} description={t('card.welcomeDescription')} label={t('common.demoCard')} icon={ScanLine}>
      <p className="notice">{t('card.welcomeNotice')}</p>
      <Link to={`/activate/${demoCards.welcome}`} className="button button-primary full-width">{t('card.continueActivation')}</Link>
    </PagePanel>
  );
}

function PersonalCard() {
  const { t } = useTranslation();

  return (
    <PagePanel title={t('card.personalTitle')} label={t('common.demoCard')} icon={CreditCard}>
      <div className="personal-summary">
        <span className="avatar" aria-hidden="true">{t('card.demoInitials')}</span>
        <div>
          <h2>{t('card.demoName')}</h2>
          <p>{t('card.demoRole')}</p>
        </div>
      </div>
      <p>{t('card.demoBio')}</p>
      <div className="contact-preview">
        <Mail size={20} aria-hidden="true" />
        <div>
          <span>{t('card.publicEmail')}</span>
          <bdi dir="ltr">lina@example.com</bdi>
        </div>
      </div>
      <button type="button" className="button button-outline full-width" disabled><Link2 size={18} aria-hidden="true" />{t('card.demoLink')}</button>
      <p className="recovery-link"><Link className="text-link" to="?view=recovery">{t('card.found')}</Link></p>
    </PagePanel>
  );
}

function RecoveryCard({ lost }: { lost: boolean }) {
  const { t } = useTranslation();

  return (
    <PagePanel
      title={t(lost ? 'card.lostTitle' : 'card.recoveryTitle')}
      description={t('card.recoveryDescription')}
      label={t('common.demoCard')}
      icon={ShieldAlert}
    >
      <p className="recovery-name">{t('card.recoveryName')}</p>
      <p className="notice" id="recovery-preview-notice">{t('card.recoveryNotice')}</p>
      <div className="stacked-actions" aria-describedby="recovery-preview-notice">
        <button type="button" className="button button-primary" disabled><Phone size={18} aria-hidden="true" />{t('card.contactOwner')}</button>
        <button type="button" className="button button-outline" disabled><MessageCircle size={18} aria-hidden="true" />{t('card.whatsappOwner')}</button>
        <button type="button" className="button button-outline" disabled><MapPin size={18} aria-hidden="true" />{t('card.shareLocation')}</button>
      </div>
      <p className="small-copy">{t('card.privacyNotice')}</p>
      {!lost && <Link to={`/c/${demoCards.personal}`} className="text-link">{t('card.backToPersonal')}</Link>}
    </PagePanel>
  );
}

export function CardPage() {
  const { id } = useParams();
  const [params] = useSearchParams();

  switch (id) {
    case demoCards.welcome:
      return <WelcomeCard />;
    case demoCards.personal:
      return params.get('view') === 'recovery' ? <RecoveryCard lost={false} /> : <PersonalCard />;
    case demoCards.lost:
      return <RecoveryCard lost />;
    case demoCards.disabled:
      return <UnavailableCard disabled />;
    default:
      return <UnavailableCard />;
  }
}

export function ActivationPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { verified } = useAuth();

  if (id !== demoCards.welcome) return <UnavailableCard disabled={id === demoCards.disabled} />;

  const query = new URLSearchParams({ next: `/activate/${id}` });

  return (
    <PagePanel title={t('card.activationTitle')} description={t('card.activationDescription')} label={t('common.preview')} icon={KeyRound}>
      <p className="notice" id="pin-preview-notice">{t('card.activationNotice')}</p>
      <label className="field">
        <span>{t('card.pinLabel')}</span>
        <input disabled type="text" inputMode="numeric" maxLength={8} aria-describedby="pin-preview-notice" dir="ltr" />
      </label>
      <Link to={verified ? '/dashboard' : `/login?${query}`} className="button button-primary full-width">{t(verified ? 'auth.accountLink' : 'card.signInToActivate')}</Link>
      <Link to={`/c/${id}`} className="text-link">{t('card.backToCard')}</Link>
    </PagePanel>
  );
}
