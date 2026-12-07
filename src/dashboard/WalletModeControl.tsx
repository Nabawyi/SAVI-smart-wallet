import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OwnedWallet } from '../../shared/wallets';
import { ApiClientError, myWallet, updateWalletMode } from '../auth/apiClient';
import { WalletStatus } from './CustomerSections';

export function WalletModeControl({ wallet, onChange, unsaved = false, visibilityOnly = false }: {
  wallet: OwnedWallet;
  onChange: (wallet: OwnedWallet) => void;
  unsaved?: boolean;
  visibilityOnly?: boolean;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const descriptionId = useId();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<'saved' | 'modeError' | 'modeConflict'>();
  const operation = useRef<AbortController>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const lost = wallet.mode === 'lost';
  const action = t(visibilityOnly ? 'publicModes.hideProfile' : lost ? 'publicModes.switchPersonal' : 'publicModes.switchLost');
  const description = t(visibilityOnly ? 'publicModes.hideExplanation' : 'publicModes.switchDisclosure');

  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    if (!dialogOpen) return;
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, [dialogOpen]);
  useEffect(() => {
    if (feedback !== 'saved') return;
    const timeout = window.setTimeout(() => setFeedback(undefined), 4000);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  async function save() {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    try {
      const updated = await updateWalletMode(wallet.publicId, {
        version: wallet.modeVersion,
        ...(visibilityOnly ? { mode: wallet.mode, publish: false } as const
          : { mode: lost ? 'personal' : 'lost', sharedProfile: true } as const),
      }, controller.signal);
      if (controller.signal.aborted) return;
      onChange(updated);
      setFeedback('saved');
    } catch (error) {
      if (controller.signal.aborted) return;
      setFeedback(error instanceof ApiClientError && error.status === 409 ? 'modeConflict' : 'modeError');
      try {
        const current = await myWallet(wallet.publicId, controller.signal);
        if (!controller.signal.aborted) onChange(current);
      } catch {
        // The feedback directs the owner to check the current state.
      }
    } finally {
      if (!controller.signal.aborted) {
        setPending(false);
        setDialogOpen(false);
      }
      operation.current = null;
    }
  }

  return <div className="customer-mode-control">
    {!visibilityOnly && <WalletStatus wallet={wallet} />}
    {wallet.isEnabled && (!visibilityOnly || wallet.profilePublished) &&
      <button type="button" className={visibilityOnly ? 'button button-outline' : 'button button-primary full-width'}
        disabled={unsaved} onClick={() => { setFeedback(undefined); setDialogOpen(true); }}>{action}</button>}
    <dialog ref={dialog} className="editor-leave mode-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}
      aria-busy={pending} onCancel={(event) => {
        event.preventDefault();
        if (!operation.current) setDialogOpen(false);
      }}>
      <h2 id={titleId}>{t(visibilityOnly ? 'publicModes.confirmHideTitle' : lost ? 'publicModes.confirmPersonal' : 'publicModes.confirmLost')}</h2>
      <p id={descriptionId}>{description}</p>
      <div className="customer-actions">
        <button autoFocus type="button" className="button button-outline" disabled={pending}
          onClick={() => setDialogOpen(false)}>{t('publicModes.cancel')}</button>
        <button type="button" className="button button-primary" disabled={pending}
          onClick={() => void save()}>{t(pending ? 'auth.working' : 'publicModes.confirmChange')}</button>
      </div>
    </dialog>
    {feedback && <p className="notice" role={feedback === 'saved' ? 'status' : 'alert'}>{t(`publicModes.${feedback}`)}</p>}
  </div>;
}
