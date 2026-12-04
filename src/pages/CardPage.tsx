import { KeyRound, ScanLine, ShieldOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { PagePanel, usePageTitle } from '../components/PagePanel';
import { useAuth } from '../auth/AuthContext';
import { demoCards } from '../config/site';
import { ApiClientError, publicCardData } from '../auth/apiClient';
import { ActivationSignIn, WalletActivation } from './WalletActivation';
import { nextQuery } from '../auth/navigation';
import { walletIdPattern } from '../../shared/wallets';
import type { PublicCard } from '../../shared/wallets';
import { FinderLayout, PublicWalletView } from './PublicWalletProfile';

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

function DemoCard({ lost, alternate = false }: { lost: boolean; alternate?: boolean }) {
  const { t } = useTranslation();
  usePageTitle(t(lost ? 'publicModes.foundHeading' : 'publicModes.personalHeading'));
  return <PublicWalletView card={lost ? { state: 'activated', mode: 'lost' } : { state: 'activated' }} demo>
    {!lost && <Link className="text-link" to="?view=recovery">{t('card.found')}</Link>}
    {alternate && <Link className="text-link" to={'/c/' + demoCards.personal}>{t('card.backToPersonal')}</Link>}
  </PublicWalletView>;
}

export function CardPage() {
  const { id } = useParams();
  const [params] = useSearchParams();

  switch (id) {
    case demoCards.welcome:
      return <FinderLayout><WelcomeCard id={id} /></FinderLayout>;
    case demoCards.personal:
      return params.get('view') === 'recovery' ? <DemoCard lost alternate /> : <DemoCard lost={false} />;
    case demoCards.lost:
      return <DemoCard lost />;
    case demoCards.disabled:
      return <FinderLayout><UnavailableCard disabled demo /></FinderLayout>;
    default:
      return id && walletIdPattern.test(id) ? <LiveCard id={id} key={id} /> : <FinderLayout><UnavailableCard /></FinderLayout>;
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
  if (!card) return <FinderLayout><PagePanel title={t('auth.working')} /></FinderLayout>;
  if (card === 'error') return <FinderLayout><PagePanel title={t('card.checkFailed')}><button className="button button-outline" onClick={() => {
    setCard(null);
    setAttempt((current) => current + 1);
  }}>{t('auth.adminRetry')}</button></PagePanel></FinderLayout>;
  if (card === 'missing') return <FinderLayout><UnavailableCard /></FinderLayout>;
  if (card.state === 'disabled') return activation ? <UnavailableCard disabled /> : <LivePublicView card={card} />;
  if (activation) return <ActivationSignIn id={id} claimed={card.state === 'activated'} />;
  if (card.state === 'activated') return <LivePublicView card={card} />;
  return <FinderLayout><WelcomeCard id={id} /></FinderLayout>;
}

function LivePublicView({ card }: { card: PublicCard }) {
  const { t } = useTranslation();
  usePageTitle(t(card.state === 'disabled' ? 'card.disabledTitle' :
    card.state === 'activated' && card.mode === 'lost' ? 'publicModes.foundHeading' : 'publicModes.personalHeading'));
  return <PublicWalletView card={card} />;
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
