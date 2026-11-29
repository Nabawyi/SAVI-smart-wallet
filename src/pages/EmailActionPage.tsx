import { applyActionCode, confirmPasswordReset, verifyPasswordResetCode } from '@firebase/auth';
import { KeyRound, MailCheck } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { emailActionDestination, nextQuery } from '../auth/navigation';
import { useAuthTask } from '../auth/useAuthTask';
import { PagePanel } from '../components/PagePanel';
import { firebaseAuth } from '../config/firebase';

export function EmailActionPage() {
  const { t } = useTranslation();
  const session = useAuth();
  const task = useAuthTask();
  const [done, setDone] = useState(false);
  const [params] = useSearchParams();
  const mode = params.get('mode');
  const code = params.get('oobCode');
  const query = nextQuery(emailActionDestination(params.get('continueUrl')));
  const reset = mode === 'resetPassword';
  const validAction = Boolean(code && (reset || mode === 'verifyEmail'));
  const title = t(reset ? 'auth.newPasswordTitle' : 'auth.verifyTitle');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!firebaseAuth || !code || !validAction || done) return;
    const auth = firebaseAuth;
    const password = String(new FormData(event.currentTarget).get('password') ?? '');
    void task.run(async () => {
      if (reset) {
        await verifyPasswordResetCode(auth, code);
        await confirmPasswordReset(auth, code, password);
      } else {
        await applyActionCode(auth, code);
      }
      setDone(true);
      // The code has already been consumed. A failed session refresh can be retried from sign-in.
      if (!reset && session.user) await session.refresh().catch(() => {});
    });
  }

  return (
    <PagePanel title={title} icon={reset ? KeyRound : MailCheck}>
      {session.unavailable && <p className="notice">{t('auth.previewNotice')}</p>}
      {!validAction && <p className="notice" role="alert">{t('auth.errorActionCode')}</p>}
      {task.feedback && <p className="notice" role="alert">{task.feedback.text}</p>}
      {done && <p className="notice" role="status">{t(reset ? 'auth.passwordChanged' : 'auth.emailVerified')}</p>}
      {validAction && !session.unavailable && !done && (
        <form onSubmit={submit} aria-busy={task.pending}>
          <fieldset className="form-fields" disabled={session.loading || task.pending}>
            {reset && <label className="field">
              <span>{t('auth.newPassword')}</span>
              <input type="password" name="password" dir="ltr" autoComplete="new-password" required minLength={6} />
            </label>}
            <button type="submit" className="button button-primary">{t(task.pending ? 'auth.working' : reset ? 'auth.updatePassword' : 'auth.verifyAction')}</button>
          </fieldset>
        </form>
      )}
      <Link className="text-link" to={`/login${query}`}>{t('common.signIn')}</Link>
    </PagePanel>
  );
}
