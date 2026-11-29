import { onIdTokenChanged, reload } from '@firebase/auth';
import type { User } from '@firebase/auth';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { firebaseAuth } from '../config/firebase';

type Session = { user: User | null; verified: boolean; loading: boolean; unavailable: boolean };
const AuthContext = createContext<Session & { refresh: () => Promise<boolean> } | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({
    user: null, verified: false, loading: Boolean(firebaseAuth), unavailable: !firebaseAuth,
  });

  useEffect(() => {
    if (!firebaseAuth) return;
    return onIdTokenChanged(firebaseAuth, (user) => {
      setSession({ user, verified: user?.emailVerified === true, loading: false, unavailable: false });
    }, () => {
      setSession({ user: null, verified: false, loading: false, unavailable: true });
    });
  }, []);

  async function refresh() {
    const user = firebaseAuth?.currentUser;
    if (!user) return false;
    await reload(user);
    await user.getIdToken(true);
    if (firebaseAuth?.currentUser !== user) return false;
    setSession({ user, verified: user.emailVerified, loading: false, unavailable: false });
    return user.emailVerified;
  }

  return <AuthContext.Provider value={{ ...session, refresh }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const session = useContext(AuthContext);
  if (!session) throw new Error('AuthProvider is required');
  return session;
}
