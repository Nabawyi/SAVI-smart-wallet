import { KeyRound, LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { PagePanel } from '../components/PagePanel';
import { demoCards } from '../config/site';

type AuthView = 'login' | 'register' | 'forgot';

const views = {
  login: { title: 'auth.signInTitle', description: 'auth.signInDescription', action: 'common.signIn' },
  register: { title: 'auth.registerTitle', description: 'auth.registerDescription', action: 'auth.register' },
  forgot: { title: 'auth.forgotTitle', description: 'auth.forgotDescription', action: 'auth.sendReset' },
} as const;

export function AuthPage({ view }: { view: AuthView }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const activationPath = `/activate/${demoCards.welcome}`;
  const fromActivation = params.get('next') === activationPath;
  const query = fromActivation ? `?${new URLSearchParams({ next: activationPath })}` : '';
  const { title, description, action } = views[view];

  return (
    <PagePanel title={t(title)} description={t(description)} label={t('common.preview')} icon={view === 'forgot' ? KeyRound : LockKeyhole}>
      {fromActivation && <p>{t('auth.activationNotice')}</p>}
      <p className="notice" id="auth-preview-notice">{t('auth.previewNotice')}</p>
      {view !== 'forgot' && (
        <>
          <button className="button button-outline full-width" type="button" disabled>{t('auth.google')}</button>
          <div className="form-divider"><span>{t('auth.or')}</span></div>
        </>
      )}
      <fieldset className="form-fields" disabled aria-describedby="auth-preview-notice">
        <label className="field">
          <span>{t('auth.email')}</span>
          <input type="email" autoComplete="email" dir="ltr" />
        </label>
        {view !== 'forgot' && (
          <label className="field">
            <span>{t('auth.password')}</span>
            <input type="password" autoComplete={view === 'register' ? 'new-password' : 'current-password'} dir="ltr" />
          </label>
        )}
        <button className="button button-primary full-width" type="button">{t(action)}</button>
      </fieldset>
      <div className="panel-links">
        {view === 'login' ? (
          <>
            <Link className="text-link" to={`/register${query}`}>{t('auth.register')}</Link>
            <Link className="text-link" to={`/forgot-password${query}`}>{t('auth.forgot')}</Link>
          </>
        ) : <Link className="text-link" to={`/login${query}`}>{t('common.signIn')}</Link>}
        {fromActivation && <Link className="text-link" to={activationPath}>{t('auth.backActivation')}</Link>}
      </div>
    </PagePanel>
  );
}
