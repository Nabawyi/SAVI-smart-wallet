import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { OwnedWallet, WalletMode } from '../../shared/wallets';
import { ApiClientError, myProfile, myWallet, updateWalletMode } from '../auth/apiClient';

type Change = { mode: WalletMode; publish: boolean };

export function WalletModeControl({ wallet, onChange }: { wallet: OwnedWallet; onChange: (wallet: OwnedWallet) => void }) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<'saved' | 'modeError' | 'modeConflict' | 'noRecoveryWarning'>();
  const operation = useRef<AbortController>(null);
  useEffect(() => () => operation.current?.abort(), []);

  async function save(change: Change) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    try {
      setFeedback(undefined);
      if (change.publish && change.mode === 'lost' && !(await myProfile(controller.signal)).readiness.recovery) {
        if (!controller.signal.aborted) setFeedback('noRecoveryWarning');
        return;
      }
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
      }
      operation.current = null;
    }
  }

  return <div className="customer-mode-control" aria-busy={pending}>
    <p>{t(!wallet.isEnabled ? 'publicModes.modeDisabled' : wallet.profilePublished ? 'publicModes.detailsPublic' : 'publicModes.detailsHidden')}</p>
    {wallet.isEnabled && <fieldset disabled={pending} className="form-fields">
      {(['personal', 'lost'] as const).map((mode) => <div key={mode}>
        <p className="small-copy">{t(mode === 'lost' ? 'publicModes.lostDisclosure' : 'publicModes.personalDisclosure')}</p>
        <button type="button" className="button button-outline" disabled={wallet.mode === mode && wallet.profilePublished}
          onClick={() => void save({ mode, publish: true })}>
          {t(mode === 'lost' ? 'publicModes.switchLost' : 'publicModes.switchPersonal')}</button>
      </div>)}
      {wallet.profilePublished && <button type="button" className="text-link" onClick={() => void save({ mode: wallet.mode, publish: false })}>
        {t('publicModes.hideProfile')}</button>}
    </fieldset>}
    {feedback === 'noRecoveryWarning' && <Link className="text-link" to={'/dashboard/recovery?wallet=' + wallet.publicId}>{t('dashboard.recovery')}</Link>}
    {feedback && <p className="notice" role={feedback === 'saved' ? 'status' : 'alert'}>{t(`publicModes.${feedback}`)}</p>}
  </div>;
}
