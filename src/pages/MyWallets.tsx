import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { OwnedWallet, OwnedWalletPage } from '../../shared/wallets';
import { myWallets } from '../auth/apiClient';
import { cardUrl } from '../config/qr';
import { WalletModeControl } from '../dashboard/WalletModeControl';

export function WalletFacts({ wallet }: { wallet: OwnedWallet }) {
  const { t, i18n } = useTranslation();
  const date = wallet.activatedAt && Number.isFinite(Date.parse(wallet.activatedAt))
    ? new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }).format(new Date(wallet.activatedAt)) : null;
  return <dl className="wallet-facts">
    <dt>{t('wallets.activatedOn')}</dt>
    <dd>{date && wallet.activatedAt ? <time dateTime={wallet.activatedAt}>{date}</time> : t('wallets.unknownDate')}</dd>
    <dt>{t('wallets.availability')}</dt><dd>{t(wallet.isEnabled ? 'wallets.enabled' : 'wallets.disabled')}</dd>
    <dt>{t('wallets.mode')}</dt><dd>{t(wallet.mode === 'lost' ? 'home.lostTitle' : 'home.personalTitle')}</dd>
  </dl>;
}

export function WalletCards({ wallets, onChange }: { wallets: OwnedWallet[]; onChange?: (wallet: OwnedWallet) => void }) {
  const { t } = useTranslation();
  if (!wallets.length) return <p>{t('wallets.empty')}</p>;
  return <ul className="customer-wallet-list">
    {wallets.map((wallet) => {
      const url = cardUrl(wallet.publicId);
      return <li key={wallet.publicId}>
        <div className="wallet-identity">
          <span>{t('wallets.identity')}</span>
          <bdi dir="ltr">{wallet.publicId}</bdi>
        </div>
        <WalletFacts wallet={wallet} />
        {onChange && <WalletModeControl wallet={wallet} onChange={onChange} />}
        {url && <bdi className="customer-url" dir="ltr">{url}</bdi>}
        <div className="customer-actions">
          <Link className="text-link" to={`/dashboard/wallets/${wallet.publicId}`}>{t('dashboard.walletDetails')}</Link>
          {url && <a className="text-link" href={url} target="_blank" rel="noopener noreferrer">{t('activation.viewCard')}</a>}
        </div>
      </li>;
    })}
  </ul>;
}

export function MyWallets({ hideTitle = false }: { hideTitle?: boolean }) {
  const { t, i18n } = useTranslation();
  const [request, setRequest] = useState<{ cursor: string | null }>({ cursor: null });
  const [result, setResult] = useState<(OwnedWalletPage & { total: number }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void myWallets(request.cursor, controller.signal).then((page) => {
      if (controller.signal.aborted) return;
      const total = page.total;
      if (!request.cursor && (total === undefined || !Number.isSafeInteger(total) || total < 0)) throw new Error('invalid_wallet_count');
      setResult((current) => request.cursor && current
        ? { ...current, wallets: [...current.wallets, ...page.wallets], nextCursor: page.nextCursor }
        : total === undefined ? current : { ...page, total });
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [request]);

  function loadPage(cursor: string | null) {
    if (loading) return;
    setFailed(false);
    setLoading(true);
    setRequest({ cursor });
  }

  const language = i18n.resolvedLanguage;
  return (
    <section className="customer-wallets" aria-label={hideTitle ? t('wallets.title') : undefined}
      aria-labelledby={hideTitle ? undefined : 'my-wallets-title'} aria-busy={loading}>
      {!hideTitle && <h2 id="my-wallets-title">{t('wallets.title')}</h2>}
      {result && <>
        <p>{t('wallets.total', { total: new Intl.NumberFormat(language).format(result.total) })}</p>
        <WalletCards wallets={result.wallets} onChange={(updated) => {
          setResult((current) => current && { ...current, wallets: current.wallets.map((wallet) =>
            wallet.publicId === updated.publicId ? updated : wallet) });
        }} />
      </>}
      {loading && <p role="status">{t('auth.working')}</p>}
      {failed && <p className="notice" role="alert">{t('wallets.failed')}</p>}
      {failed
        ? <button className="button button-outline" type="button" onClick={() => loadPage(request.cursor)}>{t('wallets.retry')}</button>
        : result?.nextCursor && <button className="button button-outline" type="button" disabled={loading}
          onClick={() => loadPage(result.nextCursor)}>{t('wallets.more')}</button>}
      <h3 id="activate-another" tabIndex={-1}>{t('wallets.add')}</h3>
      <p>{t('wallets.addInstructions')}</p>
    </section>
  );
}
