import { BackendUnavailable } from './backendDiagnostics';

export interface Env {
  EASYORDERS_STORE_ID?: string;
  EASYORDERS_WEBHOOK_SECRET?: string;
  EASYORDERS_STATUS_SECRET?: string;
  EASYORDERS_READ_API_KEY?: string;
  PUBLIC_CARD_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> };
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  ACTIVATION_PIN_SECRET?: string;
  ACTIVATION_DELIVERY_KEY?: string;
}

export function projectId(value?: string) {
  if (!value) throw new BackendUnavailable('firebase_project_config', 'MISSING_CONFIG');
  if (!/^[a-z][a-z0-9-]{4,29}$/.test(value)) throw new BackendUnavailable('firebase_project_config', 'INVALID_CONFIG');
  return value;
}

export function serviceAccount(env: Env) {
  const email = env.FIREBASE_CLIENT_EMAIL;
  const key = env.FIREBASE_PRIVATE_KEY?.trim().replaceAll('\\n', '\n').replaceAll('\r\n', '\n');
  if (!email || !key) throw new BackendUnavailable('service_account_config', 'MISSING_CONFIG');
  if (!/^[\w-]+@[\w-]+\.iam\.gserviceaccount\.com$/.test(email)
    || !key.startsWith('-----BEGIN PRIVATE KEY-----\n') || !key.endsWith('-----END PRIVATE KEY-----')) {
    throw new BackendUnavailable('service_account_config', 'INVALID_CONFIG');
  }
  return { project: projectId(env.FIREBASE_PROJECT_ID), email, key };
}
