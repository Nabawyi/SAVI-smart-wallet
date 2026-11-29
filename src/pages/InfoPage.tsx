import { CircleAlert, FileText, LifeBuoy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PagePanel } from '../components/PagePanel';
import { officialStoreUrl } from '../config/site';

export function SupportPage() {
  const { t } = useTranslation();

  return (
    <PagePanel icon={LifeBuoy} title={t('info.supportTitle')} description={t('info.supportDescription')}>
      <div className="support-tip">
        <h2>{t('info.supportScanTitle')}</h2>
        <p>{t('info.supportScanDescription')}</p>
      </div>
      <div className="panel-links">
        <Link to="/#faq" className="text-link">{t('info.supportFaq')}</Link>
        <a href={officialStoreUrl} className="text-link">{t('common.store')}</a>
      </div>
    </PagePanel>
  );
}

export function LegalPage({ document }: { document: 'privacy' | 'terms' }) {
  const { t } = useTranslation();

  return (
    <PagePanel
      icon={FileText}
      title={t(`common.${document}`)}
      label={t('info.pendingReview')}
      description={t(document === 'privacy' ? 'info.privacyNotice' : 'info.termsNotice')}
    >
      <Link to="/" className="button button-outline">{t('common.backHome')}</Link>
    </PagePanel>
  );
}

export function ErrorPage({ missing = false }: { missing?: boolean }) {
  const { t } = useTranslation();

  return (
    <PagePanel
      icon={CircleAlert}
      title={t(missing ? 'info.notFoundTitle' : 'info.errorTitle')}
      description={t(missing ? 'info.notFoundDescription' : 'info.errorDescription')}
    >
      {missing ? <Link to="/" className="button button-outline">{t('common.backHome')}</Link> : (
        <button className="button button-outline" type="button" onClick={() => window.location.reload()}>{t('info.reload')}</button>
      )}
    </PagePanel>
  );
}
