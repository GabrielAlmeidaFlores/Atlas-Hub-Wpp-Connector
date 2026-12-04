import { LOCAL_ADMIN_TOKEN } from '@/lib/env';
import type { AuthProvider, AuthSession } from '@/lib/auth/types';

const STORAGE_KEY = 'atlas-wpp-admin-session';
const LOCAL_USER_ID = 'local-admin';
const LOCAL_EMAIL = 'local-admin@atlas.local';

function sessionFromToken(token: string): AuthSession {
  return { userId: LOCAL_USER_ID, email: LOCAL_EMAIL, token };
}

export const localAuthProvider: AuthProvider = {
  async signIn(): Promise<AuthSession> {
    const session = sessionFromToken(LOCAL_ADMIN_TOKEN);
    window.localStorage.setItem(STORAGE_KEY, session.token);
    return session;
  },
  async confirmNewPassword(): Promise<AuthSession> {
    throw new Error('Troca de senha não disponível no modo local');
  },
  async signOut(): Promise<void> {
    window.localStorage.removeItem(STORAGE_KEY);
  },
  async loadSession(): Promise<AuthSession | null> {
    const token = window.localStorage.getItem(STORAGE_KEY);
    const hasToken = typeof token === 'string' && token.length > 0;
    return hasToken ? sessionFromToken(token) : null;
  },
};
