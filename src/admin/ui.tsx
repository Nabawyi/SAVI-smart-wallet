import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { AdminWallet } from '../../shared/wallets';
import { adminRequest, ApiClientError } from '../auth/apiClient';
import { cardUrl, qrEnvironment } from '../config/qr';
import { exportCards, qrImage } from './qrExport';
import type { ExportFormat } from './qrExport';

export function useAdminResource<T>(path: string) {
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const key = path + ':' + attempt;
  useEffect(() => {
    const controller = new AbortController();
    void adminRequest<T>(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult({ key, data });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ key, error: error instanceof ApiClientError ? error.code : 'UNAVAILABLE' });
    });
    return () => controller.abort();
  }, [path, key]);
  const refresh = () => setAttempt((old) => old + 1);
  return { ...(result?.key === key && result), refresh };
}

export function AdminStatus({ error, retry, children }: { error?: string; retry?: () => void; children?: ReactNode }) {
  const { t } = useTranslation();
  if (error) return <div className="notice" role="alert">
    <p>{t(error === 'NOT_FOUND' ? 'admin.walletMissing' : error === 'FORBIDDEN' ? 'auth.adminDenied' : 'admin.loadError')}</p>
    {retry && <button className="button button-outline" onClick={retry}>{t('auth.adminRetry')}</button>}
  </div>;
  return <p className="notice" role="status">{children ?? t('auth.working')}</p>;
}

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { t } = useTranslation();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className="admin-dialog" aria-label={title} onCancel={(event) => {
    event.preventDefault();
    close();
  }}>
    <h2>{title}</h2>
    {children}
    <button className="button button-outline" onClick={close}>{t('admin.close')}</button>
  </dialog>;
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  return <>
    <button className="button button-outline" type="button" onClick={() => {
      setFailed(false);
      void Promise.resolve().then(() => navigator.clipboard.writeText(value)).then(() => setCopied(true)).catch(() => setFailed(true));
    }}>{label}</button>
    {copied && <span className="sr-only" role="status">{t('admin.copied')}</span>}
    {failed && <span role="alert">{t('admin.copyFailed')}</span>}
  </>;
}

export function WalletTable({ wallets }: { wallets: AdminWallet[] }) {
  const { t, i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' });
  const date = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? format.format(new Date(value)) : '—';
  if (!wallets.length) return <AdminStatus>{t('admin.emptyWallets')}</AdminStatus>;
  return <div className="admin-table-scroll" role="region" tabIndex={0} aria-label={t('admin.wallets')}>
    <table className="admin-table">
      <thead><tr>{(['walletId', 'batch', 'created', 'activatedOn', 'lifecycle', 'mode', 'availability', 'pinState', 'actions'] as const).map((key) =>
        <th key={key} scope="col">{t(`admin.${key}`)}</th>)}</tr></thead>
      <tbody>{wallets.map((wallet) => <tr key={wallet.publicId}>
        <td><bdi dir="ltr" title={wallet.publicId}>{wallet.publicId.slice(0, 9)}…</bdi></td>
        <td><bdi title={wallet.batchId ?? ''}>{wallet.batchLabel || (wallet.batchId ? wallet.batchId.slice(0, 9) + '…' : '—')}</bdi></td>
        <td>{date(wallet.createdAt)}</td><td>{date(wallet.activatedAt)}</td>
        <td>{t(`admin.${wallet.lifecycleStatus}`)}</td><td>{t(`admin.${wallet.mode}`)}</td>
        <td>{t(wallet.isEnabled ? 'admin.enabled' : 'admin.disabled')}</td><td>{t(`admin.${wallet.pinStatus}`)}</td>
        <td><Link className="text-link" to={`/admin/wallets/${wallet.publicId}`}>{t('admin.details')}</Link></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function ExportButtons({ ids, batchId }: { ids: string[]; batchId?: string }) {
  const { t } = useTranslation();
  const environment = qrEnvironment();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const formats: ExportFormat[] = batchId ? ['png.zip', 'svg.zip', 'pdf'] : ['png', 'svg', 'pdf'];
  const labels = { png: 'png', svg: 'svg', pdf: 'pdf', 'png.zip': 'png_zip', 'svg.zip': 'svg_zip' } as const;
  async function run(format: ExportFormat) {
    setPending(true);
    setFailed(false);
    try { await exportCards(ids, environment, format, batchId); }
    catch { setFailed(true); }
    finally { setPending(false); }
  }
  return <div className="admin-export">
    {environment.key !== 'production' && environment.base && <p className="small-copy">{t('admin.testExport')}</p>}
    {!environment.base && <p className="notice">{t('admin.qrUnavailable')}</p>}
    <div className="admin-actions">
      {formats.map((format) => <button key={format} disabled={!environment.base || pending || !ids.length}
        className="button button-outline" onClick={() => void run(format)}>{t(`admin.export.${labels[format]}`)}</button>)}
    </div>
    {pending && <p role="status">{t('auth.working')}</p>}
    {failed && <p role="alert">{t('admin.exportError')}</p>}
  </div>;
}

export function QrPreview({ id, lifecycle = 'unactivated' }: { id: string; lifecycle?: AdminWallet['lifecycleStatus'] }) {
  const { t } = useTranslation();
  const environment = qrEnvironment();
  const url = cardUrl(id, environment);
  const [result, setResult] = useState<string>();
  useEffect(() => {
    let active = true;
    if (url) void qrImage(url).then((image) => { if (active) setResult(image); }).catch(() => { if (active) setResult(''); });
    return () => { active = false; };
  }, [url]);
  if (!url) return <p className="notice">{t('admin.qrUnavailable')}</p>;
  return <div className="admin-qr">
    {result ? <img width="240" height="240" src={result} alt={t('admin.qrAlt')} />
      : result === '' ? <p role="alert">{t('admin.exportError')}</p> : <p role="status">{t('auth.working')}</p>}
    <div className="admin-qr-data">
      <p><bdi dir="ltr">{id}</bdi> · {t(`admin.environment.${environment.key}`)} · {t(`admin.${lifecycle}`)}</p>
      <p className="admin-url" dir="ltr">{url}</p>
      <div className="admin-actions">
        <CopyButton value={url} label={t('admin.copyUrl')} />
        <a href={url} className="button button-outline" target="_blank" rel="noopener noreferrer">{t('admin.viewPublic')}</a>
      </div>
      <ExportButtons ids={[id]} />
    </div>
  </div>;
}
