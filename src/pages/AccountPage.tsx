import { signOut, sendEmailVerification } from '@firebase/auth';
import { MailCheck, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import type { authError } from '../auth/errors';
import { authDestination, nextQuery } from '../auth/navigation';
import { useAuthTask } from '../auth/useAuthTask';
import { markVerificationSent, resendSeconds } from '../auth/verificationCooldown';
import { PagePanel } from '../components/PagePanel';
import { firebaseAuth, usesAuthEmulator } from '../config/firebase';
import { MyWallets } from './MyWallets';

export function RequireAuth({ verified = false, destination }: { verified?: boolean; destination?: string | 'current' }) {
  const { t } = useTranslation();
  const session = useAuth();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const query = nextQuery(destination === 'current' ? pathname : destination ?? params.get('next'));
  if (session.loading) return <PagePanel title={t('auth.working')} />;
  if (!session.user) return <Navigate to={`/login${query}`} replace />;
  if (verified && !session.verified) return <Navigate to={`/verify-email${query}`} replace />;
  return <Outlet />;
}

export function AccountPage({ verify = false }: { verify?: boolean }) {
  const { t, i18n } = useTranslation();
  const { user, verified, refresh } = useAuth();
  const task = useAuthTask();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const next = params.get('next');
  const status = state as { emailSent?: boolean; errorKey?: ReturnType<typeof authError>; errorCode?: string } | null;
  const sentMessage = usesAuthEmulator ? 'auth.verificationEmulated' : 'auth.verificationSent';
  const uid = verify ? user?.uid : undefined;
  const [seconds, setSeconds] = useState(() => uid ? resendSeconds(uid) : 0);
  const coolingDown = seconds > 0;

  useEffect(() => {
    if (!uid) return;
    const update = () => setSeconds(resendSeconds(uid));
    update();
    if (!coolingDown) return;
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [uid, coolingDown]);

  if (verify && verified) return <Navigate to={authDestination(next)} replace />;

  const accountDescription = user?.displayName ? t('wallets.greeting', { name: user.displayName }) : t('auth.accountDescription');
  return (
    <PagePanel icon={verify ? MailCheck : UserRound} title={t(verify ? 'auth.verifyTitle' : 'auth.accountTitle')}
      description={verify ? t('auth.verifyDescription') : accountDescription}>
      {user?.email && <p><bdi>{user.email}</bdi></p>}
      {verify && usesAuthEmulator && <p className="notice">{t('auth.emulatorNotice')}</p>}
      {verify && status?.emailSent !== undefined && !task.feedback && !task.pending && (
        <p className="notice" role={status.emailSent ? 'status' : 'alert'}>
          {t(status.emailSent ? sentMessage : 'auth.verificationSendFailed')}
          {!status.emailSent && status.errorKey && <> {t(status.errorKey)}</>}
          {import.meta.env.DEV && !status.emailSent && status.errorCode && <> <bdi>({status.errorCode})</bdi></>}
        </p>
      )}
      {task.pending && <p role="status">{t('auth.working')}</p>}
      {task.feedback && <p className="notice" role={task.feedback.error ? 'alert' : 'status'}>
        {task.feedback.text} {task.feedback.code && <bdi>({task.feedback.code})</bdi>}
      </p>}
      {verify && (
        <div className="stacked-actions">
          <button type="button" className="button button-primary" disabled={task.pending}
            onClick={() => void task.run(refresh, 'auth.stillUnverified')}>{t('auth.checkVerification')}</button>
          <button type="button" className="button button-outline" disabled={task.pending || coolingDown}
            onClick={() => {
              if (!firebaseAuth || !user || resendSeconds(user.uid) > 0) return;
              firebaseAuth.languageCode = i18n.resolvedLanguage ?? 'en';
              void task.run(async () => {
                await sendEmailVerification(user);
                markVerificationSent(user.uid);
                setSeconds(resendSeconds(user.uid));
              }, sentMessage);
            }}>{coolingDown ? t('auth.resendCooldown', { seconds }) : t('auth.resendVerification')}</button>
        </div>
      )}
      {!verify && user && verified && <MyWallets key={user.uid} />}
      <button type="button" className="button button-outline" disabled={task.pending}
        onClick={() => { if (firebaseAuth) void task.run(() => signOut(firebaseAuth!)); }}>{t('auth.logout')}</button>
      {!verify && <Link to="/" className="text-link">{t('common.backHome')}</Link>}
    </PagePanel>
  );
}
