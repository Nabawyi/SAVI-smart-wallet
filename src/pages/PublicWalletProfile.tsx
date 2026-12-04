import { BrandIcon } from '../components/BrandIcon';
import { CreditCard, MapPin, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { normalizeProfilePhone } from '../../shared/profile';
import type { PersonalProfile, RecoveryProfile } from '../../shared/profile';
import { usePageTitle } from '../components/PagePanel';
import { ContactActions, PersonalProfileContent, whatsAppUrl } from '../components/ProfileCard';

export function PersonalCardView({ profile = {}, preview = false }: { profile?: Partial<PersonalProfile>; preview?: boolean }) {
  const { t } = useTranslation();
  return <article className="finder-card">
    <p className="finder-state"><CreditCard size={16} aria-hidden="true" />{t('home.personalTitle')}</p>
    <PersonalProfileContent standalone={!preview} profile={profile} heading={t('publicModes.personalHeading')} emptyText={t('publicModes.personalFallback')} />
    <Link to="/support" className="text-link">{t('card.found')}</Link>
  </article>;
}

export function PublicPersonalProfile({ profile }: { profile?: Partial<PersonalProfile> }) {
  const { t } = useTranslation();
  usePageTitle(t('publicModes.personalHeading'));
  return <div className="shell finder-shell"><PersonalCardView profile={profile} /></div>;
}

export function RecoveryCardView({ profile, preview = false }: { profile?: Partial<RecoveryProfile>; preview?: boolean }) {
  const { t } = useTranslation();
  const phone = normalizeProfilePhone(profile?.recoveryPhone);
  const whatsapp = normalizeProfilePhone(profile?.recoveryWhatsapp);
  const Heading = preview ? 'h2' : 'h1';
  return <article className="finder-card finder-card-lost">
    <p className="finder-state"><ShieldAlert size={16} aria-hidden="true" />{t('publicModes.lostActive')}</p>
    <div className="finder-intro"><Heading>{t('publicModes.foundHeading')}</Heading>
      <p>{t('publicModes.recoveryInstructions')}</p></div>
    <ContactActions priority phone={phone ?? undefined} whatsapp={whatsapp ?? undefined} message={t('publicModes.whatsappMessage')} />
    {(!phone && !whatsapp) && <div className="notice">
      <p>{t('publicModes.recoveryFallback')}</p><Link className="text-link" to="/support">{t('common.support')}</Link>
    </div>}
    {profile?.rewardMessage && <section className="finder-message">
      <h2>{t('publicModes.rewardTitle')}</h2>
      <p className="profile-plain-text" dir="auto">{profile.rewardMessage}</p>
      <p className="small-copy">{t('publicModes.rewardNotice')}</p>
    </section>}
    {whatsapp && (preview ? <button className="button button-outline" type="button" disabled>
      <MapPin size={18} aria-hidden="true" />{t('card.shareLocation')}</button> : <LocationDraft key={whatsapp} whatsapp={whatsapp} />)}
    {phone && !whatsapp && <p className="small-copy">{t('publicModes.locationNeedsWhatsapp')}</p>}
    <p className="small-copy">{t(whatsapp ? 'card.privacyNotice' : 'publicModes.returnSafety')}</p>
  </article>;
}

export function PublicRecoveryProfile({ profile }: { profile?: Partial<RecoveryProfile> }) {
  const { t } = useTranslation();
  usePageTitle(t('publicModes.foundHeading'));
  return <div className="shell finder-shell"><RecoveryCardView profile={profile} /></div>;
}

type LocationError = 'locationDenied' | 'locationUnavailable' | 'locationTimeout' | 'locationUnsupported' | 'locationInsecure';
type LocationState = { step: 'idle' | 'consent' | 'loading' } | { step: 'error'; error: LocationError } | { step: 'review'; map: string };
const idle: LocationState = { step: 'idle' };

function LocationDraft({ whatsapp }: { whatsapp: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<LocationState>(idle);
  const requestId = useRef(0);
  const reviewer = useRef<HTMLElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    function clear() {
      requestId.current++;
      setState(idle);
    }
    window.addEventListener('pagehide', clear);
    return () => {
      requestId.current++;
      window.removeEventListener('pagehide', clear);
    };
  }, []);
  useEffect(() => {
    if (state.step !== 'idle') reviewer.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      action.current?.focus();
    }
  }, [state.step]);

  function requestLocation() {
    const id = ++requestId.current;
    if (!window.isSecureContext) return setState({ step: 'error', error: 'locationInsecure' });
    if (!navigator.geolocation) return setState({ step: 'error', error: 'locationUnsupported' });
    setState({ step: 'loading' });
    try {
      navigator.geolocation.getCurrentPosition(({ coords: { latitude, longitude } }) => {
        if (requestId.current !== id) return;
        if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
          setState({ step: 'error', error: 'locationUnavailable' });
          return;
        }
        setState({ step: 'review', map: `https://www.google.com/maps?q=${latitude.toFixed(5)},${longitude.toFixed(5)}` });
      }, ({ code }) => {
        if (requestId.current === id) setState({ step: 'error',
          error: code === 1 ? 'locationDenied' : code === 3 ? 'locationTimeout' : 'locationUnavailable' });
      }, { enableHighAccuracy: false, maximumAge: 0, timeout: 10_000 });
    } catch {
      if (requestId.current === id) setState({ step: 'error', error: 'locationUnavailable' });
    }
  }

  if (state.step === 'idle') return <button ref={action} type="button" className="button button-outline" onClick={() => setState({ step: 'consent' })}>
    <MapPin size={18} aria-hidden="true" />{t('card.shareLocation')}
  </button>;
  const message = state.step === 'review' ? `${t('publicModes.locationMessage')}\n\n${state.map}` : '';
  const draft = message && whatsAppUrl(whatsapp, message);
  return <section className="customer-card" ref={reviewer} tabIndex={-1} aria-label={t('card.shareLocation')}>
    {state.step === 'consent' && <>
      <p>{t('publicModes.locationConsent')}</p>
      <button type="button" className="button button-primary" onClick={requestLocation}>{t('publicModes.useLocation')}</button>
    </>}
    {state.step === 'loading' && <p role="status">{t('publicModes.locationLoading')}</p>}
    {state.step === 'error' && <p role="alert">{t(`publicModes.${state.error}`)}</p>}
    {draft && <>
      <h2>{t('publicModes.locationReview')}</h2>
      <p className="profile-plain-text recovery-draft" dir="auto">{message}</p>
      <a className="button button-primary" href={draft} target="_blank" rel="noopener noreferrer"><BrandIcon platform="whatsapp" />{t('publicModes.openWhatsapp')}</a>
    </>}
    <button type="button" className="button button-outline" onClick={() => {
      requestId.current++;
      restoreFocus.current = true;
      setState(idle);
    }}>{t('publicModes.cancelLocation')}</button>
  </section>;
}
