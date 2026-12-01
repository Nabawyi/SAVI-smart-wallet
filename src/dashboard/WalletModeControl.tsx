import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { OwnedWallet, WalletMode } from '../../shared/wallets';
import { ApiClientError, myProfile, myWallet, updateWalletMode } from '../auth/apiClient';
import { DashboardStatus, useDashboardResource } from './resource';

type Change = { mode: WalletMode; publish: boolean };

function RecoveryDisclosure({ ready }: { ready: (valid: boolean) => void }) {
  const { t } = useTranslation();
  const { data, error, retry } = useDashboardResource(myProfile);
  useEffect(() => ready(Boolean(data)), [data, ready]);
  if (!data) return <DashboardStatus error={error} retry={retry} />;
  const { recoveryPhone, recoveryWhatsapp } = data.recovery;
  return <>
    <dl className="wallet-facts">
      <dt>{t('dashboard.fields.recoveryPhone')}</dt>
      <dd>{recoveryPhone ? <bdi dir="ltr">{recoveryPhone}</bdi> : t('publicModes.notConfigured')}</dd>
      <dt>{t('dashboard.fields.recoveryWhatsapp')}</dt>
      <dd>{recoveryWhatsapp ? <bdi dir="ltr">{recoveryWhatsapp}</bdi> : t('publicModes.notConfigured')}</dd>
    </dl>
    {!data.readiness.recovery && <p className="notice" role="status">{t('publicModes.noRecoveryWarning')}</p>}
    <Link to="/dashboard/recovery" className="text-link">{t('dashboard.recovery')}</Link>
  </>;
}

export function WalletModeControl({ wallet, onChange }: { wallet: OwnedWallet; onChange: (wallet: OwnedWallet) => void }) {
  const { t } = useTranslation();
  const [change, setChange] = useState<Change>();
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<'saved' | 'modeError' | 'modeConflict'>();
  const operation = useRef<AbortController>(null);
  const confirmation = useRef<HTMLElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    if (change) confirmation.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      firstAction.current?.focus();
    }
  }, [change]);

  const target = wallet.mode === 'personal' ? 'lost' : 'personal';
  const showRecovery = Boolean(change?.publish && change.mode === 'lost');

  function open(next: Change) {
    setRecoveryReady(false);
    setFeedback(undefined);
    setChange(next);
  }

  function close() {
    restoreFocus.current = true;
    setChange(undefined);
  }

  async function save() {
    if (!change || operation.current || (showRecovery && !recoveryReady)) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    try {
      const updated = await updateWalletMode(wallet.publicId, { ...change, version: wallet.modeVersion }, controller.signal);
      if (controller.signal.aborted) return;
      onChange(updated);
      setFeedback('saved');
    } catch (error) {
      if (controller.signal.aborted) return;
      setFeedback(error instanceof ApiClientError && error.status === 409 ? 'modeConflict' : 'modeError');
      // Reconcile a stale version or an uncertain response without retrying the write.
      try {
        const current = await myWallet(wallet.publicId, controller.signal);
        if (!controller.signal.aborted) onChange(current);
      } catch {
        // The feedback asks the owner to reload if the authoritative state is unavailable.
      }
    } finally {
      if (!controller.signal.aborted) {
        setPending(false);
        close();
      }
      operation.current = null;
    }
  }

  const title = !change?.publish ? 'hideProfile' : change.mode === 'lost' ? 'confirmLost' : 'confirmPersonal';
  return <div className="customer-mode-control" aria-busy={pending}>
    {!wallet.isEnabled
      ? <p className="small-copy">{t('publicModes.modeDisabled')}</p>
      : <p className="small-copy">{t(wallet.profilePublished ? 'publicModes.detailsPublic' : 'publicModes.detailsHidden')}</p>}
    {wallet.isEnabled && !change && <div className="customer-actions">
      <button ref={firstAction} type="button" className="button button-outline" onClick={() => open({ mode: target, publish: true })}>
        {t(target === 'lost' ? 'publicModes.switchLost' : 'publicModes.switchPersonal')}
      </button>
      <button type="button" className="button button-outline" onClick={() => open({ mode: wallet.mode, publish: !wallet.profilePublished })}>
        {t(wallet.profilePublished ? 'publicModes.hideProfile' : 'publicModes.publishProfile')}
      </button>
    </div>}
    {change && <section ref={confirmation} tabIndex={-1} className="customer-card" aria-label={t(`publicModes.${title}`)}>
      <h3>{t(`publicModes.${title}`)}</h3>
      <p>{t(!change.publish ? 'publicModes.hideExplanation' : change.mode === 'lost' ? 'publicModes.lostDisclosure' : 'publicModes.personalDisclosure')}</p>
      {showRecovery && <RecoveryDisclosure ready={setRecoveryReady} />}
      <div className="customer-actions">
        <button type="button" className="button button-primary" disabled={pending || (showRecovery && !recoveryReady)}
          onClick={() => void save()}>{t(pending ? 'dashboard.saving' : 'publicModes.confirmChange')}</button>
        <button type="button" className="button button-outline" disabled={pending} onClick={close}>{t('publicModes.cancel')}</button>
      </div>
    </section>}
    {feedback && <p className="notice" role={feedback === 'saved' ? 'status' : 'alert'}>{t(`publicModes.${feedback}`)}</p>}
  </div>;
}
