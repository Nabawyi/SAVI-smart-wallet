import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { OrderCounts } from '../../shared/orders';
import { AdminStatus, useAdminResource } from './ui';

export function OrdersSummary() {
  const { t, i18n } = useTranslation();
  const result = useAdminResource<OrderCounts>('/api/admin/orders/summary');
  return <section className="admin-panel">
    <h2><Link className="text-link" to="/admin/orders">{t('admin.orders')}</Link></h2>
    {result.data ? <dl className="admin-details order-counts">
      {(['awaitingDelivery','awaitingPin','sent','activated'] as const).map(key => <div key={key}>
        <dt>{t(`orders.counts.${key}`)}</dt><dd>{result.data![key].toLocaleString(i18n.resolvedLanguage)}</dd>
      </div>)}</dl> : <AdminStatus error={result.error} retry={result.refresh} />}
  </section>;
}
