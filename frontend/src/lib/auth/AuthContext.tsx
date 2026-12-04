import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { authProvider } from '@/lib/auth';
import type { AuthSession } from '@/lib/auth/types';

interface AuthContextValue {
  readonly session: AuthSession | null;
  readonly isLoading: boolean;
  readonly signIn: (email: string, password: string) => Promise<void>;
  readonly completeNewPassword: (newPassword: string) => Promise<void>;
  readonly signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthContextProvider({ children }: { readonly children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    void authProvider.loadSession().then((loaded) => {
      if (isMounted) {
        setSession(loaded);
        setIsLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<void> => {
    const nextSession = await authProvider.signIn(email, password);
    setSession(nextSession);
  }, []);

  const completeNewPassword = useCallback(async (newPassword: string): Promise<void> => {
    const nextSession = await authProvider.confirmNewPassword(newPassword);
    setSession(nextSession);
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    await authProvider.signOut();
    setSession(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ session, isLoading, signIn, completeNewPassword, signOut }),
    [session, isLoading, signIn, completeNewPassword, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error('useAuth precisa estar dentro de AuthContextProvider');
  }
  return context;
}
