import parsePhoneNumber, { getCountries, getCountryCallingCode, type CountryCode } from 'libphonenumber-js/max';
import { ArrowDown, ArrowUp, ChevronRight, ExternalLink, Globe2, LockKeyhole, Mail, Phone, Plus, Trash2 } from 'lucide-react';
import { BrandIcon } from '../components/BrandIcon';
import { firstWalletPage, useWalletPicker, WalletPicker } from './WalletPicker';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useBlocker, useLocation, useParams, useSearchParams } from 'react-router';
import {
  normalizeContactEmail, normalizeProfilePhone, normalizeProfileText, normalizeProfileUrl, normalizeSocialUrl,
  platforms, profileLimits, addedDuplicateSocialLinks, personalContactFields, recoveryContactFields, profileReadiness,
} from '../../shared/profile';
import type { PersonalProfile, ProfileSection, ProfileView, RecoveryProfile, SocialLink } from '../../shared/profile';
import { ApiClientError, updateProfile } from '../auth/apiClient';
import { usePageTitle } from '../components/PagePanel';
import { DashboardStatus, useCustomerProfile } from './resource';
import { WalletModeControl } from './WalletModeControl';

type TextField = Exclude<keyof PersonalProfile | keyof RecoveryProfile, 'socialLinks' | 'hiddenPersonalContacts' | 'hiddenRecoveryContacts'>;
type ValidationError = 'phone' | 'email' | 'url' | 'text' | 'name' | 'linkLabel' | 'social' | 'duplicateSocial' | 'recoveryContact';
type Draft = PersonalProfile & RecoveryProfile;
const textFields = {
  personal: ['fullName', 'professionalTitle', 'bio', 'phone', 'whatsapp', 'publicEmail', 'website'],
  recovery: ['recoveryPhone', 'recoveryWhatsapp', 'rewardMessage'],
} as const satisfies Record<ProfileSection, readonly TextField[]>;
const phones = new Set<TextField>(['phone', 'whatsapp', 'recoveryPhone', 'recoveryWhatsapp']);
const multiline = new Set<TextField>(['bio', 'rewardMessage']);
const autocomplete: Partial<Record<TextField, string>> = { fullName: 'name', professionalTitle: 'organization-title',
  phone: 'tel', publicEmail: 'email', website: 'url' };
const panels = {
  identity: 'approved.identity', contact: 'approved.contactMethods', social: 'approved.social',
  visibility: 'ux.visibility', message: 'ux.finderMessage',
} as const;
type Panel = keyof typeof panels;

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
  const [choice, setChoice] = useState<SocialLink['platform'] | ''>('');
  const available = platforms.filter((platform) => platform === 'custom' || !links.some((link) => link.platform === platform));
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
    <p>{t('dashboard.socialHint')}</p>
    {links.length < profileLimits.socialLinks && <div className="platform-picker">
      <label className="field">{t('approved.platform')}
        <select value={choice} onChange={(event) => setChoice(event.target.value as typeof choice)}>
          <option value="">{t('approved.choosePlatform')}</option>
          {available.map((platform) => <option key={platform} value={platform}>{t(`dashboard.platforms.${platform}`)}</option>)}
        </select>
      </label>
      <button type="button" className="button button-outline" disabled={!choice}
        onClick={() => {
          if (!choice) return;
          change([...links, { platform: choice, label: choice === 'custom' ? '' : t(`dashboard.platforms.${choice}`), url: '' }]);
          setChoice('');
          requestAnimationFrame(() => document.getElementById(`social-url-${links.length}`)?.focus());
        }}>
        {choice ? <BrandIcon platform={choice} /> : <Plus size={18} aria-hidden="true" />} {t('approved.addSocial')}
      </button>
    </div>}
    {links.map((link, index) => {
      const href = normalizeSocialUrl(link.url, link.platform);
      const isNumber = link.platform === 'whatsapp';
      const isCustom = link.platform === 'custom';
      const placeholder = isNumber ? '+20 10 1234 5678' : isCustom ? 'https://example.com' : '@example';
      const urlError = errors[`url-${index}`];
      return <fieldset className="profile-link" key={index}>
        <legend><BrandIcon platform={link.platform} /> {t(`dashboard.platforms.${link.platform}`)}</legend>
        <label className="field">{t(isNumber ? 'approved.whatsappDestination' : isCustom ? 'approved.profileUrl' : 'dashboard.linkUrl')}
          <input id={`social-url-${index}`} type="text" inputMode={isNumber ? 'tel' : isCustom ? 'url' : 'text'}
            autoCapitalize="none" spellCheck={false} placeholder={placeholder} dir="ltr" value={link.url} maxLength={profileLimits.url}
            onChange={(event) => set(index, { url: event.target.value })}
            aria-invalid={Boolean(urlError)} aria-describedby={urlError ? `link-url-error-${index}` : undefined} />
          {urlError && <small id={`link-url-error-${index}`} className="field-error">
            {t(urlError !== 'social' ? `dashboard.validation.${urlError}` :
              isNumber ? 'approved.invalidWhatsApp' : isCustom ? 'dashboard.validation.url' : 'dashboard.validation.social')}
          </small>}
        </label>
        <label className="visibility-choice">
          <input type="checkbox" checked={link.visible !== false} onChange={(event) => set(index, { visible: event.target.checked })} />
          {t('approved.showSocial', { platform: t(`dashboard.platforms.${link.platform}`) })}
        </label>
        <label className="field">{t('dashboard.linkLabel')}
          <input value={link.label} dir="auto" maxLength={profileLimits.label} onChange={(event) => set(index, { label: event.target.value })}
            aria-invalid={Boolean(errors[`label-${index}`])} aria-describedby={errors[`label-${index}`] ? `link-label-error-${index}` : undefined} />
          {errors[`label-${index}`] && <small id={`link-label-error-${index}`} className="field-error">{t('dashboard.validation.linkLabel')}</small>}
        </label>
        <div className="customer-actions">
          {href && <a className="text-link" href={href} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />{t('dashboard.testLink')}</a>}
          <button type="button" className="button button-outline icon-control" aria-label={t('dashboard.moveUp')} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={18} aria-hidden="true" /></button>
          <button type="button" className="button button-outline icon-control" aria-label={t('dashboard.moveDown')} disabled={index === links.length - 1} onClick={() => move(index, 1)}><ArrowDown size={18} aria-hidden="true" /></button>
          <button type="button" className="button button-outline icon-control" aria-label={t('dashboard.removeLink')}
            onClick={() => change(links.filter((_, position) => position !== index))}><Trash2 size={18} aria-hidden="true" /></button>
        </div>
      </fieldset>;
    })}
  </div>;
}

function validateDraft(draft: Draft, section: ProfileSection, countries: Countries, baseline: Draft) {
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
    const entries = draft.socialLinks.flatMap((link, index) => {
      const label = normalizeProfileText(link.label, profileLimits.label);
      const url = normalizeSocialUrl(link.url, link.platform);
      if (label === '' && url === '') return [];
      if (!label) errors[`label-${index}`] = 'linkLabel';
      if (!url) errors[`url-${index}`] = 'social';
      return label && url ? [{ link: { ...link, label, url }, index }] : [];
    });
    clean.socialLinks = entries.map(({ link }) => link);
    for (const index of addedDuplicateSocialLinks(clean.socialLinks, baseline.socialLinks)) {
      errors[`url-${entries[index]!.index}`] = 'duplicateSocial';
    }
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
  const { panel } = useParams();
  const { search } = useLocation();
  const allowed = section === 'personal' ? ['identity', 'contact', 'social', 'visibility'] : ['contact', 'message'];
  if (!panel || !allowed.includes(panel)) return <Navigate replace to={'/dashboard/' + (section === 'personal' ? 'profile' : 'recovery') + search} />;
  return <FocusedEditor section={section} panel={panel as Panel} />;
}

function FocusedEditor({ section, panel }: { section: ProfileSection; panel: Panel }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const { data, error, retry } = useCustomerProfile();
  const heading = t(panel === 'contact' && section === 'personal' ? 'ux.contacts' : panels[panel]);
  const back = section === 'personal' ? 'profile' : 'recovery';
  const search = params.toString();
  usePageTitle(heading);
  return <div className="customer-journey focused-editor">
    <Link className="text-link customer-back" to={'/dashboard/' + back + (search ? '?' + search : '')}>
      <ChevronRight className="back-chevron" size={18} aria-hidden="true" />{t(`dashboard.${section}`)}
    </Link>
    <header><h1>{heading}</h1></header>
    {!data ? <DashboardStatus error={error} retry={retry} /> : !data.eligible
      ? <div className="notice"><p>{t('dashboard.ineligible')}</p>
        <Link className="text-link" to="/dashboard/wallets#activate-another">{t('wallets.add')}</Link></div>
      : section === 'personal' && panel !== 'identity' && !data.personal.fullName
        ? <section className="customer-card"><p>{t('approved.nameFirst')}</p>
          <Link className="button button-primary" to={'/dashboard/profile/identity' + (search ? '?' + search : '')}>{t('approved.identity')}</Link>
        </section>
        : <ProfileEditor key={section + panel} section={section} panel={panel} data={data} reload={retry} />}
  </div>;
}

function ProfileEditor({ data, section, panel, reload }: { data: ProfileView & { page: Awaited<ReturnType<typeof firstWalletPage>> }; section: ProfileSection; panel: Panel; reload: () => void }) {
  const { t } = useTranslation();
  const mode = section === 'personal' ? 'personal' : 'lost';
  const picker = useWalletPicker(data.page, true, mode);
  const wallet = picker.selected;
  const [preview, setPreview] = useState('');
  const [saved, setSaved] = useState<ProfileView>(data);
  const baseline = useMemo(() => draftFromProfile(saved), [saved]);
  const baseCountries = useMemo(() => phoneCountries(saved), [saved]);
  const [countries, setCountries] = useState<Countries>(baseCountries);
  const [draft, setDraft] = useState<Draft>(baseline);
  const publish = wallet?.isEnabled && wallet.mode === mode
    && (section === 'personal' || profileReadiness(draft, draft).recovery);
  const [errors, setErrors] = useState<Record<string, ValidationError>>({});
  const [feedback, setFeedback] = useState<'saved' | 'conflict' | 'limited' | 'invalid' | 'ineligible' | 'saveError'>();
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController>(null);
  const leaveDialog = useRef<HTMLDialogElement>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline)
    || textFields[section].some((field) => phones.has(field) && draft[field] && countries[field] !== baseCountries[field]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => (dirty || saving)
    && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    const dialog = leaveDialog.current;
    if (!dialog) return;
    dialog.showModal();
    stay.current?.focus();
    return () => dialog.close();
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
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const publishNow = publish && submitter?.getAttribute('value') !== 'private';
    if (pending.current || (!dirty && !(publishNow && !wallet.profilePublished))) return;
    const { clean, errors } = validateDraft(draft, section, countries, baseline);
    if (publishNow && section === 'recovery' && !profileReadiness(clean, clean).recovery) errors.recoveryPhone = 'recoveryContact';
    setErrors(errors);
    if (Object.keys(errors).length) {
      setFeedback('invalid');
      const form = event.currentTarget;
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const { recoveryPhone, recoveryWhatsapp, rewardMessage, hiddenRecoveryContacts, ...personal } = clean;
    const body = section === 'personal' ? personal : { recoveryPhone, recoveryWhatsapp, rewardMessage, hiddenRecoveryContacts };
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    setFeedback(undefined);
    try {
      const updated = await updateProfile(section, { ...body, version: saved.versions[section],
        ...(publishNow && { publication: { walletId: wallet.publicId, modeVersion: wallet.modeVersion } }) }, controller.signal);
      if (controller.signal.aborted) return;
      if (publishNow && (updated.publishedWallet?.publicId !== wallet.publicId || !updated.publishedWallet.profilePublished)) {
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

  const field = (name: TextField) => <Field key={name} field={name} value={draft[name]}
    country={countries[name]} setCountry={(country) => { setCountries((old) => ({ ...old, [name]: country })); edit({}); }}
    error={errors[name]} change={(value) => edit({ [name]: value })} />;
  const personal = section === 'personal';
  const visibilityControl = draft[personal ? 'hiddenPersonalContacts' : 'hiddenRecoveryContacts'];
  const visibilityFields = personal ? personalContactFields : recoveryContactFields;
  const contactVisibility = visibilityFields.map((name) => <label key={name} className="visibility-choice">
    <input type="checkbox" checked={!visibilityControl?.some((hidden) => hidden === name)} onChange={(event) => {
      const hidden = new Set<string>(visibilityControl);
      if (event.target.checked) hidden.delete(name);
      else hidden.add(name);
      if (personal) edit({ hiddenPersonalContacts: personalContactFields.filter((key) => hidden.has(key)) });
      else edit({ hiddenRecoveryContacts: recoveryContactFields.filter((key) => hidden.has(key)) });
    }} />
    {t('approved.showContact', { contact: t(`dashboard.fields.${name}`) })}
  </label>);
  return <>
    <form id="profile-settings" className="customer-card profile-form" onSubmit={(event) => void save(event)} noValidate aria-busy={saving}>
      <fieldset className="form-fields" disabled={saving}>
        <legend className="sr-only">{t(`dashboard.${section}`)}</legend>
        {panel === 'identity' && <section className="editor-section">
          <p>{t('ux.identityHelp')}</p>
          <div className="editor-fields">{textFields.personal.slice(0, 3).map(field)}</div>
        </section>}
        {panel === 'contact' && <section className="editor-section">
        <p className="small-copy">{t(section === 'personal' ? 'dashboard.contactHint' : 'ux.recoveryHint')}</p>
        {section === 'recovery' && (saved.personal.phone || saved.personal.whatsapp) && <div className="customer-actions">
          {saved.personal.phone && <button className="button button-outline" type="button"
            onClick={() => copyContact('phone', 'recoveryPhone')}>{t('dashboard.copyPhone')}</button>}
          {saved.personal.whatsapp && <button className="button button-outline" type="button"
            onClick={() => copyContact('whatsapp', 'recoveryWhatsapp')}>{t('dashboard.copyWhatsapp')}</button>}
        </div>}
        <div className="editor-fields">{(section === 'personal' ? textFields.personal.slice(3) : textFields.recovery.slice(0, 2)).map(field)}</div>
        <button className="text-link" type="button" disabled={!(section === 'personal' ? draft.phone : draft.recoveryPhone)}
          onClick={() => {
            const source = section === 'personal' ? 'phone' : 'recoveryPhone';
            const dest = section === 'personal' ? 'whatsapp' : 'recoveryWhatsapp';
            setCountries((old) => ({ ...old, [dest]: old[source] }));
            edit({ [dest]: draft[source] });
          }}>{t('ux.samePhone')}</button>
        {!personal && contactVisibility}
        </section>}
        {panel === 'message' && field('rewardMessage')}
        {panel === 'social' && <LinksEditor links={draft.socialLinks} errors={errors} change={(socialLinks) => edit({ socialLinks })} />}
        {panel === 'visibility' && <div className="editor-section">{contactVisibility}</div>}
        {picker.hasChoices && <WalletPicker picker={{ ...picker, setChoice: (id) => {
          picker.setChoice(id); setPreview(''); setFeedback(undefined);
        } }} />}
        <div className="publication-action">
          {panel !== 'visibility' && <h2><LockKeyhole size={17} aria-hidden="true" /> {t('ux.visibility')}</h2>}
          <p className="small-copy">{t('ux.shared')}</p>
          <p>{t(publish || wallet?.profilePublished && wallet.mode === mode ? 'approved.disclosure' : wallet ? 'ux.saveOnly' : 'ux.chooseToPublish')}</p>
          <button className="button button-primary" type="submit" disabled={!dirty && !(publish && !wallet!.profilePublished)}>
            {t(saving ? 'dashboard.saving' : publish && !wallet!.profilePublished ? 'ux.publish' : 'dashboard.save')}</button>
          {publish && !wallet.profilePublished && dirty && <button className="button button-outline" type="submit" value="private">{t('dashboard.save')}</button>}
          {dirty && <span>{t('dashboard.unsaved')}</span>}
        </div>
      </fieldset>
      {feedback && <p className="notice" role={feedback === 'saved' ? 'status' : 'alert'}>{t(feedback === 'saved' && preview ? 'ux.published' : `dashboard.${feedback}`)}</p>}
      {preview && feedback === 'saved' && <Link to={'/c/' + preview} className="button button-outline">{t('activation.viewCard')}</Link>}
      {(feedback === 'conflict' || feedback === 'saveError') && <button className="button button-outline" type="button" onClick={reload}>{t('dashboard.reload')}</button>}
    </form>
    {panel === 'visibility' && wallet?.isEnabled && wallet.mode === 'personal' && <section className="customer-card">
      <WalletModeControl key={wallet.publicId} wallet={wallet} onChange={picker.update} unsaved={dirty || saving} visibilityOnly />
      <Link className="text-link" to={'/dashboard/preview?wallet=' + wallet.publicId}>{t('ux.previewCard')}</Link>
    </section>}
    {blocker.state === 'blocked' && <dialog ref={leaveDialog} className="editor-leave" aria-labelledby="leave-prompt" onCancel={(event) => {
      event.preventDefault();
      blocker.reset();
    }}>
      <p id="leave-prompt">{t('dashboard.leavePrompt')}</p>
      <div className="customer-actions">
        <button ref={stay} type="button" className="button button-primary" onClick={() => blocker.reset()}>{t('dashboard.stay')}</button>
        <button type="button" className="button button-outline" onClick={() => blocker.proceed()}>{t('dashboard.leave')}</button>
      </div>
    </dialog>}
  </>;
}
