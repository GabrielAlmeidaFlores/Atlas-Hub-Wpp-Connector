import { Amplify } from 'aws-amplify';
import { confirmSignIn, fetchAuthSession, signIn, signOut } from 'aws-amplify/auth';
import { COGNITO_CLIENT_ID, COGNITO_USER_POOL_ID } from '@/lib/env';
import { NewPasswordRequiredError } from '@/lib/auth/errors';
import type { AuthProvider, AuthSession } from '@/lib/auth/types';

const NEW_PASSWORD_STEP = 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED';

export function configureAmplify(): void {
  const hasCognitoConfig = COGNITO_USER_POOL_ID.length > 0 && COGNITO_CLIENT_ID.length > 0;
  if (!hasCognitoConfig) {
    return;
  }
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: COGNITO_USER_POOL_ID,
        userPoolClientId: COGNITO_CLIENT_ID,
      },
    },
  });
}

async function currentSession(): Promise<AuthSession | null> {
  try {
    const session = await fetchAuthSession();
    const token = session.tokens?.idToken?.toString();
    const hasToken = typeof token === 'string' && token.length > 0;
    if (!hasToken) {
      return null;
    }
    const payload = session.tokens?.idToken?.payload;
    const email = typeof payload?.['email'] === 'string' ? payload['email'] : '';
    const userId = typeof payload?.['sub'] === 'string' ? payload['sub'] : email;
    return { userId, email, token };
  } catch {
    return null;
  }
}

export const cognitoAuthProvider: AuthProvider = {
  async signIn(email: string, password: string): Promise<AuthSession> {
    const result = await signIn({ username: email, password });
    const isNewPasswordRequired = result.nextStep?.signInStep === NEW_PASSWORD_STEP;
    if (isNewPasswordRequired) {
      throw new NewPasswordRequiredError();
    }
    const isSignedIn = result.isSignedIn === true;
    const session = await currentSession();
    if (!isSignedIn || session === null) {
      throw new Error('Login Cognito não concluído');
    }
    return session;
  },
  async confirmNewPassword(newPassword: string): Promise<AuthSession> {
    const result = await confirmSignIn({ challengeResponse: newPassword });
    const isSignedIn = result.isSignedIn === true;
    const session = await currentSession();
    if (!isSignedIn || session === null) {
      throw new Error('Não foi possível concluir a troca de senha');
    }
    return session;
  },
  async signOut(): Promise<void> {
    await signOut();
  },
  async loadSession(): Promise<AuthSession | null> {
    return currentSession();
  },
};
