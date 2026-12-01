import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useBlocker } from 'react-router';
import {
  normalizeContactEmail, normalizeProfilePhone, normalizeProfileText, normalizeProfileUrl, normalizeSocialUrl,
  platforms, profileLimits,
} from '../../shared/profile';
import type { PersonalProfile, Platform, ProfileSection, ProfileView, RecoveryProfile, SocialLink } from '../../shared/profile';
import { ApiClientError, myProfile, updateProfile } from '../auth/apiClient';
import { usePageTitle } from '../components/PagePanel';
import { DashboardStatus, useDashboardResource } from './resource';

type TextField = Exclude<keyof PersonalProfile | keyof RecoveryProfile, 'socialLinks'>;
type ValidationError = 'phone' | 'email' | 'url' | 'text' | 'name' | 'linkLabel' | 'social';
type Draft = PersonalProfile & RecoveryProfile;
const textFields = {
  personal: ['fullName', 'professionalTitle', 'bio', 'phone', 'whatsapp', 'publicEmail', 'website'],
  recovery: ['recoveryPhone', 'recoveryWhatsapp', 'rewardMessage'],
} as const satisfies Record<ProfileSection, readonly TextField[]>;
const phones = new Set<TextField>(['phone', 'whatsapp', 'recoveryPhone', 'recoveryWhatsapp']);
const multiline = new Set<TextField>(['bio', 'rewardMessage']);
const autocomplete: Partial<Record<TextField, string>> = { fullName: 'name', professionalTitle: 'organization-title',
  phone: 'tel', publicEmail: 'email', website: 'url' };

function Field({ field, value, error, change }: { field: TextField; value: string; error?: ValidationError; change: (value: string) => void }) {
  const { t } = useTranslation();
  const isPhone = phones.has(field);
  const isUrl = field === 'website';
  const isEmail = field === 'publicEmail';
  const attrs = {
    id: field, value, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(event.target.value),
    maxLength: profileLimits[field], 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${field}-error` : undefined,
    autoComplete: autocomplete[field] ?? 'off',
  };
  return <div className="field">
    <label htmlFor={field}>{t(`dashboard.fields.${field}`)}</label>
    {multiline.has(field) ? <textarea {...attrs} rows={3} dir="auto" />
      : <input {...attrs} type={isPhone ? 'tel' : isEmail ? 'email' : isUrl ? 'url' : 'text'}
        dir={isPhone || isUrl || isEmail ? 'ltr' : 'auto'} required={field === 'fullName'} />}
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
    {links.map((link, index) => <fieldset className="customer-card profile-link" key={index}>
      <legend>{t('dashboard.linkNumber', { number: index + 1 })}</legend>
      <label className="field">{t('dashboard.platform')}
        <select value={link.platform} onChange={(event) => set(index, { platform: event.target.value as Platform })}>
          {platforms.map((platform) => <option key={platform} value={platform}>{t(`dashboard.platforms.${platform}`)}</option>)}
        </select>
      </label>
      <label className="field">{t('dashboard.linkLabel')}
        <input value={link.label} dir="auto" maxLength={profileLimits.label} onChange={(event) => set(index, { label: event.target.value })}
          aria-invalid={Boolean(errors[`label-${index}`])} aria-describedby={errors[`label-${index}`] ? `link-label-error-${index}` : undefined} />
        {errors[`label-${index}`] && <small id={`link-label-error-${index}`} className="field-error">{t('dashboard.validation.linkLabel')}</small>}
      </label>
      <label className="field">{t('dashboard.linkUrl')}
        <input type="url" dir="ltr" value={link.url} maxLength={profileLimits.url} onChange={(event) => set(index, { url: event.target.value })}
          aria-invalid={Boolean(errors[`url-${index}`])} aria-describedby={errors[`url-${index}`] ? `link-url-error-${index}` : undefined} />
        {errors[`url-${index}`] && <small id={`link-url-error-${index}`} className="field-error">{t('dashboard.validation.social')}</small>}
      </label>
      <div className="customer-actions">
        <button type="button" className="button button-outline" disabled={index === 0} onClick={() => move(index, -1)}>{t('dashboard.moveUp')}</button>
        <button type="button" className="button button-outline" disabled={index === links.length - 1} onClick={() => move(index, 1)}>{t('dashboard.moveDown')}</button>
        <button type="button" className="button button-outline" onClick={() => change(links.filter((_, position) => position !== index))}>{t('dashboard.removeLink')}</button>
      </div>
    </fieldset>)}
    <button type="button" className="button button-outline" disabled={links.length >= profileLimits.socialLinks}
      onClick={() => change([...links, { platform: 'custom', label: '', url: '' }])}>{t('dashboard.addLink')}</button>
  </div>;
}

function validateDraft(draft: Draft, section: ProfileSection) {
  const errors: Record<string, ValidationError> = {};
  const clean = { ...draft };
  for (const field of textFields[section]) {
    const value = draft[field];
    if (phones.has(field)) {
      const phone = normalizeProfilePhone(value);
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
  const { data, error, retry } = useDashboardResource(myProfile);
  const heading = t(`dashboard.${section}`);
  usePageTitle(heading);
  return <>
    <header><h1>{heading}</h1><p>{t(`dashboard.privacy.${section}`)}</p></header>
    {!data ? <DashboardStatus error={error} retry={retry} /> : !data.eligible
      ? <div className="notice"><p>{t('dashboard.ineligible')}</p>
        <Link className="text-link" to="/dashboard/wallets#activate-another">{t('wallets.add')}</Link></div>
      : <ProfileEditor section={section} data={data} reload={retry} />}
  </>;
}

function ProfileEditor({ data, section, reload }: { data: ProfileView; section: ProfileSection; reload: () => void }) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(data);
  const [draft, setDraft] = useState<Draft>({ ...data.personal, ...data.recovery });
  const [errors, setErrors] = useState<Record<string, ValidationError>>({});
  const [feedback, setFeedback] = useState<'saved' | 'conflict' | 'limited' | 'invalid' | 'ineligible' | 'saveError'>();
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify({ ...saved.personal, ...saved.recovery });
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
    setErrors({});
    setFeedback(undefined);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !dirty) return;
    const { clean, errors } = validateDraft(draft, section);
    setErrors(errors);
    if (Object.keys(errors).length) { setFeedback('invalid'); return; }
    const { recoveryPhone, recoveryWhatsapp, rewardMessage, ...personal } = clean;
    const body = section === 'personal' ? personal : { recoveryPhone, recoveryWhatsapp, rewardMessage };
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    setFeedback(undefined);
    try {
      const updated = await updateProfile(section, { ...body, version: saved.versions[section] }, controller.signal);
      if (controller.signal.aborted) return;
      setSaved(updated);
      setDraft({ ...updated.personal, ...updated.recovery });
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
        <p>{t('dashboard.contactHint')}</p>
        {section === 'recovery' && (saved.personal.phone || saved.personal.whatsapp) && <div className="customer-actions">
          {saved.personal.phone && <button className="button button-outline" type="button"
            onClick={() => edit({ recoveryPhone: saved.personal.phone })}>{t('dashboard.copyPhone')}</button>}
          {saved.personal.whatsapp && <button className="button button-outline" type="button"
            onClick={() => edit({ recoveryWhatsapp: saved.personal.whatsapp })}>{t('dashboard.copyWhatsapp')}</button>}
        </div>}
        {textFields[section].map((field) => <Field key={field} field={field} value={draft[field]}
          error={errors[field]} change={(value) => edit({ [field]: value })} />)}
        {section === 'personal' && <LinksEditor links={draft.socialLinks} errors={errors} change={(socialLinks) => edit({ socialLinks })} />}
        <div className="customer-actions">
          <button className="button button-primary" type="submit" disabled={!dirty}>{t(saving ? 'dashboard.saving' : 'dashboard.save')}</button>
          {dirty && <span>{t('dashboard.unsaved')}</span>}
        </div>
      </fieldset>
      {feedback && <p className="notice" role={feedback === 'saved' ? 'status' : 'alert'}>{t(`dashboard.${feedback}`)}</p>}
      {feedback === 'conflict' && <button className="button button-outline" type="button" onClick={reload}>{t('dashboard.reload')}</button>}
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
