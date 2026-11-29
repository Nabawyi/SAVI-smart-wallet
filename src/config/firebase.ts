import { initializeApp } from '@firebase/app';
import { connectAuthEmulator, getAuth } from '@firebase/auth';
import type { Auth } from '@firebase/auth';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim(),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim(),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim(),
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim(),
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
};

export const usesAuthEmulator = import.meta.env.DEV && import.meta.env.VITE_FIREBASE_AUTH_EMULATOR === '1';

function initializeAuthClient(): Auth | null {
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) return null;
  try {
    const auth = getAuth(initializeApp(config));
    if (usesAuthEmulator) {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099');
    }
    return auth;
  } catch {
    return null;
  }
}

export const firebaseAuth = initializeAuthClient();
