import { BrandIcon } from '../components/BrandIcon';
import { CreditCard, MapPin, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { normalizeProfilePhone } from '../../shared/profile';
import type { PersonalProfile, RecoveryProfile } from '../../shared/profile';
import { PagePanel } from '../components/PagePanel';
import { ContactActions, PersonalProfileContent, whatsAppUrl } from '../components/ProfileCard';

export function PublicPersonalProfile({ profile }: { profile: Partial<PersonalProfile> }) {
  const { t } = useTranslation();
  return <PagePanel title={t('home.personalTitle')} icon={CreditCard}>
    <PersonalProfileContent profile={profile} heading={t('publicModes.personalHeading')} emptyText={t('publicModes.personalFallback')} />
    <Link to="/support" className="text-link">{t('card.found')}</Link>
  </PagePanel>;
}

export function PublicRecoveryProfile({ profile }: { profile?: Partial<RecoveryProfile> }) {
  const { t } = useTranslation();
  const phone = normalizeProfilePhone(profile?.recoveryPhone);
  const whatsapp = normalizeProfilePhone(profile?.recoveryWhatsapp);
  return <PagePanel title={t('publicModes.foundHeading')} description={t('publicModes.recoveryInstructions')} icon={ShieldAlert}>
    <ContactActions phone={phone ?? undefined} whatsapp={whatsapp ?? undefined} message={t('publicModes.whatsappMessage')} />
    {(!phone && !whatsapp) && <div className="notice">
      <p>{t('publicModes.recoveryFallback')}</p><Link className="text-link" to="/support">{t('common.support')}</Link>
    </div>}
    {whatsapp && <LocationDraft key={whatsapp} whatsapp={whatsapp} />}
    {phone && !whatsapp && <p className="small-copy">{t('publicModes.locationNeedsWhatsapp')}</p>}
    {profile?.rewardMessage && <section className="customer-card">
      <h2>{t('publicModes.rewardTitle')}</h2>
      <p className="profile-plain-text" dir="auto">{profile.rewardMessage}</p>
      <p className="small-copy">{t('publicModes.rewardNotice')}</p>
    </section>}
  </PagePanel>;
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
