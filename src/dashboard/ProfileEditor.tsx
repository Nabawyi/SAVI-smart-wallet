import parsePhoneNumber, { getCountries, getCountryCallingCode, type CountryCode } from 'libphonenumber-js/max';
import { Mail, Phone, Globe2 } from 'lucide-react';
import { BrandIcon } from '../components/BrandIcon';
import { firstWalletPage, useWalletPicker, WalletPicker } from './WalletPicker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useBlocker, useSearchParams } from 'react-router';
import {
  normalizeContactEmail, normalizeProfilePhone, normalizeProfileText, normalizeProfileUrl, normalizeSocialUrl,
  platforms, profileLimits,
} from '../../shared/profile';
import type { PersonalProfile, ProfileSection, ProfileView, RecoveryProfile, SocialLink } from '../../shared/profile';
import { ApiClientError, myProfile, updateProfile } from '../auth/apiClient';
import { usePageTitle } from '../components/PagePanel';
import { DashboardStatus, useDashboardResource } from './resource';

type TextField = Exclude<keyof PersonalProfile | keyof RecoveryProfile, 'socialLinks'>;
type ValidationError = 'phone' | 'email' | 'url' | 'text' | 'name' | 'linkLabel' | 'social' | 'recoveryContact';
type Draft = PersonalProfile & RecoveryProfile;
const textFields = {
  personal: ['fullName', 'professionalTitle', 'bio', 'phone', 'whatsapp', 'publicEmail', 'website'],
  recovery: ['recoveryPhone', 'recoveryWhatsapp', 'rewardMessage'],
} as const satisfies Record<ProfileSection, readonly TextField[]>;
const phones = new Set<TextField>(['phone', 'whatsapp', 'recoveryPhone', 'recoveryWhatsapp']);
const multiline = new Set<TextField>(['bio', 'rewardMessage']);
const autocomplete: Partial<Record<TextField, string>> = { fullName: 'name', professionalTitle: 'organization-title',
  phone: 'tel', publicEmail: 'email', website: 'url' };

const countryCodes = getCountries();
type Countries = Partial<Record<TextField, CountryCode>>;

function phoneCountries(data: ProfileView): Countries {
  const fields = { ...data.personal, ...data.recovery };
  return Object.fromEntries([...phones].map((field) => [field, parsePhoneNumber(fields[field])?.country || 'EG']));
}

function draftFromProfile(data: ProfileView): Draft {
  const draft = { ...data.personal, ...data.recovery };
  for (const field of phones) {
    const number = parsePhoneNumber(draft[field]);
    if (number?.country) draft[field] = number.formatNational();
  }
  return draft;
}

function CountryPicker({ country, field, change }: {
  country: CountryCode; field: TextField; change: (value: CountryCode) => void;
}) {
  const { t, i18n } = useTranslation();
  const options = useMemo(() => {
    const names = new Intl.DisplayNames([i18n.resolvedLanguage || 'en'], { type: 'region' });
    return countryCodes.map((code) => <option key={code} value={code}>{names.of(code)} (+{getCountryCallingCode(code)})</option>);
  }, [i18n.resolvedLanguage]);
  return <div className="calling-code" dir="ltr">
    <span aria-hidden="true">{country === 'EG' ? <img src="/eg.svg" width="22" height="16" alt="" /> :
      String.fromCodePoint(...Array.from(country, (c) => c.charCodeAt(0) + 127397))} +{getCountryCallingCode(country)} ▾</span>
    <select aria-label={t('ux.country', { field: t(`dashboard.fields.${field}`) })} value={country}
      onChange={(event) => change(event.target.value as CountryCode)}>{options}</select>
  </div>;
}

export function Field({ field, value, error, change, country = 'EG', setCountry }: {
  field: TextField; value: string; error?: ValidationError; change: (value: string) => void;
  country?: CountryCode; setCountry: (country: CountryCode) => void;
}) {
  const { t } = useTranslation();
  const isPhone = phones.has(field);
  const isUrl = field === 'website';
  const isEmail = field === 'publicEmail';
  const Icon = isPhone ? Phone : isEmail ? Mail : isUrl ? Globe2 : undefined;
  function displayInternationalNumber() {
    if (!isPhone || !/^(?:\+|00|٠٠|۰۰)/u.test(value.trim())) return;
    const canonical = normalizeProfilePhone(value, country);
    const parsed = canonical && parsePhoneNumber(canonical);
    if (parsed && parsed.country) {
      setCountry(parsed.country);
      change(parsed.formatNational());
    }
  }
  const attrs = {
    id: field, value, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(event.target.value),
    maxLength: profileLimits[field], 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${field}-error` : undefined,
    autoComplete: autocomplete[field] ?? 'off',
  };
  return <div className="field">
    <label htmlFor={field}>
      {field.toLowerCase().includes('whatsapp') ? <BrandIcon platform="whatsapp" /> : Icon && <Icon size={16} aria-hidden="true" />}
      {' '}{t(`dashboard.fields.${field}`)}
    </label>
    <div className={isPhone ? 'phone-input' : undefined}>
    {isPhone && <CountryPicker country={country} field={field} change={setCountry} />}
    {multiline.has(field) ? <textarea {...attrs} rows={3} dir="auto" />
      : <input {...attrs} onBlur={displayInternationalNumber} type={isPhone ? 'tel' : isEmail ? 'email' : isUrl ? 'url' : 'text'}
        dir={isPhone || isUrl || isEmail ? 'ltr' : 'auto'} placeholder={isPhone && country === 'EG' ? '010 1234 5678' : undefined} required={field === 'fullName'} />}</div>
    {error && <small id={`${field}-error`} className="field-error">{t(`dashboard.validation.${error}`)}</small>}
  </div>;
}

function LinksEditor({ links, errors, change }: {
  links: SocialLink[]; errors: Record<string, ValidationError>; change: (links: SocialLink[]) => void;
}) {
  const { t } = useTranslation();
  function set(index: number, entry: Partial<SocialLink>) {
    change(links.map((link, position) => position === index ? { ...link, ...entry } : link));
  }
  function move(index: number, direction: number) {
    const next = [...links];
    const [link] = next.splice(index, 1);
    next.splice(index + direction, 0, link!);
    change(next);
  }
  return <div className="profile-links-editor">
    <h2>{t('dashboard.fields.socialLinks')}</h2>
    <p>{t('dashboard.socialHint')}</p>
    <div className="platform-picker">{platforms.map((platform) => {
      const active = links.some((link) => link.platform === platform);
      return <button key={platform} type="button" className="button button-outline" aria-pressed={active}
        disabled={platform !== 'custom' && active || links.length >= profileLimits.socialLinks}
        onClick={() => change([...links, { platform, label: platform === 'custom' ? '' : t(`dashboard.platforms.${platform}`), url: '' }])}>
        <BrandIcon platform={platform} /> {t(`dashboard.platforms.${platform}`)}
      </button>;
    })}</div>
    {links.map((link, index) => <fieldset className="customer-card profile-link" key={index}>
      <legend><BrandIcon platform={link.platform} /> {t(`dashboard.platforms.${link.platform}`)}</legend>
      <label className="field">{t('dashboard.linkLabel')}
        <input value={link.label} dir="auto" maxLength={profileLimits.label} onChange={(event) => set(index, { label: event.target.value })}
          aria-invalid={Boolean(errors[`label-${index}`])} aria-describedby={errors[`label-${index}`] ? `link-label-error-${index}` : undefined} />
        {errors[`label-${index}`] && <small id={`link-label-error-${index}`} className="field-error">{t('dashboard.validation.linkLabel')}</small>}
      </label>
      <label className="field">{t('dashboard.linkUrl')}
        <input type="text" inputMode="url" placeholder={link.platform === 'custom' ? 'https://example.com' :
          normalizeSocialUrl('example', link.platform) || '@example'} dir="ltr" value={link.url} maxLength={profileLimits.url} onChange={(event) => set(index, { url: event.target.value })}
          aria-invalid={Boolean(errors[`url-${index}`])} aria-describedby={errors[`url-${index}`] ? `link-url-error-${index}` : undefined} />
        {errors[`url-${index}`] && <small id={`link-url-error-${index}`} className="field-error">{t('dashboard.validation.social')}</small>}
      </label>
      <div className="customer-actions">
        <button type="button" className="button button-outline" disabled={index === 0} onClick={() => move(index, -1)}>{t('dashboard.moveUp')}</button>
        <button type="button" className="button button-outline" disabled={index === links.length - 1} onClick={() => move(index, 1)}>{t('dashboard.moveDown')}</button>
        <button type="button" className="button button-outline" onClick={() => change(links.filter((_, position) => position !== index))}>{t('dashboard.removeLink')}</button>
      </div>
    </fieldset>)}
  </div>;
}

function validateDraft(draft: Draft, section: ProfileSection, countries: Countries) {
  const errors: Record<string, ValidationError> = {};
  const clean = { ...draft };
  for (const field of textFields[section]) {
    const value = draft[field];
    if (phones.has(field)) {
      const phone = normalizeProfilePhone(value, countries[field]);
      if (phone === null) errors[field] = 'phone';
      else clean[field] = phone;
      continue;
    }
    const text = field === 'publicEmail' ? normalizeContactEmail(value) : field === 'website' ? normalizeProfileUrl(value)
      : normalizeProfileText(value, profileLimits[field], multiline.has(field));
    if (text === null) errors[field] = field === 'publicEmail' ? 'email' : field === 'website' ? 'url' : 'text';
    else if (field === 'fullName' && !text) errors[field] = 'name';
    else clean[field] = text;
  }
  if (section === 'personal') {
    clean.socialLinks = draft.socialLinks.flatMap((link, index) => {
      const label = normalizeProfileText(link.label, profileLimits.label);
      const url = normalizeSocialUrl(link.url, link.platform);
      if (label === '' && url === '') return [];
      if (!label) errors[`label-${index}`] = 'linkLabel';
      if (!url) errors[`url-${index}`] = 'social';
      return label && url ? [{ ...link, label, url }] : [];
    });
  }
  return { clean, errors };
}

export function PersonalEditorPage() {
  return <ProfileEditorPage section="personal" />;
}

export function RecoveryEditorPage() {
  return <ProfileEditorPage section="recovery" />;
}

function ProfileEditorPage({ section }: { section: ProfileSection }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const target = params.get('wallet');
  const load = useCallback(async (signal: AbortSignal) => {
    const [profile, page] = await Promise.all([myProfile(signal), firstWalletPage(signal, target)]);
    return { ...profile, page };
  }, [target]);
  const { data, error, retry } = useDashboardResource(load);
  const heading = t(`dashboard.${section}`);
  usePageTitle(heading);
  return <>
    <header><h1>{heading}</h1></header>
    {!data ? <DashboardStatus error={error} retry={retry} /> : !data.eligible
      ? <div className="notice"><p>{t('dashboard.ineligible')}</p>
        <Link className="text-link" to="/dashboard/wallets#activate-another">{t('wallets.add')}</Link></div>
      : <ProfileEditor key={section} section={section} data={data} reload={retry} />}
  </>;
}

function ProfileEditor({ data, section, reload }: { data: ProfileView & { page: Awaited<ReturnType<typeof firstWalletPage>> }; section: ProfileSection; reload: () => void }) {
  const { t } = useTranslation();
  const mode = section === 'personal' ? 'personal' : 'lost';
  const picker = useWalletPicker(data.page, false, mode);
  const wallet = picker.selected;
  const publish = wallet?.isEnabled && wallet.mode === mode;
  const [preview, setPreview] = useState('');
  const [saved, setSaved] = useState<ProfileView>(data);
  const baseline = useMemo(() => draftFromProfile(saved), [saved]);
  const baseCountries = useMemo(() => phoneCountries(saved), [saved]);
  const [countries, setCountries] = useState<Countries>(baseCountries);
  const [draft, setDraft] = useState<Draft>(baseline);
  const [errors, setErrors] = useState<Record<string, ValidationError>>({});
  const [feedback, setFeedback] = useState<'saved' | 'conflict' | 'limited' | 'invalid' | 'ineligible' | 'saveError'>();
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline)
    || textFields[section].some((field) => phones.has(field) && draft[field] && countries[field] !== baseCountries[field]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => (dirty || saving) && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (blocker.state === 'blocked') stay.current?.focus();
  }, [blocker.state]);
  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saving]);

  function edit(changes: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...changes }));
    setPreview('');
    setErrors({});
    setFeedback(undefined);
  }

  function copyContact(source: 'phone' | 'whatsapp', target: 'recoveryPhone' | 'recoveryWhatsapp') {
    setCountries((old) => ({ ...old, [target]: baseCountries[source] }));
    edit({ [target]: baseline[source] });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || (!dirty && !(publish && !wallet.profilePublished))) return;
    const { clean, errors } = validateDraft(draft, section, countries);
    if (publish && section === 'recovery' && !clean.recoveryPhone && !clean.recoveryWhatsapp) errors.recoveryPhone = 'recoveryContact';
    setErrors(errors);
    if (Object.keys(errors).length) {
      setFeedback('invalid');
      const form = event.currentTarget;
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const { recoveryPhone, recoveryWhatsapp, rewardMessage, ...personal } = clean;
    const body = section === 'personal' ? personal : { recoveryPhone, recoveryWhatsapp, rewardMessage };
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    setFeedback(undefined);
    try {
      const updated = await updateProfile(section, { ...body, version: saved.versions[section],
        ...(publish && { publication: { walletId: wallet.publicId, modeVersion: wallet.modeVersion } }) }, controller.signal);
      if (controller.signal.aborted) return;
      if (publish && (updated.publishedWallet?.publicId !== wallet.publicId || !updated.publishedWallet.profilePublished)) {
        setFeedback('saveError'); return;
      }
      if (updated.publishedWallet) {
        picker.update(updated.publishedWallet);
        setPreview(updated.publishedWallet.publicId);
      }
      setSaved(updated);
      setDraft(draftFromProfile(updated));
      setCountries(phoneCountries(updated));
      setFeedback('saved');
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = error instanceof ApiClientError ? error.code : '';
      setFeedback(code === 'CONFLICT' ? 'conflict' : code === 'RATE_LIMITED' ? 'limited'
        : code === 'PROFILE_INELIGIBLE' ? 'ineligible' : code === 'BAD_REQUEST' ? 'invalid' : 'saveError');
    } finally {
      if (!controller.signal.aborted) setSaving(false);
      if (pending.current === controller) pending.current = null;
    }
  }

  return <>
    <form className="customer-card" onSubmit={(event) => void save(event)} noValidate aria-busy={saving}>
      <fieldset className="form-fields" disabled={saving}>
        <div className="customer-actions">
          <Link className="text-link" to={'/dashboard/' + (section === 'personal' ? 'recovery' : 'profile') + (wallet ? '?wallet=' + wallet.publicId : '')}>
            {t(section === 'personal' ? 'dashboard.recovery' : 'dashboard.editPersonal')}</Link>
          <Link className="text-link" to="/dashboard/preview">{t('dashboard.preview')}</Link>
        </div>
        <p className="small-copy">{t(section === 'personal' ? 'dashboard.contactHint' : 'ux.recoveryHint')}</p>
        {section === 'recovery' && (saved.personal.phone || saved.personal.whatsapp) && <div className="customer-actions">
          {saved.personal.phone && <button className="button button-outline" type="button"
            onClick={() => copyContact('phone', 'recoveryPhone')}>{t('dashboard.copyPhone')}</button>}
          {saved.personal.whatsapp && <button className="button button-outline" type="button"
            onClick={() => copyContact('whatsapp', 'recoveryWhatsapp')}>{t('dashboard.copyWhatsapp')}</button>}
        </div>}
        {textFields[section].map((field) => <Field key={field} field={field} value={draft[field]}
          country={countries[field]} setCountry={(country) => { setCountries((old) => ({ ...old, [field]: country })); edit({}); }}
          error={errors[field]} change={(value) => edit({ [field]: value })} />)}
        <button className="text-link" type="button" disabled={!(section === 'personal' ? draft.phone : draft.recoveryPhone)}
          onClick={() => {
            const source = section === 'personal' ? 'phone' : 'recoveryPhone';
            const dest = section === 'personal' ? 'whatsapp' : 'recoveryWhatsapp';
            setCountries((old) => ({ ...old, [dest]: old[source] }));
            edit({ [dest]: draft[source] });
          }}>{t('ux.samePhone')}</button>
        {section === 'personal' && <LinksEditor links={draft.socialLinks} errors={errors} change={(socialLinks) => edit({ socialLinks })} />}
        <WalletPicker picker={{ ...picker, setChoice: (id) => { picker.setChoice(id); setPreview(''); setFeedback(undefined); } }} />
        <p className="small-copy">{t('ux.shared')}
          {picker.wallets.map((item, index) => item.isEnabled && item.mode === mode && item.profilePublished && item.publicId !== wallet?.publicId
            ? <span key={item.publicId}> · {t('ux.walletNumber', { number: index + 1 })}</span> : null)}
        </p>
        <div className="publication-action">
          <p>{t(publish ? 'ux.disclosure' : wallet ? 'ux.saveOnly' : 'ux.chooseToPublish')}</p>
          <button className="button button-primary" type="submit" disabled={!dirty && !(publish && !wallet.profilePublished)}>
            {t(saving ? 'dashboard.saving' : publish ? 'ux.publish' : 'dashboard.save')}</button>
          {dirty && <span>{t('dashboard.unsaved')}</span>}
        </div>
      </fieldset>
      {feedback && <p className="notice" role={feedback === 'saved' ? 'status' : 'alert'}>{t(feedback === 'saved' && preview ? 'ux.published' : `dashboard.${feedback}`)}</p>}
      {preview && feedback === 'saved' && <Link to={'/c/' + preview} className="button button-outline">{t('activation.viewCard')}</Link>}
      {(feedback === 'conflict' || feedback === 'saveError') && <button className="button button-outline" type="button" onClick={reload}>{t('dashboard.reload')}</button>}
    </form>
    {blocker.state === 'blocked' && <div className="notice" role="alert">
      <p>{t('dashboard.leavePrompt')}</p>
      <div className="customer-actions">
        <button ref={stay} type="button" className="button button-primary" onClick={() => blocker.reset()}>{t('dashboard.stay')}</button>
        <button type="button" className="button button-outline" onClick={() => blocker.proceed()}>{t('dashboard.leave')}</button>
      </div>
    </div>}
  </>;
}
