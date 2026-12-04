import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { deliveryStates, orderStates, type OrderSearch, type OrderRow, type OrderContact } from '../../shared/orders';
import { adminRequest, ApiClientError } from '../auth/apiClient';
import { OrderForm } from './OrderForm';

const initial: OrderSearch = { search: '', delivery: '', state: '' };

export function OrdersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [create, setCreate] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [filter, setFilter] = useState(initial);
  const [cursors, setCursors] = useState<string[]>([]);
  const [result, setResult] = useState<{ orders: OrderRow[]; nextCursor: string | null }>();
  const [error, setError] = useState<'failed'|'duplicate'>();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined); setError(undefined);
    void adminRequest<NonNullable<typeof result>>('/api/admin/orders/search', {
      method: 'POST', body: { ...filter, cursor: cursors.at(-1) }, signal: controller.signal,
    }).then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(() => { if (!controller.signal.aborted) setError('failed'); });
    return () => controller.abort();
  }, [filter,cursors]);
  async function save(contact: OrderContact) {
    setPending(true); setError(undefined);
    try {
      const { id } = await adminRequest<{id: string}>('/api/admin/orders', { method: 'POST', body: contact });
      void navigate('/admin/orders/' + id);
    } catch (e) { setError(e instanceof ApiClientError && e.status === 409 ? 'duplicate' : 'failed'); }
    finally { setPending(false); }
  }
  return <>
    <div className="admin-page-heading"><h1>{t('admin.orders')}</h1>
      {!create && <button className="button button-primary" onClick={() => { setError(undefined); setCreate(true); }}>{t('orders.create')}</button>}</div>
    {create && <OrderForm pending={pending} save={save} cancel={() => setCreate(false)} />}
    {error && <p className="notice" role="alert">{t(`orders.${error}`)}</p>}
    <form className="admin-panel" onSubmit={e => { e.preventDefault(); setFilter({ ...draft }); setCursors([]); }}>
      <label className="field">{t('orders.search')}<input type="search" dir="auto" autoComplete="off" value={draft.search} maxLength={80}
        onChange={e => setDraft({ ...draft, search: e.target.value })} /></label>
      <div className="admin-filter">
        <label className="field">{t('orders.delivery')}<select value={draft.delivery} onChange={e => setDraft({ ...draft, delivery: e.target.value as OrderSearch['delivery'] })}>
          <option value="">{t('orders.all')}</option>{deliveryStates.map(s => <option value={s} key={s}>{t(`orders.deliveryStates.${s}`)}</option>)}</select></label>
        <label className="field">{t('orders.activation')}<select value={draft.state} onChange={e => setDraft({ ...draft, state: e.target.value as OrderSearch['state'] })}>
          <option value="">{t('orders.all')}</option>{orderStates.map(s => <option value={s} key={s}>{t(`orders.states.${s}`)}</option>)}</select></label>
      </div><button className="button button-outline">{t('orders.find')}</button>
    </form>
    <section className="admin-panel" aria-label={t('admin.orders')}>
      {result ? <>{!result.orders.length && <p>{t('orders.empty')}</p>}
        {result.orders.map(o => <Link className="order-row" key={o.id} to={'/admin/orders/' + o.id}><strong><bdi>{o.reference}</bdi></strong>
          <bdi>{o.customer}</bdi><span>{t(`orders.deliveryStates.${o.delivery}`)} · {t('orders.walletCount',{ count:o.walletCount })}</span></Link>)}
        <div className="admin-actions"><button className="button button-outline" disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0,-1))}>{t('admin.previous')}</button>
          <button className="button button-outline" disabled={!result.nextCursor} onClick={() => result.nextCursor && setCursors([...cursors,result.nextCursor])}>{t('admin.next')}</button></div></>
        : !error && <p role="status">{t('auth.working')}</p>}
    </section>
  </>;
}
