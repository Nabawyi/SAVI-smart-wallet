import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OwnedWalletPage } from '../../shared/wallets';
import { myWallets } from '../auth/apiClient';

export function MyWallets() {
  const { t, i18n } = useTranslation();
  const [request, setRequest] = useState<{ cursor: string | null }>({ cursor: null });
  const [result, setResult] = useState<(OwnedWalletPage & { total: number }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void myWallets(request.cursor, controller.signal).then((page) => {
      if (controller.signal.aborted) return;
      setResult((current) => request.cursor && current
        ? { ...current, wallets: [...current.wallets, ...page.wallets], nextCursor: page.nextCursor }
        : { ...page, total: page.total ?? page.wallets.length });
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
  const dates = new Intl.DateTimeFormat(language, { dateStyle: 'medium' });
  return (
    <section className="customer-wallets" aria-labelledby="my-wallets-title" aria-busy={loading}>
      <h2 id="my-wallets-title">{t('wallets.title')}</h2>
      {result && <>
        <p>{t('wallets.total', { total: new Intl.NumberFormat(language).format(result.total) })}</p>
        {result.wallets.length === 0 ? <p>{t('wallets.empty')}</p> :
          <ul className="customer-wallet-list">
            {result.wallets.map((wallet) => (
              <li key={wallet.publicId}>
                <div className="wallet-identity">
                  <span>{t('wallets.identity')}</span>
                  <bdi dir="ltr">{wallet.publicId}</bdi>
                </div>
                <dl>
                  <dt>{t('wallets.activatedOn')}</dt>
                  <dd>{wallet.activatedAt && Number.isFinite(Date.parse(wallet.activatedAt))
                    ? <time dateTime={wallet.activatedAt}>{dates.format(new Date(wallet.activatedAt))}</time> : t('wallets.unknownDate')}</dd>
                  <dt>{t('wallets.availability')}</dt>
                  <dd>{t(wallet.isEnabled ? 'wallets.enabled' : 'wallets.disabled')}</dd>
                  <dt>{t('wallets.mode')}</dt>
                  <dd>{t(wallet.mode === 'lost' ? 'home.lostTitle' : 'home.personalTitle')}</dd>
                </dl>
              </li>
            ))}
          </ul>}
      </>}
      {loading && <p role="status">{t('auth.working')}</p>}
      {failed && <p className="notice" role="alert">{t('wallets.failed')}</p>}
      {failed
        ? <button className="button button-outline" type="button" onClick={() => loadPage(request.cursor)}>{t('wallets.retry')}</button>
        : result?.nextCursor && <button className="button button-outline" type="button" disabled={loading}
          onClick={() => loadPage(result.nextCursor)}>{t('wallets.more')}</button>}
      <h3>{t('wallets.add')}</h3>
      <p>{t('wallets.addInstructions')}</p>
    </section>
  );
}
