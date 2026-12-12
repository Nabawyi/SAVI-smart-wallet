import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderDetails } from '../../shared/orders';
import { adminRequest } from '../auth/apiClient';
import { CopyButton, Modal } from './ui';
import { activationMessage, draftUrl, type Disclosure } from './OrderMessage';

export function CombinedOrderMessage({ order }: { order: OrderDetails }) {
  const { t, i18n } = useTranslation();
  const [singleCode, setSingleCode] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => {
    function clear() { operation.current?.abort(); setMessage(undefined); setSingleCode(undefined); }
    window.addEventListener('pagehide', clear);
    return () => { operation.current?.abort(); window.removeEventListener('pagehide', clear); };
  }, []);
  async function prepare() {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true); setFailed(false);
    try {
      const data = await adminRequest<{ pins: Disclosure[]; templates: { en: string; ar: string } }>('/api/admin/orders/' + order.id + '/prepare-delivery', {
        method: 'POST', body: { version: order.version }, signal: controller.signal,
      });
      if (!controller.signal.aborted) {

        setSingleCode(data.pins.length === 1 ? data.pins[0]?.pin : undefined);
        const template = data.templates[i18n.resolvedLanguage === 'ar' ? 'ar' : 'en'];
        setMessage(activationMessage(template, t('orders.officialActivation'), order.customer, data.pins));
      }
    } catch { if (!controller.signal.aborted) setFailed(true); }
    finally { operation.current = null; setPending(false); }
  }
  const required = order.imported?.items.reduce((sum, item) => sum + (item.walletRequired === false ? 0 : item.quantity), 0) ?? order.wallets.length;
  return <>
    <button className="button button-outline" disabled={pending || !required || order.wallets.length !== required ||
      order.wallets.some(wallet => wallet.activated || !wallet.enabled || wallet.pinStatus !== 'issued')}
      onClick={() => void prepare()}>{t(order.wallets.some(wallet => wallet.sentChannel) ? 'orders.resend' : 'orders.sendCode')}</button>
    {failed && <p role="alert">{t('orders.failed')}</p>}
    {message !== undefined && <Modal title={t('admin.prepareMessage')} close={() => { setMessage(undefined); setSingleCode(undefined); }}>
      <label className="field">{t('orders.activationMessage')}<textarea rows={14} maxLength={12000}
        value={message} onChange={event => setMessage(event.target.value)} /></label>
      <p>{t('orders.draftNotice')}</p>
      <div className="admin-actions"><button className="button button-primary" onClick={() => {
        const url = draftUrl('whatsapp', order, '', message);
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
      }}>{t('orders.whatsapp')}</button>
      {singleCode && <CopyButton value={singleCode} label={t('admin.copyPin')} />}
      <CopyButton value={message} label={t('admin.copyMessage')} /></div>
    </Modal>}
  </>;
}
