import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';
import { QrCode } from 'lucide-react';
import { closedDelivery, deliveryStates, maxOrderWallets, orderIdPattern } from '../../shared/orders';
import type { Channel, Delivery, LinkedWallet, OrderDetails } from '../../shared/orders';
import { adminRequest, ApiClientError } from '../auth/apiClient';
import { AdminStatus, CopyButton, Modal, QrPreview, Status, statusTone } from './ui';
import { CombinedOrderMessage } from './CombinedOrderMessage';
import { LinkWallet } from './LinkWallet';
import { OrderForm } from './OrderForm';
import { activationMessage, draftUrl, OrderMessage, type Disclosure } from './OrderMessage';

export function OrderDetailsRoute() {
  const { id = '' } = useParams();
  return orderIdPattern.test(id) ? <Detail key={id} id={id} /> : <AdminStatus error="NOT_FOUND" />;
}
type Confirmation = { action: 'regenerate-pin'|'release'|'confirm-sent'; wallet: LinkedWallet; version: number };

function Detail({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { hash, search } = useLocation();
  const from = new URLSearchParams(search);
  const fromActivation = from.get('from') === 'activation';
  const path = '/api/admin/orders/' + id;
  const [order,setOrder] = useState<OrderDetails>();
  const [readError,setReadError] = useState<string>();
  const [error,setError] = useState<'conflict'|'failed'|'limited'|'legacyRequired'>();
  const [pending,setPending] = useState(false);
  const [edit,setEdit] = useState<OrderDetails>();
  const [confirmation,setConfirmation] = useState<Confirmation>();
  const [channel,setChannel] = useState<Channel>('whatsapp');
  const [activationDraft, setActivationDraft] = useState<{ message: string; version: number }>();
  const [issued,setIssued] = useState<Disclosure>();
  const [choice,setChoice] = useState<{version:number; delivery:Delivery}>();
  const [preview, setPreview] = useState<LinkedWallet>();
  const linkSection = useRef<HTMLDivElement>(null);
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
      setActivationDraft(current => current?.version === data.version && data.wallets.every(wallet => !wallet.activated && wallet.enabled && wallet.pinStatus === 'issued') ? current : undefined);
      setIssued(current => current && data.wallets.some(w => w.id === current.walletId && w.pinVersion === current.pinVersion && !w.activated && w.enabled && w.pinStatus === 'issued') ? current : undefined);
    } catch (e) {
      if (!controller.signal.aborted) { setReadError(e instanceof ApiClientError ? e.code : 'UNAVAILABLE'); setIssued(undefined); }
    }
  },[path]);
  useEffect(() => {
    void load();
    const refresh = () => { if (!document.hidden && !mutation.current) void load(); };
    const timer = window.setInterval(refresh, 60_000);
    const clear = () => { mutation.current?.abort(); setIssued(undefined); setActivationDraft(undefined); };
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('pagehide',clear);
    return () => {
      window.clearInterval(timer); document.removeEventListener('visibilitychange',refresh); window.removeEventListener('pagehide',clear);
      request.current?.abort(); mutation.current?.abort();
    };
  },[load]);
  async function run(action: string, body: object, walletId?: string, openWhatsApp = true) {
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
      if (walletId && (action === 'generate-pin' || action === 'regenerate-pin' || action === 'assign-imported')) {
        if (!response.pin || !/^\d{8}$/.test(response.pin) || !Number.isSafeInteger(response.pinVersion)) throw Error();
        setIssued({ walletId, pin: response.pin, pinVersion: response.pinVersion });
        if (action === 'assign-imported') {
          setIssued(undefined);
          const required = order?.imported?.items.reduce((sum, item) => sum + (item.walletRequired === false ? 0 : item.quantity), 0);
          if (openWhatsApp && order && required === order.wallets.length + 1) {
            const fresh = await adminRequest<OrderDetails>(path, { signal: controller.signal });
            const delivery = await adminRequest<{ pins: Disclosure[]; templates: { en: string; ar: string } }>(path + '/prepare-delivery', {
              method: 'POST', body: { version: fresh.version }, signal: controller.signal,
            });

            const template = delivery.templates[i18n.resolvedLanguage === 'ar' ? 'ar' : 'en'];
            const message = activationMessage(template, t('orders.officialActivation'), fresh.customer, delivery.pins);
            setActivationDraft({ message, version: fresh.version });
            const url = draftUrl('whatsapp', fresh, '', message);
            if (url) window.open(url, '_blank', 'noopener,noreferrer');
          }
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof ApiClientError && e.code === 'LEGACY_PIN_REQUIRED' ? 'legacyRequired' : e instanceof ApiClientError && e.status === 409 ? 'conflict' : e instanceof ApiClientError && e.status === 429 ? 'limited' : 'failed');
        setConfirmation(undefined); setIssued(undefined);
      }
    } finally {
      if (!controller.signal.aborted) await load();
      mutation.current = null;
      setPending(false);
    }
  }
  const canLink = !!order && (!order.imported || ['pending', 'confirmed', 'paid', 'processing', 'waiting_for_pickup'].includes(order.imported.status)) && !order.review?.pending && !closedDelivery(order.delivery) && order.wallets.length < (order.imported ? order.imported.items.reduce((sum, item) => sum + (item.walletRequired === false ? 0 : item.quantity), 0) : maxOrderWallets);
  useEffect(() => {
    if (canLink && hash === '#link-wallet') {
      linkSection.current?.scrollIntoView({ block: 'start' });
      linkSection.current?.focus({ preventScroll: true });
    }
  }, [canLink, hash]);
  if (!order || readError) return <AdminStatus error={readError} retry={() => void load()} />;
  const closed = !!order.imported || closedDelivery(order.delivery);
  const selected = choice?.version === order.version ? choice.delivery : order.delivery;
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage,{ dateStyle:'medium', timeStyle:'short' });
  function walletAction(action: string, wallet: Pick<LinkedWallet,'id'|'pinVersion'>, version: number, extra: object = {}, openWhatsApp = true) {
    void run(action,{ version, walletId:wallet.id, pinVersion:wallet.pinVersion, ...extra },wallet.id,openWhatsApp);
  }
  const draftWallet = issued && order.wallets.find(w => w.id === issued.walletId && w.pinVersion === issued.pinVersion && !w.activated && w.enabled && w.pinStatus === 'issued');
  return <>
    {activationDraft !== undefined && <Modal title={t('admin.prepareMessage')} close={() => setActivationDraft(undefined)}>
      <label className="field">{t('orders.activationMessage')}<textarea rows={12} maxLength={12000} value={activationDraft.message} onChange={event => setActivationDraft({ ...activationDraft, message: event.target.value })} /></label>
      <p>{t('orders.draftNotice')}</p>
      <button className="button button-primary" onClick={() => {
        const url = draftUrl('whatsapp', order, '', activationDraft.message);
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
      }}>{t('orders.whatsapp')}</button>
      <CopyButton value={activationDraft.message} label={t('admin.copyMessage')} />
    </Modal>}
    <div className="admin-page-heading"><div><Link className="admin-breadcrumb" to={fromActivation
      ? '/admin/activation?' + new URLSearchParams({ state: from.get('state') ?? '' }) : '/admin/orders'}>{t(fromActivation ? 'admin.activation' : 'admin.orders')}</Link>
      <h1><bdi>{order.reference}</bdi></h1></div><button className="button button-outline" disabled={pending} onClick={() => void load()}>{t('orders.refresh')}</button></div>
    {error && !edit && <p className="notice" role="alert">{t(`orders.${error}`)}</p>}
    {edit && <Modal title={t('orders.edit')} drawer busy={pending} close={() => { setEdit(undefined); setError(undefined); }}>
      <OrderForm initial={edit} locked={edit.wallets.some(w => w.pinStatus !== 'notIssued')} pending={pending} error={error === 'legacyRequired' ? undefined : error}
        save={({ customer, phone, email, notes }) => void run('',{ customer, phone, email, notes, version: edit.version })} />
    </Modal>}
    {order.review?.pending && <section className="admin-panel"><h2>{t('orders.reviewTitle')}</h2>
      <div className="admin-actions">
        <button className="button button-primary" disabled={pending} onClick={() => void run('review', { version: order.version, decision: 'approve' })}>{t('orders.approveOrder')}</button>
        <button className="button button-outline" disabled={pending} onClick={() => void run('review', { version: order.version, decision: 'dismiss' })}>{t('orders.dismissDuplicate')}</button>
      </div>
      {order.review.related.map(id => <p key={id}><Link to={'/admin/orders/' + id}>{t('orders.relatedOrder')} <bdi>{id}</bdi></Link></p>)}
    </section>}
    {order.imported && <section className="admin-panel"><h2>{t('orders.easyOrders')}</h2>
      <p>{t('orders.linked')}: {order.wallets.length} / {order.imported.items.reduce((sum, item) => sum + (item.walletRequired === false ? 0 : item.quantity), 0)}</p>
      <p>{t('orders.states.activated')}: {order.wallets.filter(wallet => wallet.activated).length} / {order.imported.items.reduce((sum, item) => sum + (item.walletRequired === false ? 0 : item.quantity), 0)}</p>
      <p>{t('orders.providerStatus')} <bdi>{order.imported.status}</bdi></p>
      <ul>{order.imported.items.map((item, index) => <li key={index}><bdi>{item.name}</bdi> <bdi>{item.variant}</bdi> &times; {item.quantity}</li>)}</ul>
    </section>}
    <div className="admin-order-grid">
      <section className="admin-panel">
        <div className="admin-page-heading"><h2>{t('orders.purchase')}</h2>
          {!closed && <button className="button button-outline" disabled={pending} onClick={() => { setError(undefined); setEdit(order); }}>{t('orders.edit')}</button>}
        </div><dl className="admin-details">
        <div><dt>{t('orders.reference')}</dt><dd><bdi>{order.reference}</bdi></dd></div>
        <div><dt>{t('orders.customer')}</dt><dd><bdi>{order.customer}</bdi></dd></div>
        <div><dt>{t('dashboard.fields.phone')}</dt><dd><bdi dir="ltr">{order.phone}</bdi></dd></div>
        {order.email && <div><dt>{t('orders.email')}</dt><dd><bdi>{order.email}</bdi></dd></div>}
        <div><dt>{t('admin.created')}</dt><dd>{date.format(new Date(order.createdAt))}</dd></div>
        <div><dt>{t('orders.updated')}</dt><dd>{date.format(new Date(order.updatedAt))}</dd></div>
      </dl></section>
    <section className="admin-panel"><div className="admin-page-heading"><h2>{t('orders.delivery')}</h2>
      <Status tone={statusTone(order.delivery)}>{t(`orders.deliveryStates.${order.delivery}`)}</Status></div>
      {order.notes && <dl className="admin-details"><div><dt>{t('orders.notes')}</dt><dd><bdi>{order.notes}</bdi></dd></div></dl>}
      {!closed && <>
        <div className="admin-filter"><label className="field">{t('orders.delivery')}<select value={selected} onChange={e => setChoice({version:order.version,delivery:e.target.value as Delivery})}>
          {deliveryStates.filter(s => order.delivery !== 'delivered' || s === 'delivered' || closedDelivery(s)).map(s =>
            <option key={s} value={s}>{t(`orders.deliveryStates.${s}`)}</option>)}</select></label>
        <button className="button button-outline" disabled={pending || selected === order.delivery} onClick={() => void run('',{ version:order.version,delivery:selected })}>{t('orders.updateDelivery')}</button></div>
        {order.delivery !== 'delivered' && order.wallets.length > 0 && <div className="admin-actions">
          <button className="button button-primary" disabled={pending} onClick={() => void run('', { version: order.version, delivery: 'delivered' })}>{t('orders.deliver')}</button>
        </div>}
      </>}
    </section>
    </div>
    {canLink && <div id="link-wallet" ref={linkSection} tabIndex={-1}><LinkWallet key={order.version} pending={pending} imported={!!order.imported} link={(wallet, credential, openWhatsApp) =>
      walletAction(order.imported ? 'assign-imported' : 'link',{ id:wallet.publicId,pinVersion:wallet.pinVersion },order.version, credential, openWhatsApp)} /></div>}
    <section className="admin-panel"><div className="admin-page-heading"><h2>{t('orders.linked')}</h2>
      {canLink && !order.imported && <Link className={order.wallets.length ? 'button button-outline' : 'button button-primary'} to="#link-wallet"
        onClick={() => { linkSection.current?.scrollIntoView({ block: 'start' }); linkSection.current?.focus({ preventScroll: true }); }}>{t('orders.link')}</Link>}
    </div>
      {!order.wallets.length && <p>{t('orders.noWallets')}</p>}
      {order.imported && <a className="text-link" target="_blank" rel="noopener noreferrer" href={draftUrl('whatsapp', order, '', '') ?? undefined}>{t('orders.contact')}</a>}
      {order.wallets.length > 0 && <details key={order.version}><summary>{t('admin.actions')}</summary><CombinedOrderMessage order={order} /></details>}
      {order.wallets.map(wallet => <article className="order-wallet" key={wallet.id}>
        <div className="admin-actions">
          <button className="admin-icon" type="button" aria-label={t('admin.previewQr')} title={t('admin.previewQr')} onClick={() => setPreview(wallet)}>
            <QrCode size={18} aria-hidden="true" /></button>
          <Link className="admin-record" to={'/admin/wallets/'+wallet.id}><bdi dir="ltr">{wallet.id}</bdi></Link>
          <Status tone={statusTone(wallet.state)}>{t(`orders.states.${wallet.state}`)}</Status>
        </div>
        {!wallet.enabled && wallet.activated && <span>{t('orders.states.disabled')}</span>}
        {wallet.sentChannel && <span>{t('orders.confirmedVia',{channel:t(`orders.channels.${wallet.sentChannel}`)})}</span>}
        {closed && wallet.activated && <p>{t('orders.support')}</p>}
        <div className="admin-actions">
          {wallet.state === 'awaitingPin' && <button className="button button-primary" disabled={pending} onClick={() => walletAction('generate-pin',wallet,order.version)}>{t('admin.issuePin')}</button>}
          {(wallet.state === 'issued' || (wallet.activated && wallet.enabled && order.delivery === 'delivered' && !wallet.sentChannel)) && <button className="button button-primary" disabled={pending}
            onClick={() => { setChannel('whatsapp'); setConfirmation({ action:'confirm-sent',wallet,version:order.version }); }}>{t('orders.confirmSent')}</button>}
          {!order.imported && (wallet.state === 'issued' || wallet.state === 'sent') && <details className="admin-menu">
            <summary>{t('admin.actions')}</summary>
            <div className="admin-menu-items"><button className="button button-outline" disabled={pending}
              onClick={() => setConfirmation({ action:'regenerate-pin',wallet,version:order.version })}>{t('admin.regeneratePin')}</button></div>
          </details>}
          {(order.imported ? ['canceled', 'refunded'].includes(order.imported.status) : closed) && !wallet.activated && <button className="button button-outline" disabled={pending}
            onClick={() => setConfirmation({ action:'release',wallet,version:order.version })}>{t('orders.release')}</button>}
        </div></article>)}
    </section>

    {preview && <Modal title={t('admin.previewQr')} close={() => setPreview(undefined)}>
      <QrPreview id={preview.id} lifecycle={preview.activated ? 'activated' : 'unactivated'} />
    </Modal>}
    {issued && draftWallet && <OrderMessage contact={order} issued={issued} pending={pending} close={() => setIssued(undefined)}
      confirm={via => walletAction('confirm-sent',draftWallet,order.version,{ channel:via })} />}
    {confirmation && <Modal title={t(confirmation.action === 'release' ? 'orders.release' : confirmation.action === 'confirm-sent' ? 'orders.confirmSent' : 'admin.regeneratePin')}
      close={() => setConfirmation(undefined)} busy={pending}><bdi dir="ltr">{confirmation.wallet.id}</bdi>
      <p>{t(confirmation.action === 'release' ? 'orders.recovered' : confirmation.action === 'regenerate-pin' ? 'admin.confirm.regeneratePin' : 'orders.confirmNotice')}</p>
      {confirmation.action === 'confirm-sent' && <label className="field">{t('orders.channel')}<select value={channel} onChange={e => setChannel(e.target.value as Channel)}>
        <option value="whatsapp">{t('orders.channels.whatsapp')}</option>{order.email && <option value="email">{t('orders.channels.email')}</option>}</select></label>}
      <button className="button button-primary" disabled={pending} onClick={() => walletAction(confirmation.action, confirmation.wallet, confirmation.version,
        confirmation.action === 'release' ? { recovered:true } : confirmation.action === 'regenerate-pin' ? { confirm:true } : { channel })}>
        {t(confirmation.action === 'release' ? 'orders.confirmRecovery' : 'admin.confirmAction')}</button></Modal>}
  </>;
}
