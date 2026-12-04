import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Clipboard, QrCode } from 'lucide-react';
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

export function Modal({ title, close, children, drawer = false, busy = false }: {
  title: string; close: () => void; children: ReactNode; drawer?: boolean; busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { t } = useTranslation();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className={drawer ? 'admin-dialog admin-drawer' : 'admin-dialog'} aria-label={title} onCancel={(event) => {
    event.preventDefault();
    if (!busy) close();
  }}>
    <h2>{title}</h2>
    {children}
    <button className="button button-outline" onClick={close} disabled={busy}>{t('admin.close')}</button>
  </dialog>;
}

export function CopyButton({ value, label, icon = false }: { value: string; label: string; icon?: boolean }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  return <>
    <button className={icon ? 'admin-icon' : 'button button-outline'} aria-label={label} title={icon ? label : undefined} type="button" onClick={() => {
      setFailed(false);
      setCopied(false);
      void Promise.resolve().then(() => navigator.clipboard.writeText(value)).then(() => setCopied(true)).catch(() => setFailed(true));
    }}>{icon ? <Clipboard size={16} aria-hidden="true" /> : label}</button>
    {copied && <span className="sr-only" role="status">{t('admin.copied')}</span>}
    {failed && <span role="alert">{t('admin.copyFailed')}</span>}
  </>;
}

export function statusTone(state: string) {
  if (['activated', 'sent', 'delivered'].includes(state)) return 'success';
  if (['awaitingPin', 'issued'].includes(state)) return 'warning';
  if (['disabled', 'cancelled', 'returned'].includes(state)) return 'danger';
  return 'neutral';
}

export function Status({ tone, children }: { tone: ReturnType<typeof statusTone>; children: ReactNode }) {
  return <span className={'admin-status admin-status-' + tone}>{children}</span>;
}

export function WalletTable({ wallets }: { wallets: AdminWallet[] }) {
  const { t, i18n } = useTranslation();
  const [preview, setPreview] = useState<AdminWallet>();
  const format = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' });
  const date = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? format.format(new Date(value)) : '—';
  if (!wallets.length) return <AdminStatus>{t('admin.emptyWallets')}</AdminStatus>;
  return <><div className="admin-table-scroll" role="region" tabIndex={0} aria-label={t('admin.wallets')}>
    <table className="admin-table admin-responsive-table">
      <thead><tr>{(['walletId', 'lifecycle', 'availability', 'mode', 'linkedOrder', 'pinState', 'created', 'actions'] as const).map((key) =>
        <th key={key} scope="col">{t(`admin.${key}`)}</th>)}</tr></thead>
      <tbody>{wallets.map((wallet) => <tr key={wallet.publicId}>
        <th scope="row"><Link className="admin-record" to={`/admin/wallets/${wallet.publicId}`}>
          <bdi dir="ltr" title={wallet.publicId}>{wallet.publicId.slice(0, 10)}…</bdi>
        </Link></th>
        <td data-label={t('admin.lifecycle')}><Status tone={statusTone(wallet.lifecycleStatus)}>{t(`admin.${wallet.lifecycleStatus}`)}</Status></td>
        <td data-label={t('admin.availability')}>{wallet.isEnabled ? t('admin.enabled') : <Status tone="danger">{t('admin.disabled')}</Status>}</td>
        <td data-label={t('admin.mode')}>{t(`admin.${wallet.mode}`)}</td>
        <td data-label={t('admin.linkedOrder')}>{wallet.orderId ? <Link className="admin-record" to={'/admin/orders/' + wallet.orderId}>{t('admin.openOrder')}</Link> : '—'}</td>
        <td data-label={t('admin.pinState')}>{t(`admin.${wallet.pinStatus}`)}</td>
        <td data-label={t('admin.created')}>{date(wallet.createdAt)}</td>
        <td className="admin-row-actions"><div className="admin-actions">
          <CopyButton value={wallet.publicId} label={t('admin.copyId')} icon />
          <button className="admin-icon" aria-label={t('admin.previewQr')} title={t('admin.previewQr')} disabled={!cardUrl(wallet.publicId)}
            onClick={() => setPreview(wallet)}><QrCode size={17} aria-hidden="true" /></button>
          <Link className="admin-icon" to={`/admin/wallets/${wallet.publicId}`} aria-label={t('admin.details')} title={t('admin.details')}>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </div></td>
      </tr>)}</tbody>
    </table>
  </div>{preview && <Modal title={t('admin.previewQr')} close={() => setPreview(undefined)}>
    <QrPreview id={preview.publicId} lifecycle={preview.lifecycleStatus} />
  </Modal>}</>;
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

export function QrPreview({ id, lifecycle = 'unactivated', imageOnly = false }: {
  id: string; lifecycle?: AdminWallet['lifecycleStatus']; imageOnly?: boolean;
}) {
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
  return <div className={imageOnly ? 'admin-qr admin-qr-image' : 'admin-qr'}>
    {result ? <img width="240" height="240" src={result} alt={t('admin.qrAlt')} />
      : result === '' ? <p role="alert">{t('admin.exportError')}</p> : <p role="status">{t('auth.working')}</p>}
    {!imageOnly && <div className="admin-qr-data">
      <p><bdi dir="ltr">{id}</bdi> · {t(`admin.environment.${environment.key}`)} · {t(`admin.${lifecycle}`)}</p>
      <p className="admin-url" dir="ltr">{url}</p>
      <div className="admin-actions">
        <CopyButton value={url} label={t('admin.copyUrl')} />
        <a href={url} className="button button-outline" target="_blank" rel="noopener noreferrer">{t('admin.viewPublic')}</a>
      </div>
      <ExportButtons ids={[id]} />
    </div>}
  </div>;
}
