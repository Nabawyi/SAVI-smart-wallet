import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Channel, OrderContact } from '../../shared/orders';
import { normalizeContactEmail, normalizeProfilePhone } from '../../shared/profile';
import { CopyButton, Modal } from './ui';

export function draftUrl(channel: Channel, contact: Pick<OrderContact,'phone'|'email'>, subject: string, message: string) {
  if (channel === 'email') {
    const recipient = normalizeContactEmail(contact.email);
    return recipient ? 'mailto:' + encodeURIComponent(recipient).replace('%40','@') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(message) : null;
  }
  const number = normalizeProfilePhone(contact.phone);
  return number ? 'https://wa.me/' + number.slice(1) + '?text=' + encodeURIComponent(message) : null;
}
export type Disclosure = { walletId: string; pin: string; pinVersion: number };
export function activationMessage(template: string, fallback: string, customer: string, pins: Disclosure[]) {
  const codes = pins.length === 1 ? pins[0]!.pin : pins.map(item => 'QR / NFC: ' + item.walletId + '\n' + item.pin).join('\n\n');
  return (template || fallback).replace(/{{(customer|wallets|activation_code)}}/g, (_, field: string) => field === 'customer' ? customer : codes);
}
export function OrderMessage({ contact, issued, close, pending, confirm, error }: { contact: OrderContact; issued: Disclosure; close: () => void;
  pending: boolean; confirm: (channel: Channel) => void; error?: string }) {
  const { t, i18n } = useTranslation();
  const [lng,setLanguage] = useState(i18n.resolvedLanguage === 'ar' ? 'ar' : 'en');
  const [channel,setChannel] = useState<Channel>('whatsapp');
  const message = t('orders.message', { lng, customer: contact.customer, id: issued.walletId, pin: issued.pin });
  function open(via: Channel) {
    const url = draftUrl(via,contact,t('orders.subject',{ lng }),message);
    if (url) { setChannel(via); window.open(url,'_blank','noopener,noreferrer'); }
  }
  return <Modal title={t('admin.pinTitle')} close={close}>
    <bdi dir="ltr">{issued.walletId}</bdi><output className="admin-pin" dir="ltr">{issued.pin}</output>
    <p>{t('admin.pinOnce')}</p><CopyButton value={issued.pin} label={t('admin.copyPin')} />
    <label className="field">{t('admin.messageLanguage')}<select value={lng} onChange={e => setLanguage(e.target.value)}>
      <option value="ar" lang="ar">العربية</option><option value="en" lang="en">English</option></select></label>
    <p>{t('orders.draftNotice')}</p>
    <div className="admin-actions"><button className="button button-outline" onClick={() => open('whatsapp')}>{t('orders.whatsapp')}</button>
      {contact.email && <button className="button button-outline" onClick={() => open('email')}>{t('orders.sendEmail')}</button>}
      <CopyButton value={message} label={t('admin.copyMessage')} /></div>
    <label className="field">{t('orders.channel')}<select value={channel} onChange={e => setChannel(e.target.value as Channel)}>
      <option value="whatsapp">{t('orders.channels.whatsapp')}</option>{contact.email && <option value="email">{t('orders.channels.email')}</option>}</select></label>
    <button className="button button-primary" disabled={pending} onClick={() => confirm(channel)}>{t('orders.confirmSent')}</button>
    {error && <p role="alert">{error}</p>}
  </Modal>;
}
