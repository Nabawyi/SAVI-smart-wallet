import { useEffect, useRef, useState } from 'react';
import { Layers2, QrCode } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { generationBatchSize, generationChunkSize, walletIdPattern } from '../../shared/wallets';
import type { AdminWallet } from '../../shared/wallets';
import { adminRequest, ApiClientError } from '../auth/apiClient';
import { useAuth } from '../auth/AuthContext';
import { cardUrl, qrEnvironment } from '../config/qr';
import { AdminStatus, ExportButtons, Modal, QrPreview, useAdminResource } from './ui';

interface Chunk { requestId: string; quantity: number; ids?: string[] }
interface Plan { batchId: string; batchLabel: string; chunks: Chunk[] }

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function restorePlan(key: string): Plan | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const plan = JSON.parse(raw) as Plan;
    if (!walletIdPattern.test(plan.batchId) || typeof plan.batchLabel !== 'string' || plan.batchLabel.length > 64
      || !Array.isArray(plan.chunks) || !plan.chunks.length || plan.chunks.length > Math.ceil(generationBatchSize / generationChunkSize)
      || plan.chunks.some(({ requestId, quantity, ids }) => !walletIdPattern.test(requestId)
        || !Number.isInteger(quantity) || quantity < 1 || quantity > generationChunkSize
        || (ids && (!Array.isArray(ids) || ids.length !== quantity || ids.some((id) => !walletIdPattern.test(id)))))) return null;
    return plan;
  } catch {
    return null;
  }
}

export function GenerateCardsPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const key = `savi:card-generation:${user?.uid}`;
  const [plan, setPlan] = useState(() => restorePlan(key));
  const [quantity, setQuantity] = useState(() => plan?.chunks.reduce((sum, chunk) => sum + chunk.quantity, 0) ?? 1);
  const [multiple, setMultiple] = useState(() => quantity > 1);
  const [label, setLabel] = useState(() => plan?.batchLabel ?? '');
  const [isRunning, setRunning] = useState(false);
  const [fault, setFault] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(0);
  const [preview, setPreview] = useState<string>();
  const execution = useRef<AbortController | null>(null);
  const environment = qrEnvironment();
  const formatter = new Intl.NumberFormat(i18n.resolvedLanguage);
  const ids = plan?.chunks.flatMap((chunk) => chunk.ids ?? []) ?? [];
  const requested = plan?.chunks.reduce((sum, chunk) => sum + chunk.quantity, 0) ?? 0;
  const incomplete = Boolean(requested && ids.length !== requested);
  useEffect(() => () => execution.current?.abort(), []);

  function save(next: Plan) {
    sessionStorage.setItem(key, JSON.stringify(next));
    setPlan(next);
  }

  async function generate(start: Plan) {
    if (execution.current || !environment.base) return;
    const controller = new AbortController();
    execution.current = controller;
    setRunning(true);
    setFault(false);
    setUnconfirmed(0);
    let current = start;
    let failed = 0;
    try {
      save(current);
      for (const chunk of start.chunks) {
        if (chunk.ids) continue;
        try {
          const reply = await adminRequest<{ batchId: string; walletIds: string[] }>('/api/admin/wallets/generate', {
            method: 'POST', signal: controller.signal,
            body: { requestId: chunk.requestId, batchId: start.batchId, batchLabel: start.batchLabel, quantity: chunk.quantity },
          });
          if (reply.batchId !== start.batchId || !Array.isArray(reply.walletIds) || reply.walletIds.length !== chunk.quantity
            || new Set(reply.walletIds).size !== chunk.quantity || reply.walletIds.some((id) => !walletIdPattern.test(id))) throw new Error('invalid_response');
          const confirmed = { ...chunk, ids: reply.walletIds };
          current = { ...current, chunks: current.chunks.map((entry) => entry.requestId === chunk.requestId ? confirmed : entry) };
          save(current);
        } catch (error) {
          if (controller.signal.aborted) return;
          failed += chunk.quantity;
          setUnconfirmed(failed);
          if (error instanceof ApiClientError && (error.status === 401 || error.status === 403 || error.status === 429)) throw error;
        }
      }
    } catch {
      if (!controller.signal.aborted) setFault(true);
    } finally {
      if (!controller.signal.aborted) setRunning(false);
      execution.current = null;
    }
  }

  return <>
    <div className="admin-page-heading">
      <h1>{t('admin.generate')}</h1>
      <span className="admin-environment">{t(`admin.environment.${environment.key}`)}</span>
    </div>
    <div className="admin-generator-grid">
    <section className="admin-panel">
      <form className="admin-order-form" onSubmit={(event) => {
        event.preventDefault();
        const count = multiple ? quantity : 1;
        if (!Number.isInteger(count) || count < (multiple ? 2 : 1) || count > generationBatchSize || incomplete) return;
        const chunks = Array.from({ length: Math.ceil(count / generationChunkSize) }, (_, index) => ({
          requestId: randomId(), quantity: Math.min(generationChunkSize, count - index * generationChunkSize),
        }));
        void generate({ batchId: randomId(), batchLabel: label.trim(), chunks });
      }}>
        <fieldset className="admin-generation-choice" disabled={isRunning || incomplete}>
          <legend>{t('admin.generationMode')}</legend>
          <label><input type="radio" name="generation-mode" checked={!multiple} onChange={() => setMultiple(false)} />
            <QrCode size={18} aria-hidden="true" />{t('admin.singleWallet')}</label>
          <label><input type="radio" name="generation-mode" checked={multiple} onChange={() => { setMultiple(true); setQuantity(value => value > 1 ? value : 2); }} />
            <Layers2 size={18} aria-hidden="true" />{t('admin.multipleWallets')}</label>
        </fieldset>
        {multiple && <label className="field"><span>{t('admin.quantity')}</span><input type="number" min={2} max={generationBatchSize} required
          value={Number.isNaN(quantity) ? '' : quantity} disabled={isRunning || incomplete}
          onChange={(event) => setQuantity(event.currentTarget.valueAsNumber)} /></label>}
        <label className="field"><span>{t('admin.batchLabel')}</span><input maxLength={64} value={label}
          disabled={isRunning || incomplete} onChange={(event) => setLabel(event.currentTarget.value)} /></label>
        <div className="admin-actions"><button className="button button-primary" type="submit" disabled={isRunning || incomplete || !environment.base}>
          <QrCode size={18} aria-hidden="true" />{t('admin.generate')}</button></div>
      </form>
      {!environment.base && <p className="notice">{t('admin.qrUnavailable')}</p>}
      {environment.key !== 'production' && environment.base && !ids.length && <p className="small-copy">{t('admin.testExport')}</p>}
    </section>
    <section className="admin-panel admin-generator-preview">
      <h2>{t('admin.previewQr')}</h2>
      {ids[0] ? <QrPreview key={ids[0]} id={ids[0]} imageOnly /> :
        <div className="admin-qr-empty"><QrCode size={34} aria-hidden="true" /><p>{t('admin.previewEmpty')}</p></div>}
    </section>
    </div>
    {plan && <section className="admin-panel">
      <h2>{t('admin.generation')}</h2>
      <p><bdi>{plan.batchLabel}</bdi> <bdi dir="ltr">{plan.batchId}</bdi></p>
      <progress max={requested} value={ids.length} aria-label={t('admin.generation')} />
      <div className="admin-actions" role="status">
        <span>{t('admin.generatedCount', { count: ids.length, number: formatter.format(ids.length) })}</span>
        <span>{t('admin.failedCount', { number: formatter.format(isRunning ? unconfirmed : requested - ids.length) })}</span>
      </div>
      {!isRunning && incomplete && <button className="button button-primary" disabled={!environment.base} onClick={() => void generate(plan)}>{t('admin.retryChunks')}</button>}
      {fault && <p role="alert">{t('admin.generationError')}</p>}
      {ids.length > 0 && <>
        <ExportButtons ids={ids} batchId={requested > 1 ? plan.batchId : undefined} />
        <ul className="admin-generated">
          {ids.map((id) => <li key={id}>
            <Link className="text-link" to={`/admin/wallets/${id}`}><bdi dir="ltr">{id}</bdi></Link>
            <button className="button button-outline" disabled={!cardUrl(id)} onClick={() => setPreview(id)}>{t('admin.previewQr')}</button>
          </li>)}
        </ul>
      </>}
    </section>}
    {preview && <Modal title={t('admin.previewQr')} close={() => setPreview(undefined)}><GeneratedPreview id={preview} key={preview} /></Modal>}
  </>;
}

function GeneratedPreview({ id }: { id: string }) {
  const wallet = useAdminResource<AdminWallet>(`/api/admin/wallets/${id}`);
  return wallet.data ? <QrPreview id={id} lifecycle={wallet.data.lifecycleStatus} />
    : <AdminStatus error={wallet.error} retry={wallet.refresh} />;
}
