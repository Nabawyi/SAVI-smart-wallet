import { useState } from 'react';
import parsePhoneNumber, { type CountryCode } from 'libphonenumber-js/max';
import { useTranslation } from 'react-i18next';
import type { OrderContact } from '../../shared/orders';
import { normalizeProfilePhone, normalizeContactEmail, normalizeProfileText } from '../../shared/profile';
import { Field } from '../dashboard/ProfileEditor';

export function OrderForm({ initial, locked, pending, save, cancel }: { initial?: OrderContact; locked?: boolean; pending: boolean;
  save: (contact: OrderContact) => void; cancel: () => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<OrderContact>(initial ? { ...initial, phone: parsePhoneNumber(initial.phone)?.formatNational() ?? initial.phone } :
    { reference: '', customer: '', phone: '', email: '', notes: '' });
  const [country, setCountry] = useState<CountryCode>(() => initial && parsePhoneNumber(initial.phone)?.country || 'EG');
  const [invalid, setInvalid] = useState(false);
  function change(key: keyof OrderContact, value: string) { setDraft(old => ({ ...old, [key]: value })); }
  const phone = normalizeProfilePhone(draft.phone, country);
  const email = normalizeContactEmail(draft.email);
  return <form className="admin-panel" autoComplete="off" onSubmit={e => {
    e.preventDefault();
    if (!phone || email === null || !normalizeProfileText(draft.customer,80) || !normalizeProfileText(draft.reference,64)
      || normalizeProfileText(draft.notes,500,true) === null) { setInvalid(true); return; }
    save({ ...draft, phone, email });
  }}>
    <h2>{t(initial ? 'orders.edit' : 'orders.create')}</h2>
    <label className="field">{t('orders.reference')}<input dir="auto" value={draft.reference} disabled={!!initial} required maxLength={64} onChange={e => change('reference', e.target.value)} /></label>
    <fieldset className="form-fields" disabled={locked}>
      <label className="field">{t('orders.customer')}<input dir="auto" value={draft.customer} required maxLength={80} onChange={e => change('customer',e.target.value)} /></label>
      <Field field="phone" value={draft.phone} error={invalid && !phone ? 'phone' : undefined} country={country} setCountry={setCountry} change={value => change('phone',value)} />
      <label className="field">{t('orders.email')}<input type="email" dir="ltr" maxLength={254} value={draft.email} onChange={e => change('email', e.target.value)} /></label>
    </fieldset>
    <label className="field">{t('orders.notes')}<textarea dir="auto" value={draft.notes} maxLength={500} onChange={e => change('notes',e.target.value)} /></label>
    {invalid && <p role="alert">{t('orders.invalid')}</p>}
    <div className="admin-actions"><button className="button button-primary" disabled={pending}>{t('dashboard.save')}</button>
      <button type="button" className="button button-outline" onClick={cancel}>{t('admin.close')}</button></div>
  </form>;
}
