import { FirebaseError } from '@firebase/app';

export function authError(error: unknown) {
  if (!(error instanceof FirebaseError)) return 'auth.errorGeneric';
  switch (error.code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password': return 'auth.errorCredentials';
    case 'auth/email-already-in-use': return 'auth.errorEmailInUse';
    case 'auth/invalid-email': return 'auth.errorEmail';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements': return 'auth.errorPassword';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request': return 'auth.errorCancelled';
    case 'auth/popup-blocked': return 'auth.errorPopupBlocked';
    case 'auth/account-exists-with-different-credential':
    case 'auth/credential-already-in-use': return 'auth.errorProvider';
    case 'auth/network-request-failed': return 'auth.errorNetwork';
    case 'auth/too-many-requests': return 'auth.errorRate';
    case 'auth/user-disabled': return 'auth.errorDisabled';
    case 'auth/expired-action-code':
    case 'auth/invalid-action-code': return 'auth.errorActionCode';
    case 'auth/unauthorized-continue-uri': return 'auth.errorUnauthorizedContinue';
    case 'auth/invalid-continue-uri': return 'auth.errorInvalidContinue';
    case 'auth/operation-not-allowed': return 'auth.errorOperationDisabled';
    case 'auth/unauthorized-domain':
    case 'auth/invalid-api-key': return 'auth.errorSetup';
    default: return 'auth.errorGeneric';
  }
}

export function authDiagnosticCode(error: unknown) {
  if (import.meta.env.DEV && error instanceof FirebaseError && /^auth\/[a-z-]+$/.test(error.code)) {
    return error.code;
  }
}
