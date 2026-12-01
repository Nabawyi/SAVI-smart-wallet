import { KeyRound, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { activationPinPattern } from '../../shared/wallets';
import type { ActivationState } from '../../shared/wallets';
import { ApiClientError, submitActivationPin, walletActivationStatus } from '../auth/apiClient';
import { useAuth } from '../auth/AuthContext';
import { nextQuery } from '../auth/navigation';
import { PagePanel } from '../components/PagePanel';

export function ActivationSignIn({ id, claimed }: { id: string; claimed: boolean }) {
  const { t } = useTranslation();
  const { user, unavailable } = useAuth();
  const query = nextQuery(`/activate/${id}`);
  return (
    <PagePanel title={t(claimed ? 'card.activatedTitle' : 'card.activationTitle')}
      description={t(claimed ? 'activation.claimedSignIn' : 'card.activationDescription')} icon={KeyRound}>
      {unavailable ? <p className="notice" role="alert">{t('activation.authUnavailable')}</p>
        : user ? <Link className="button button-primary full-width" to={`/verify-email${query}`}>{t('activation.verifyEmail')}</Link>
        : <div className="stacked-actions">
          <Link className="button button-primary" to={`/login${query}`}>{t('card.signInToActivate')}</Link>
          {!claimed && <Link className="button button-outline" to={`/register${query}`}>{t('auth.register')}</Link>}
        </div>}
      <Link className="text-link" to={`/c/${id}`}>{t('activation.backToCard')}</Link>
    </PagePanel>
  );
}

function asciiPin(value: string) {
  return value.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) =>
    String(digit.charCodeAt(0) - (digit.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
}

type Feedback = { key: 'invalidFormat' | 'invalidPin' | 'tryAgain' | 'rateLimited' | 'rateLimitedFor' | 'verifyRequired'; minutes?: number };

export function WalletActivation({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<ActivationState | 'checking' | 'failed'>('checking');
  const [attempt, setAttempt] = useState(0);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pending, setPending] = useState(false);
  const submission = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void walletActivationStatus(id, controller.signal).then((result) => {
      if (!controller.signal.aborted) setState(result);
    }).catch(() => {
      if (!controller.signal.aborted) setState('failed');
    });
    return () => controller.abort();
  }, [id, attempt]);
  useEffect(() => () => submission.current?.abort(), []);

  function checkStatus() {
    setFeedback(null);
    setState('checking');
    setAttempt((current) => current + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submission.current) return;
    const form = event.currentTarget;
    const pin = asciiPin(String(new FormData(form).get('pin') ?? ''));
    if (!activationPinPattern.test(pin)) {
      setFeedback({ key: 'invalidFormat' });
      return;
    }
    const controller = new AbortController();
    submission.current = controller;
    form.reset();
    setPending(true);
    setFeedback(null);
    try {
      await submitActivationPin(id, pin, controller.signal);
      if (!controller.signal.aborted) setState('activated');
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiClientError && error.code === 'INVALID_PIN') {
        setFeedback({ key: 'invalidPin' });
      } else if (error instanceof ApiClientError && error.code === 'RATE_LIMITED') {
        setFeedback(error.retryAfterSeconds
          ? { key: 'rateLimitedFor', minutes: Math.ceil(error.retryAfterSeconds / 60) }
          : { key: 'rateLimited' });
      } else if (error instanceof ApiClientError && (error.status === 401 || error.status === 403)) {
        setFeedback({ key: 'verifyRequired' });
      } else {
        // A failed response can follow a committed activation. Check ownership without resending the PIN.
        const current = await walletActivationStatus(id, controller.signal).catch(() => 'failed' as const);
        if (controller.signal.aborted) return;
        setState(current);
        if (current === 'ready') setFeedback({ key: 'tryAgain' });
      }
    } finally {
      if (!controller.signal.aborted) setPending(false);
      if (submission.current === controller) submission.current = null;
    }
  }

  if (state === 'activated') return (
    <PagePanel title={t('activation.successTitle')} description={t('activation.successDescription')} icon={ShieldCheck}>
      <div className="wallet-identity">
        <span>{t('wallets.identity')}</span>
        <bdi dir="ltr">{id}</bdi>
      </div>
      <div className="stacked-actions">
        <Link to="/dashboard" className="button button-primary">{t('activation.myWallets')}</Link>
        <Link to={`/c/${id}`} className="button button-outline">{t('activation.viewCard')}</Link>
      </div>
    </PagePanel>
  );
  if (state === 'checking') return <PagePanel title={t('auth.working')} />;

  return (
    <PagePanel title={t('card.activationTitle')} icon={KeyRound}>
      {state === 'ready' ? (
        <>
          <p id="activation-pin-help">{t('activation.pinHelp')}</p>
          <form method="post" className="form-fields" aria-busy={pending} onSubmit={(event) => void submit(event)}>
            <label className="field">
              <span>{t('card.pinLabel')}</span>
              <input name="pin" type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={8}
                aria-describedby="activation-pin-help" dir="ltr" required disabled={pending} />
            </label>
            {feedback && <p role="alert" className="notice">{t(`activation.${feedback.key}`, {
              wait: feedback.minutes ? new Intl.RelativeTimeFormat(i18n.resolvedLanguage).format(feedback.minutes, 'minute') : undefined,
            })}</p>}
            <button type="submit" className="button button-primary full-width" disabled={pending}>
              {t(pending ? 'auth.working' : 'activation.submit')}
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="notice" role={state === 'failed' ? 'alert' : 'status'}>{t(`activation.${state}`)}</p>
          {(state === 'failed' || state === 'pendingPin') && <button type="button" className="button button-outline full-width" onClick={checkStatus}>{t('activation.checkStatus')}</button>}
        </>
      )}
      <Link to="/support" className="text-link">{t('common.support')}</Link>
      <Link to={`/c/${id}`} className="text-link">{t('activation.backToCard')}</Link>
    </PagePanel>
  );
}
