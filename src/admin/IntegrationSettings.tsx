import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { IntegrationSettings, IntegrationStatus } from '../../shared/integration';
import { adminRequest } from '../auth/apiClient';
import { AdminStatus, CopyButton, useAdminResource } from './ui';

const path = '/api/admin/integrations/easyorders';
export function IntegrationSettingsPanel() {
  const { t } = useTranslation();
  const resource = useAdminResource<IntegrationStatus>(path);
  const [draft, setDraft] = useState<IntegrationSettings>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const data = resource.data;
  if (!data) return <AdminStatus error={resource.error} retry={resource.refresh} />;
  const settings = draft ?? data.settings;
  const update = (changes: Partial<IntegrationSettings>) => setDraft({ ...settings, ...changes });
  return <section className="admin-panel">
    <h2>{t('integration.title')}</h2>
    <dl className="admin-details">
      <div><dt>{t('integration.configuration')}</dt><dd>{t(data.configured ? 'integration.configured' : 'integration.disabled')}</dd></div>
      <div><dt>{t('integration.connection')}</dt><dd>{t(data.lastAccepted ? 'integration.received' : 'integration.unverified')}</dd></div>
      <div><dt>{t('integration.delivery')}</dt><dd>{t(data.deliveryConfigured ? 'integration.configured' : 'integration.disabled')}</dd></div>
      <div><dt>{t('integration.statusUpdates')}</dt><dd>{t(data.statusUpdatesConfigured ? 'integration.configured' : 'integration.disabled')}</dd></div>
      <div><dt>{t('integration.webhook')}</dt><dd><bdi dir="ltr">{data.webhookUrl}</bdi></dd></div>
    </dl>
    <CopyButton value={data.webhookUrl} label={t('integration.copy')} />
    {data.missing.length > 0 && <p>{t('integration.missing')} <bdi>{data.missing.join(', ')}</bdi></p>}
    <p>{t('integration.secrets')}</p>
    <form onSubmit={async event => {
      event.preventDefault(); setPending(true); setFailed(false);
      try { setDraft(await adminRequest<IntegrationSettings>(path, { method: 'PATCH', body: settings })); resource.refresh(); }
      catch { setFailed(true); }
      finally { setPending(false); }
    }}>
      <label className="field">{t('integration.minutes')}<input type="number" min={1} max={1440} required value={settings.duplicateMinutes} onChange={e => update({ duplicateMinutes: Number(e.target.value) })} /></label>
      <label className="field">{t('integration.hours')}<input type="number" min={1} max={24} required value={settings.addressHours} onChange={e => update({ addressHours: Number(e.target.value) })} /></label>
      <label className="field">{t('integration.mapping')}<textarea dir="ltr" rows={3} maxLength={8000} value={settings.walletProducts} onChange={e => update({ walletProducts: e.target.value })} /></label>
      <p>{t('integration.placeholders')}</p>
      <label className="field">{t('integration.english')}<textarea dir="ltr" rows={5} maxLength={2000} value={settings.messageEn} onChange={e => update({ messageEn: e.target.value })} /></label>
      <label className="field">{t('integration.arabic')}<textarea dir="rtl" rows={5} maxLength={2000} value={settings.messageAr} onChange={e => update({ messageAr: e.target.value })} /></label>
      <button className="button button-primary" disabled={pending}>{t('integration.save')}</button>
      {failed && <p role="alert">{t('orders.failed')}</p>}
    </form>
    <p>{t('integration.products')}</p>
    <h3>{t('integration.events')}</h3>
    {(['accepted', 'failed'] as const).map(outcome => <p key={outcome}>{t(`integration.last.${outcome}`)} <bdi>{(outcome === 'accepted' ? data.lastAccepted : data.lastFailed) ?? t('integration.none')}</bdi></p>)}
    <ul>{data.events.map((event, index) => <li key={index}><bdi>{event.at}</bdi> — {t(`integration.outcomes.${event.outcome}`)}</li>)}</ul>
  </section>;
}
