import { ExternalLink } from 'lucide-react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { publicCardData } from '../auth/apiClient';
import { usePageTitle } from '../components/PagePanel';
import { PublicWalletView } from '../pages/PublicWalletProfile';
import { CustomerIntro } from './CustomerSections';
import { DashboardStatus, useDashboardResource } from './resource';
import { firstWalletPage, useWalletPicker, WalletPicker } from './WalletPicker';

export function ProfilePreviewPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const target = params.get('wallet');
  const load = useCallback((signal: AbortSignal) => firstWalletPage(signal, target), [target]);
  const { data, error, retry } = useDashboardResource(load);
  usePageTitle(t('ux.previewCard'));
  return <div className="customer-journey">
    <CustomerIntro title={t('ux.previewCard')} description={t('approved.previewHelp')} />
    {!data ? <DashboardStatus error={error} retry={retry} wallet /> : <Preview page={data} />}
  </div>;
}

function Preview({ page }: { page: Awaited<ReturnType<typeof firstWalletPage>> }) {
  const { t } = useTranslation();
  const picker = useWalletPicker(page, true);
  const id = picker.selected?.publicId;
  return <>
    {picker.hasChoices && <section className="customer-card"><WalletPicker picker={picker} /></section>}
    {id ? <CardPreview key={id} id={id} /> : <section className="customer-card">
      <p>{t(page.total ? 'ux.choose' : 'wallets.empty')}</p>
      {!page.total && <Link className="button button-primary" to="/dashboard/wallets#activate-another">{t('wallets.add')}</Link>}
    </section>}
  </>;
}

function CardPreview({ id }: { id: string }) {
  const { t } = useTranslation();
  const load = useCallback((signal: AbortSignal) => publicCardData(id, signal), [id]);
  const { data, error, retry } = useDashboardResource(load);
  return <>
    {data ? <PublicWalletView card={data} preview /> : <DashboardStatus error={error} retry={retry} />}
    <div className="preview-actions">
      <Link className="button button-outline" to={'/dashboard/' + (data?.state === 'activated' && data.mode === 'lost' ? 'recovery' : 'profile') + '?wallet=' + id}>
        {t('approved.backToAccount')}
      </Link>
      <Link className="button button-outline" to={'/c/' + id}>
        <ExternalLink size={16} aria-hidden="true" />{t('activation.viewCard')}
      </Link>
    </div>
  </>;
}
