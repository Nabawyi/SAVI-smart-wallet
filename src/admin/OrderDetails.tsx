import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { closedDelivery, deliveryStates, maxOrderWallets, orderIdPattern } from '../../shared/orders';
import type { Channel, Delivery, LinkedWallet, OrderDetails } from '../../shared/orders';
import { adminRequest, ApiClientError } from '../auth/apiClient';
import { AdminStatus, Modal } from './ui';
import { LinkWallet } from './LinkWallet';
import { OrderForm } from './OrderForm';
import { OrderMessage, type Disclosure } from './OrderMessage';

export function OrderDetailsRoute() {
  const { id = '' } = useParams();
  return orderIdPattern.test(id) ? <Detail key={id} id={id} /> : <AdminStatus error="NOT_FOUND" />;
}
type Confirmation = { action: 'regenerate-pin'|'release'|'confirm-sent'; wallet: LinkedWallet; version: number };

function Detail({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const path = '/api/admin/orders/' + id;
  const [order,setOrder] = useState<OrderDetails>();
  const [readError,setReadError] = useState<string>();
  const [error,setError] = useState<'conflict'|'failed'|'limited'>();
  const [pending,setPending] = useState(false);
  const [edit,setEdit] = useState<OrderDetails>();
  const [confirmation,setConfirmation] = useState<Confirmation>();
  const [channel,setChannel] = useState<Channel>('whatsapp');
  const [issued,setIssued] = useState<Disclosure>();
  const [choice,setChoice] = useState<{version:number; delivery:Delivery}>();
  const request = useRef<AbortController | null>(null);
  const mutation = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const data = await adminRequest<OrderDetails>(path,{ signal: controller.signal });
      if (controller.signal.aborted) return;
      setOrder(data); setReadError(undefined);
      setIssued(current => current && data.wallets.some(w => w.id === current.walletId && w.pinVersion === current.pinVersion && w.state === 'issued') ? current : undefined);
    } catch (e) {
      if (!controller.signal.aborted) { setReadError(e instanceof ApiClientError ? e.code : 'UNAVAILABLE'); setIssued(undefined); }
    }
  },[path]);
  useEffect(() => {
    void load();
    const refresh = () => { if (!document.hidden && !mutation.current) void load(); };
    const timer = window.setInterval(refresh, 60_000);
    const clear = () => { mutation.current?.abort(); setIssued(undefined); };
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('pagehide',clear);
    return () => {
      window.clearInterval(timer); document.removeEventListener('visibilitychange',refresh); window.removeEventListener('pagehide',clear);
      request.current?.abort(); mutation.current?.abort();
    };
  },[load]);
  async function run(action: string, body: object, walletId?: string) {
    if (mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    request.current?.abort();
    setPending(true); setError(undefined);
    try {
      const response = await adminRequest<{ pin?: string; pinVersion: number }>(path + (action ? '/' + action : ''),
        { method: action ? 'POST' : 'PATCH', body, signal: controller.signal });
      if (controller.signal.aborted) return;
      setConfirmation(undefined); setEdit(undefined); setIssued(undefined); setChoice(undefined);
      if (walletId && (action === 'generate-pin' || action === 'regenerate-pin')) {
        if (!response.pin || !/^\d{8}$/.test(response.pin) || !Number.isSafeInteger(response.pinVersion)) throw Error();
        setIssued({ walletId, pin: response.pin, pinVersion: response.pinVersion });
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof ApiClientError && e.status === 409 ? 'conflict' : e instanceof ApiClientError && e.status === 429 ? 'limited' : 'failed');
        setConfirmation(undefined); setEdit(undefined); setIssued(undefined);
      }
    } finally {
      if (!controller.signal.aborted) await load();
      mutation.current = null;
      setPending(false);
    }
  }
  if (!order || readError) return <AdminStatus error={readError} retry={() => void load()} />;
  const closed = closedDelivery(order.delivery);
  const selected = choice?.version === order.version ? choice.delivery : order.delivery;
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage,{ dateStyle:'medium', timeStyle:'short' });
  function walletAction(action: string, wallet: Pick<LinkedWallet,'id'|'pinVersion'>, version: number, extra: object = {}) {
    void run(action,{ version, walletId:wallet.id, pinVersion:wallet.pinVersion, ...extra },wallet.id);
  }
  const draftWallet = issued && order.wallets.find(w => w.id === issued.walletId && w.pinVersion === issued.pinVersion && w.state === 'issued');
  return <>
    <div className="admin-page-heading"><div><Link className="text-link" to="/admin/orders">{t('admin.orders')}</Link>
      <h1><bdi>{order.reference}</bdi></h1></div><button className="button button-outline" disabled={pending} onClick={() => void load()}>{t('orders.refresh')}</button></div>
    {error && <p className="notice" role="alert">{t(`orders.${error}`)}</p>}
    {edit ? <OrderForm initial={edit} locked={edit.wallets.some(w => w.pinStatus !== 'notIssued')} pending={pending} cancel={() => setEdit(undefined)}
      save={({ customer, phone, email, notes }) => void run('',{ customer, phone, email, notes, version: edit.version })} /> :
      <section className="admin-panel"><h2>{t('orders.purchase')}</h2><dl className="admin-details">
        <div><dt>{t('orders.customer')}</dt><dd><bdi>{order.customer}</bdi></dd></div>
        <div><dt>{t('dashboard.fields.phone')}</dt><dd dir="ltr">{order.phone}</dd></div>
        {order.email && <div><dt>{t('orders.email')}</dt><dd><bdi>{order.email}</bdi></dd></div>}
        {order.notes && <div><dt>{t('orders.notes')}</dt><dd dir="auto">{order.notes}</dd></div>}
        <div><dt>{t('admin.created')}</dt><dd>{date.format(new Date(order.createdAt))}</dd></div>
        <div><dt>{t('orders.updated')}</dt><dd>{date.format(new Date(order.updatedAt))}</dd></div>
      </dl>{!closed && <button className="button button-outline" onClick={() => setEdit(order)}>{t('orders.edit')}</button>}</section>}
    <section className="admin-panel"><h2>{t('orders.delivery')}</h2>
      <p>{t('orders.manualStatus')}</p>
      {closed ? <strong>{t(`orders.deliveryStates.${order.delivery}`)}</strong> : <>
        <label className="field">{t('orders.delivery')}<select value={selected} onChange={e => setChoice({version:order.version,delivery:e.target.value as Delivery})}>
          {deliveryStates.filter(s => order.delivery !== 'delivered' || s === 'delivered' || closedDelivery(s)).map(s =>
            <option key={s} value={s}>{t(`orders.deliveryStates.${s}`)}</option>)}</select></label>
        <button className="button button-primary" disabled={pending || selected === order.delivery} onClick={() => void run('',{ version:order.version,delivery:selected })}>{t('orders.updateDelivery')}</button></>}
    </section>
    <section className="admin-panel"><h2>{t('orders.linked')}</h2>
      {!order.wallets.length && <p>{t('orders.noWallets')}</p>}
      {order.wallets.map(wallet => <article className="order-wallet" key={wallet.id}>
        <Link className="text-link" to={'/admin/wallets/'+wallet.id}><bdi dir="ltr">{wallet.id}</bdi></Link>
        <strong>{t(`orders.states.${wallet.state}`)}</strong>
        {!wallet.enabled && wallet.activated && <span>{t('orders.states.disabled')}</span>}
        {wallet.sentChannel && <span>{t('orders.confirmedVia',{channel:t(`orders.channels.${wallet.sentChannel}`)})}</span>}
        {closed && wallet.activated && <p>{t('orders.support')}</p>}
        <div className="admin-actions">
          {wallet.state === 'awaitingPin' && <button className="button button-primary" disabled={pending} onClick={() => walletAction('generate-pin',wallet,order.version)}>{t('admin.issuePin')}</button>}
          {(wallet.state === 'issued' || wallet.state === 'sent') && <button className="button button-outline" disabled={pending}
            onClick={() => setConfirmation({ action:'regenerate-pin',wallet,version:order.version })}>{t('admin.regeneratePin')}</button>}
          {(wallet.state === 'issued' || (wallet.activated && wallet.enabled && order.delivery === 'delivered' && !wallet.sentChannel)) && <button className="button button-outline" disabled={pending}
            onClick={() => { setChannel('whatsapp'); setConfirmation({ action:'confirm-sent',wallet,version:order.version }); }}>{t('orders.confirmSent')}</button>}
          {closed && !wallet.activated && <button className="button button-outline" disabled={pending}
            onClick={() => setConfirmation({ action:'release',wallet,version:order.version })}>{t('orders.release')}</button>}
        </div></article>)}
    </section>
    {!closed && order.wallets.length < maxOrderWallets && <LinkWallet key={order.version} pending={pending} link={wallet =>
      walletAction('link',{ id:wallet.publicId,pinVersion:wallet.pinVersion },order.version)} />}
    {issued && draftWallet && <OrderMessage contact={order} issued={issued} pending={pending} close={() => setIssued(undefined)}
      confirm={via => walletAction('confirm-sent',draftWallet,order.version,{ channel:via })} />}
    {confirmation && <Modal title={t(confirmation.action === 'release' ? 'orders.release' : confirmation.action === 'confirm-sent' ? 'orders.confirmSent' : 'admin.regeneratePin')}
      close={() => setConfirmation(undefined)}><bdi dir="ltr">{confirmation.wallet.id}</bdi>
      <p>{t(confirmation.action === 'release' ? 'orders.recovered' : confirmation.action === 'regenerate-pin' ? 'admin.confirm.regeneratePin' : 'orders.confirmNotice')}</p>
      {confirmation.action === 'confirm-sent' && <label className="field">{t('orders.channel')}<select value={channel} onChange={e => setChannel(e.target.value as Channel)}>
        <option value="whatsapp">{t('orders.channels.whatsapp')}</option>{order.email && <option value="email">{t('orders.channels.email')}</option>}</select></label>}
      <button className="button button-primary" disabled={pending} onClick={() => walletAction(confirmation.action, confirmation.wallet, confirmation.version,
        confirmation.action === 'release' ? { recovered:true } : confirmation.action === 'regenerate-pin' ? { confirm:true } : { channel })}>
        {t(confirmation.action === 'release' ? 'orders.confirmRecovery' : 'admin.confirmAction')}</button></Modal>}
  </>;
}
