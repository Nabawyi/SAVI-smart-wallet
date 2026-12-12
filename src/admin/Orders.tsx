import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Plus, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { deliveryStates, orderStates, fulfillmentCategories, type OrderSearch, type OrderRow, type OrderContact } from '../../shared/orders';
import { adminRequest, ApiClientError } from '../auth/apiClient';
import { OrderForm } from './OrderForm';
import { AdminStatus, Modal, Status, statusTone } from './ui';

const activationStates = ['awaitingPin', 'issued', 'awaitingDelivery', 'sent', 'activated', 'disabled'] as const;

export function OrdersPage() {
  return <OrderWorkspace />;
}

export function ActivationPage() {
  return <OrderWorkspace activation />;
}

function OrderWorkspace({ activation = false }: { activation?: boolean }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const state = orderStates.find(value => value === params.get('state')) ?? (activation ? 'awaitingPin' : '');
  const category = params.get('category');
  const linkMode = !activation && params.get('action') === 'link';
  const create = !activation && params.get('action') === 'new';
  const [search, setSearch] = useState('');
  const [delivery, setDelivery] = useState<OrderSearch['delivery']>('');
  const [filter, setFilter] = useState({ search, delivery });
  const [pagination, setPagination] = useState<{ state: string; cursors: string[] }>();
  const view = state + '/' + (category ?? '');
  const cursors = pagination?.state === view ? pagination.cursors : [];
  const cursor = cursors.at(-1);
  const [result, setResult] = useState<{ orders: OrderRow[]; nextCursor: string | null }>();
  const [listError, setListError] = useState<string>();
  const [formError, setFormError] = useState<'failed' | 'duplicate'>();
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' });
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  const title = t(activation ? 'admin.activation' : 'admin.orders');

  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setListError(undefined);
    async function loadPage() {
      let nextCursor = cursor;
      let pagesRead = 0;
      do {
      const data = await adminRequest<NonNullable<typeof result>>('/api/admin/orders/search', {
      method: 'POST', body: { ...filter, state, cursor: nextCursor }, signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (++pagesRead >= 4 || !category || !data.nextCursor || data.orders.some(row => row.category === category)) { setResult(data); return; }
      nextCursor = data.nextCursor;
      } while (nextCursor);
    }
    void loadPage().catch(problem => {
      if (!controller.signal.aborted) setListError(problem instanceof ApiClientError ? problem.code : 'UNAVAILABLE');
    });
    return () => controller.abort();
  }, [filter, state, cursor, attempt, category]);

  function action(value: string) {
    setFormError(undefined);
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (value) next.set('action', value);
      else next.delete('action');
      return next;
    });
  }

  async function save(contact: OrderContact) {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setFormError(undefined);
    try {
      const { id } = await adminRequest<{ id: string }>('/api/admin/orders', { method: 'POST', body: contact });
      void navigate('/admin/orders/' + id);
    } catch (problem) {
      setFormError(problem instanceof ApiClientError && problem.status === 409 ? 'duplicate' : 'failed');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return <>
    <div className="admin-page-heading">
      <h1>{title}</h1>
      {!activation && <button className="button button-primary" onClick={() => action('new')}><Plus size={18} aria-hidden="true" />{t('orders.create')}</button>}
    </div>
    {!activation && <nav className="admin-tabs"><Link to="/admin/orders">{t('orders.all')}</Link>{fulfillmentCategories.map(value => <Link key={value} aria-current={category === value ? 'page' : undefined} to={'?category=' + value}>{t(`orders.categories.${value}`)}</Link>)}</nav>}
    {create && <Modal title={t('orders.create')} close={() => action(linkMode ? 'link' : '')} drawer busy={pending}>
      <OrderForm pending={pending} save={save} error={formError} />
    </Modal>}
    {linkMode && <p className="notice">{t('orders.chooseToLink')}</p>}
    {activation && <nav className="admin-tabs" aria-label={t('orders.activation')}>
      {activationStates.map(value => <Link key={value} to={'?state=' + value} aria-current={state === value ? 'page' : undefined}>
        {t(`orders.queue.${value}`)}
      </Link>)}
    </nav>}
    <section className="admin-panel admin-list" aria-label={title}>
      <form className="admin-filter admin-list-filter" onSubmit={event => {
        event.preventDefault();
        setFilter({ search, delivery });
        setPagination(undefined);
        const selected = new FormData(event.currentTarget).get('state');
        if (!activation) setParams(previous => {
          const next = new URLSearchParams(previous);
          if (selected) next.set('state', String(selected));
          else next.delete('state');
          return next;
        });
      }}>
        <label className="field admin-search">{t('orders.search')}<input type="search" dir="auto" autoComplete="off" value={search} maxLength={80}
          onChange={event => setSearch(event.target.value)} /></label>
        {!activation && <>
          <label className="field">{t('orders.delivery')}<select value={delivery} onChange={event => setDelivery(event.target.value as OrderSearch['delivery'])}>
            <option value="">{t('orders.all')}</option>{deliveryStates.map(value => <option value={value} key={value}>{t(`orders.deliveryStates.${value}`)}</option>)}
          </select></label>
          <label className="field">{t('orders.activation')}<select name="state" key={state} defaultValue={state}>
            <option value="">{t('orders.all')}</option>{orderStates.map(value => <option value={value} key={value}>{t(`orders.states.${value}`)}</option>)}
          </select></label>
        </>}
        <button className="button button-outline"><Search size={16} aria-hidden="true" />{t('orders.find')}</button>
      </form>
      {result ? <>
        {result.orders.some(row => !category || row.category === category) ? <div className="admin-table-scroll" role="region" aria-label={title} tabIndex={0}>
          <table className="admin-table admin-responsive-table">
            <thead><tr>{(['reference', 'customer', 'phone', 'wallets', 'delivery', 'activation', 'updated', 'actions'] as const).map(key =>
              <th scope="col" key={key}>{t(`orders.columns.${key}`)}</th>)}</tr></thead>
            <tbody>{result.orders.filter(row => !category || row.category === category).map(order => {
              const url = '/admin/orders/' + order.id + (linkMode ? '#link-wallet' : activation ? '?from=activation&state=' + state : '');
              return <tr key={order.id}>
                <th scope="row"><Link className="admin-record" to={url}><bdi className="admin-order-reference" title={order.reference}>{order.reference}</bdi></Link></th>
                <td data-label={t('orders.customer')}><bdi>{order.customer}</bdi></td>
                <td className="admin-nowrap" data-label={t('orders.columns.phone')}><bdi dir="ltr">{order.phone}</bdi></td>
                <td data-label={t('admin.wallets')}>{number.format(order.walletCount)} / {number.format(order.required ?? order.walletCount)}</td>
                <td data-label={t('orders.delivery')}><Status tone={statusTone(order.delivery)}>{order.providerStatus || t(`orders.deliveryStates.${order.delivery}`)}</Status></td>
                <td data-label={t('orders.activation')}><div className="admin-states">
                  {order.category && <Status tone="neutral">{t(`orders.categories.${order.category}`)}</Status>}{order.states?.length ? order.states.map(value => <Status key={value} tone={statusTone(value)}>{t(`orders.states.${value}`)}</Status>) : '—'}
                </div></td>
                <td className="admin-nowrap" data-label={t('orders.updated')}>{Number.isFinite(Date.parse(order.updatedAt)) ? date.format(new Date(order.updatedAt)) : '—'}</td>
                <td className="admin-row-actions"><Link className="admin-icon" to={url} aria-label={t(linkMode ? 'orders.link' : 'orders.open', { reference: order.reference })}>
                  <ArrowUpRight size={17} aria-hidden="true" />
                </Link></td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <p className="admin-empty" role="status">{t('orders.empty')}</p>}
        <nav className="admin-actions admin-pagination" aria-label={t('orders.pagination')}>
          <button className="button button-outline" disabled={!cursors.length} onClick={() => setPagination({ state: view, cursors: cursors.slice(0, -1) })}>{t('admin.previous')}</button>
          <button className="button button-outline" disabled={!result.nextCursor}
            onClick={() => result.nextCursor && setPagination({ state: view, cursors: [...cursors, result.nextCursor] })}>{t('admin.next')}</button>
        </nav>
      </> : <div className="admin-list-status"><AdminStatus error={listError} retry={() => setAttempt(value => value + 1)} /></div>}
    </section>
  </>;
}
