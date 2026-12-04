import { createContext, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import type { OwnedWallet, OwnedWalletPage, WalletMode } from '../../shared/wallets';
import { walletIdPattern } from '../../shared/wallets';
import { myWallet, myWallets } from '../auth/apiClient';

type PickerPage = OwnedWalletPage & { linked?: OwnedWallet };
export const WalletSelection = createContext<(id: string) => void>(() => {});

export function useWalletPicker(first: PickerPage, autoFirst = false, mode?: WalletMode) {
  const [params] = useSearchParams();
  const selectForNavigation = useContext(WalletSelection);
  const [wallets, setWallets] = useState(first.wallets);
  const [cursor, setCursor] = useState(first.nextCursor);
  const [page, setPage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState(() => {
    const target = params.get('wallet');
    if (target && (first.linked?.publicId === target || first.wallets.some((wallet) => wallet.publicId === target))) return target;
    if (autoFirst || first.total === 1) return first.wallets[0]?.publicId || '';
    const eligible = first.wallets.filter((wallet) => wallet.isEnabled && wallet.mode === mode);
    return !first.nextCursor && eligible.length === 1 ? eligible[0]!.publicId : '';
  });
  useEffect(() => {
    if (!page) return;
    const controller = new AbortController();
    void myWallets(page, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setWallets((current) => [...current, ...result.wallets.filter((w) => !current.some((item) => item.publicId === w.publicId))]);
      setCursor(result.nextCursor);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); }).finally(() => {
      if (!controller.signal.aborted) setPage(null);
    });
    return () => controller.abort();
  }, [page]);
  const [linked, setLinked] = useState(first.linked);
  const pinned = wallets.some((wallet) => wallet.publicId === linked?.publicId) ? undefined : linked;
  const selected = wallets.find((wallet) => wallet.publicId === choice) ?? (pinned?.publicId === choice ? pinned : undefined);
  const selectedId = selected?.publicId ?? '';
  useEffect(() => {
    selectForNavigation(selectedId);
  }, [selectedId, selectForNavigation]);
  return { wallets, pinned, selected, choice, setChoice, cursor, failed, loading: !!page,
    hasChoices: wallets.length > 1 || Boolean(pinned || cursor),
    more() { setFailed(false); setPage(cursor); },
    update(updated: OwnedWallet) {
      if (linked?.publicId === updated.publicId) setLinked(updated);
      setWallets((current) => current.map((wallet) => wallet.publicId === updated.publicId ? updated : wallet));
    },
  };
}

export async function firstWalletPage(signal: AbortSignal, target?: string | null) {
  const result = await myWallets(null, signal);
  if (target && walletIdPattern.test(target) && !result.wallets.some((wallet) => wallet.publicId === target)) {
    return { ...result, linked: await myWallet(target, signal) };
  }
  return result;
}

export function WalletPicker({ picker }: { picker: ReturnType<typeof useWalletPicker> }) {
  const { t } = useTranslation();
  return <div className="wallet-picker">
    {!picker.hasChoices && picker.wallets.length === 1 ? <strong>{t('ux.walletNumber', { number: 1 })}</strong> :
      <label className="field">{t('ux.wallet')}
        <select value={picker.choice} onChange={(e) => picker.setChoice(e.target.value)}>
          <option value="">{t('ux.choose')}</option>
          {picker.pinned && <option value={picker.pinned.publicId}>{t('ux.linkedWallet')}</option>}
          {picker.wallets.map((wallet, index) => <option key={wallet.publicId} value={wallet.publicId}>
            {t('ux.walletNumber', { number: index + 1 })} · {t(!wallet.isEnabled ? 'wallets.disabled' : wallet.mode === 'lost' ? 'home.lostTitle' : 'home.personalTitle')}
          </option>)}
        </select>
      </label>}
    {picker.cursor && <button type="button" className="text-link" disabled={picker.loading} onClick={picker.more}>{t('wallets.more')}</button>}
    {picker.failed && <p role="alert">{t('wallets.failed')}</p>}
  </div>;
}
