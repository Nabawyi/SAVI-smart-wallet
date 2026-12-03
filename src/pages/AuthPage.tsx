import { KeyRound, LockKeyhole } from 'lucide-react';
import { FirebaseError } from '@firebase/app';
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, sendEmailVerification,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup,
} from '@firebase/auth';
import type { User } from '@firebase/auth';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PagePanel } from '../components/PagePanel';
import { firebaseAuth, usesAuthEmulator } from '../config/firebase';
import { useAuth } from '../auth/AuthContext';
import { authDiagnosticCode, authError } from '../auth/errors';
import { activationPreviewPath, authDestination, nextQuery } from '../auth/navigation';
import { useAuthTask } from '../auth/useAuthTask';
import { markVerificationSent } from '../auth/verificationCooldown';

type AuthView = 'login' | 'register' | 'forgot';

const views = {
  login: { title: 'auth.signInTitle', description: 'auth.signInDescription', action: 'common.signIn' },
  register: { title: 'auth.registerTitle', description: 'auth.registerDescription', action: 'auth.register' },
  forgot: { title: 'auth.forgotTitle', description: 'auth.forgotDescription', action: 'auth.sendReset' },
} as const;

export function AuthPage({ view }: { view: AuthView }) {
  const { t, i18n } = useTranslation();
  const session = useAuth();
  const task = useAuthTask();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const fromActivation = next === activationPreviewPath;
  const query = nextQuery(next);
  const { title, description, action } = views[view];
  const disabled = session.unavailable || session.loading || task.pending;

  function afterSignIn(user: User) {
    return user.emailVerified ? authDestination(next) : `/verify-email${query}`;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!firebaseAuth || disabled) return;
    const auth = firebaseAuth;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email') ?? '').trim();
    const password = String(fields.get('password') ?? '');
    auth.languageCode = i18n.resolvedLanguage ?? 'en';
    void task.run(async () => {
      if (view === 'forgot') {
        try {
          await sendPasswordResetEmail(auth, email);
        } catch (error) {
          if (!(error instanceof FirebaseError) || error.code !== 'auth/user-not-found') throw error;
        }
        return;
      }
      if (view === 'register') {
        const { user } = await createUserWithEmailAndPassword(auth, email, password);
        try {
          await sendEmailVerification(user);
          markVerificationSent(user.uid);
          navigate(afterSignIn(user), { replace: true, state: { emailSent: true } });
        } catch (error) {
          navigate(afterSignIn(user), {
            replace: true,
            state: { emailSent: false, errorKey: authError(error), errorCode: authDiagnosticCode(error) },
          });
        }
        return;
      }
      const { user } = await signInWithEmailAndPassword(auth, email, password);
      navigate(afterSignIn(user), { replace: true });
    }, view === 'forgot' ? (usesAuthEmulator ? 'auth.resetEmulated' : 'auth.resetSent') : undefined);
  }

  function googleSignIn() {
    if (!firebaseAuth || disabled) return;
    const auth = firebaseAuth;
    auth.languageCode = i18n.resolvedLanguage ?? 'en';
    void task.run(async () => {
      const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
      navigate(afterSignIn(user), { replace: true });
    });
  }

  if (view !== 'forgot' && session.user && !task.pending && !session.unavailable) {
    return (
      <PagePanel title={t('auth.accountTitle')} icon={LockKeyhole}>
        <Link to={afterSignIn(session.user)} className="button button-primary">{t('auth.accountLink')}</Link>
      </PagePanel>
    );
  }

  return (
    <PagePanel title={t(title)} description={t(description)} label={session.unavailable ? t('common.preview') : undefined} icon={view === 'forgot' ? KeyRound : LockKeyhole}>
      {fromActivation && <p>{t('auth.activationNotice')}</p>}
      {session.unavailable && <p className="notice" id="auth-preview-notice">{t('auth.previewNotice')}</p>}
      {(session.loading || task.pending) && <p role="status">{t('auth.working')}</p>}
      {view === 'forgot' && usesAuthEmulator && <p className="notice">{t('auth.emulatorNotice')}</p>}
      {task.feedback && <p className="notice" role={task.feedback.error ? 'alert' : 'status'}>
        {task.feedback.text} {task.feedback.code && <bdi>({task.feedback.code})</bdi>}
      </p>}
      {view !== 'forgot' && (
        <>
          <button className="button google-sign-in full-width" type="button" disabled={disabled} onClick={googleSignIn}><img src="/google-g.svg" alt="" width="20" height="20" />{t('auth.google')}</button>
          <div className="form-divider"><span>{t('auth.or')}</span></div>
        </>
      )}
      <form onSubmit={submit} aria-busy={task.pending}>
      <fieldset className="form-fields" disabled={disabled} aria-describedby={session.unavailable ? 'auth-preview-notice' : undefined}>
        <label className="field">
          <span>{t('auth.email')}</span>
          <input name="email" type="email" autoComplete="email" dir="ltr" required />
        </label>
        {view !== 'forgot' && (
          <label className="field">
            <span>{t('auth.password')}</span>
            <input name="password" type="password" autoComplete={view === 'register' ? 'new-password' : 'current-password'} dir="ltr" required minLength={view === 'register' ? 6 : undefined} />
          </label>
        )}
        <button className="button button-primary full-width" type="submit">{t(action)}</button>
      </fieldset>
      </form>
      <div className="panel-links">
        {view === 'login' ? (
          <>
            <Link className="text-link" to={`/register${query}`}>{t('auth.register')}</Link>
            <Link className="text-link" to={`/forgot-password${query}`}>{t('auth.forgot')}</Link>
          </>
        ) : <Link className="text-link" to={`/login${query}`}>{t('common.signIn')}</Link>}
        {fromActivation && <Link className="text-link" to={activationPreviewPath}>{t('auth.backActivation')}</Link>}
      </div>
    </PagePanel>
  );
}
