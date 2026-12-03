import { BrandIcon } from '../components/BrandIcon';
import { CreditCard, KeyRound, Link2, Mail, MapPin, Phone, ScanLine, ShieldAlert, ShieldOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { PagePanel } from '../components/PagePanel';
import { useAuth } from '../auth/AuthContext';
import { demoCards } from '../config/site';
import { ApiClientError, publicCardData } from '../auth/apiClient';
import { ActivationSignIn, WalletActivation } from './WalletActivation';
import { nextQuery } from '../auth/navigation';
import { walletIdPattern } from '../../shared/wallets';
import type { PublicCard } from '../../shared/wallets';
import { PublicPersonalProfile, PublicRecoveryProfile } from './PublicWalletProfile';

function UnavailableCard({ disabled = false, demo = false }: { disabled?: boolean; demo?: boolean }) {
  const { t } = useTranslation();

  return (
    <PagePanel
      icon={disabled ? ShieldOff : ScanLine}
      label={demo ? t('common.demoCard') : undefined}
      title={t(disabled ? 'card.disabledTitle' : 'card.invalidTitle')}
      description={t(disabled ? 'card.disabledDescription' : 'card.invalidDescription')}
    >
      <Link to={disabled ? '/support' : '/'} className="button button-outline">{t(disabled ? 'common.support' : 'common.backHome')}</Link>
    </PagePanel>
  );
}

function WelcomeCard({ id }: { id: string }) {
  const { t } = useTranslation();
  const { user, loading, unavailable } = useAuth();
  const demo = id === demoCards.welcome;

  return (
    <PagePanel title={t('card.welcomeTitle')} description={t('card.welcomeDescription')} label={demo ? t('common.demoCard') : undefined} icon={ScanLine}>
      {demo && <p className="notice">{t('card.welcomeNotice')}</p>}
      <Link to={`/activate/${id}`} className="button button-primary full-width">{t(demo ? 'card.continueActivation' : 'activation.continue')}</Link>
      {!demo && !loading && !user && !unavailable && <Link to={`/login${nextQuery(`/activate/${id}`)}`} className="text-link">{t('common.signIn')}</Link>}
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
        <button type="button" className="button button-outline" disabled><BrandIcon platform="whatsapp" />{t('card.whatsappOwner')}</button>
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
      return <WelcomeCard id={id} />;
    case demoCards.personal:
      return params.get('view') === 'recovery' ? <RecoveryCard lost={false} /> : <PersonalCard />;
    case demoCards.lost:
      return <RecoveryCard lost />;
    case demoCards.disabled:
      return <UnavailableCard disabled demo />;
    default:
      return id && walletIdPattern.test(id) ? <LiveCard id={id} key={id} /> : <UnavailableCard />;
  }
}

export function ActivationPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { user, loading, verified } = useAuth();
  if (id === demoCards.welcome) return <ActivationPreview id={id} />;
  if (!id || !walletIdPattern.test(id)) return <UnavailableCard disabled={id === demoCards.disabled} demo={id === demoCards.disabled} />;
  if (loading) return <PagePanel title={t('auth.working')} />;
  return user && verified ? <WalletActivation id={id} key={`${id}:${user.uid}`} /> : <LiveCard id={id} activation key={id} />;
}

function LiveCard({ id, activation = false }: { id: string; activation?: boolean }) {
  const { t } = useTranslation();
  const [card, setCard] = useState<PublicCard | 'missing' | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void publicCardData(id, controller.signal).then((value) => {
      if (!controller.signal.aborted) setCard(value);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setCard(error instanceof ApiClientError && error.status === 404 ? 'missing' : 'error');
    });
    return () => controller.abort();
  }, [id, attempt]);
  useEffect(() => {
    function revalidate(event: PageTransitionEvent) {
      if (!event.persisted) return;
      setCard(null);
      setAttempt((current) => current + 1);
    }
    window.addEventListener('pageshow', revalidate);
    return () => window.removeEventListener('pageshow', revalidate);
  }, []);
  if (!card) return <PagePanel title={t('auth.working')} />;
  if (card === 'error') return <PagePanel title={t('card.checkFailed')}><button className="button button-outline" onClick={() => {
    setCard(null);
    setAttempt((current) => current + 1);
  }}>{t('auth.adminRetry')}</button></PagePanel>;
  if (card === 'missing' || card.state === 'disabled') return <UnavailableCard disabled={card !== 'missing'} />;
  if (activation) return <ActivationSignIn id={id} claimed={card.state === 'activated'} />;
  if (card.state === 'activated') {
    if (card.mode === 'lost') return <PublicRecoveryProfile profile={card.profile} />;
    if (card.mode === 'personal') return <PublicPersonalProfile profile={card.profile} />;
    return <PagePanel title={t('card.activatedTitle')} description={t('publicModes.personalFallback')} icon={CreditCard} />;
  }
  return <WelcomeCard id={id} />;
}

function ActivationPreview({ id }: { id: string }) {
  const { t } = useTranslation();
  const { verified } = useAuth();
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
