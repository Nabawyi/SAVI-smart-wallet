import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { ProfileView } from '../../shared/profile';
import type { OwnedWallet, WalletMode } from '../../shared/wallets';
import { ApiClientError, myProfile, myWallet, updateWalletMode } from '../auth/apiClient';

type Change = { mode: WalletMode; publish: boolean; reviewed?: ProfileView };

export function WalletModeControl({ wallet, onChange, profile, unsaved = false }: {
  wallet: OwnedWallet;
  onChange: (wallet: OwnedWallet) => void;
  profile?: ProfileView;
  unsaved?: boolean;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [change, setChange] = useState<Change>();
  const [feedback, setFeedback] = useState<'saved' | 'modeError' | 'modeConflict' | 'noRecoveryWarning'>();
  const operation = useRef<AbortController>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => { if (change) confirm.current?.focus(); }, [change]);

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setFeedback(undefined);
    try {
      await action(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      setChange(undefined);
      setFeedback(error instanceof ApiClientError && error.status === 409 ? 'modeConflict' : 'modeError');
      try {
        const current = await myWallet(wallet.publicId, controller.signal);
        if (!controller.signal.aborted) onChange(current);
      } catch {
        // The feedback directs the owner to check the current state.
      }
    } finally {
      if (!controller.signal.aborted) setPending(false);
      operation.current = null;
    }
  }

  const lost = wallet.mode === 'lost';
  const nextMode = lost ? 'personal' : 'lost';
  const recoveryPath = '/dashboard/recovery?wallet=' + wallet.publicId;
  function begin(mode: WalletMode, publish = true) {
    setFeedback(undefined);
    if (mode !== 'lost' || !publish) {
      setChange({ mode, publish });
      return;
    }
    void run(async (signal) => {
      const reviewed = await myProfile(signal);
      if (signal.aborted) return;
      if (!reviewed.readiness.recovery) setFeedback('noRecoveryWarning');
      else setChange({ mode, publish, reviewed });
    });
  }
  function save(reviewedChange: Change) {
    void run(async (signal) => {
      const updated = await updateWalletMode(wallet.publicId, {
        mode: reviewedChange.mode, publish: reviewedChange.publish, version: wallet.modeVersion,
        ...(reviewedChange.reviewed && { recoveryVersion: reviewedChange.reviewed.versions.recovery }),
      }, signal);
      if (signal.aborted) return;
      onChange(updated);
      setChange(undefined);
      setFeedback('saved');
      requestAnimationFrame(() => primary.current?.focus({ preventScroll: true }));
    });
  }

  const StatusIcon = lost && wallet.isEnabled ? ShieldAlert : ShieldCheck;
  return <div className="customer-mode-control" aria-busy={pending}>
    <div className="wallet-status" data-lost={lost && wallet.isEnabled}>
      <StatusIcon size={18} aria-hidden="true" />
      <strong>{t(!wallet.isEnabled ? 'wallets.disabled' : lost ? 'publicModes.lostActive' : 'publicModes.protected')}</strong>
      <p>{t(!wallet.isEnabled ? 'publicModes.modeDisabled' : wallet.profilePublished ? 'publicModes.detailsPublic' : 'publicModes.detailsHidden')}</p>
    </div>
    {wallet.isEnabled && <>
      {change ? <div className="mode-confirmation">
        <p>{t(!change.publish ? 'publicModes.hideExplanation' : change.mode === 'lost' ? 'publicModes.lostDisclosure' : 'publicModes.personalDisclosure')}</p>
        {change.reviewed && <dl className="wallet-facts">
          <dt>{t('dashboard.fields.recoveryPhone')}</dt><dd><bdi>{change.reviewed.recovery.recoveryPhone || t('publicModes.notConfigured')}</bdi></dd>
          <dt>{t('dashboard.fields.recoveryWhatsapp')}</dt><dd><bdi>{change.reviewed.recovery.recoveryWhatsapp || t('publicModes.notConfigured')}</bdi></dd>
        </dl>}
        <div className="customer-actions">
          <button ref={confirm} type="button" className="button button-primary" disabled={pending || (unsaved && change.publish)}
            onClick={() => save(change)}>{t(!change.publish ? 'publicModes.confirmChange' : change.mode === 'lost' ? 'publicModes.confirmLost' : 'publicModes.confirmPersonal')}</button>
          <button type="button" className="button button-outline" disabled={pending} onClick={() => {
            setChange(undefined);
            requestAnimationFrame(() => primary.current?.focus({ preventScroll: true }));
          }}>{t('publicModes.cancel')}</button>
        </div>
      </div> : <div className="customer-actions">
        <button ref={primary} type="button" className="button button-primary" disabled={pending || unsaved}
          onClick={() => begin(nextMode)}>{t(lost ? 'publicModes.switchPersonal' : 'publicModes.switchLost')}</button>
        {wallet.profilePublished ? <button type="button" className="text-link" disabled={pending}
          onClick={() => begin(wallet.mode, false)}>{t('publicModes.hideProfile')}</button> :
          <Link className="text-link" to={lost ? recoveryPath + '#profile-settings' : '/dashboard/profile?wallet=' + wallet.publicId}>
            {t('publicModes.publishProfile')}</Link>}
      </div>}
      {unsaved && <p className="small-copy">{t('publicModes.saveBeforeMode')}</p>}
      {profile && !lost && !profile.readiness.recovery && !feedback && <p className="small-copy">{t('publicModes.noRecoveryWarning')}</p>}
    </>}
    {feedback === 'noRecoveryWarning' && <Link className="text-link" to={recoveryPath + '#profile-settings'}>{t('publicModes.editRecovery')}</Link>}
    {feedback && <p className="notice" role={feedback === 'saved' ? 'status' : 'alert'}>{t(`publicModes.${feedback}`)}</p>}
  </div>;
}
