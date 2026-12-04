import { AUTH_MODE } from '@/lib/env';
import { cognitoAuthProvider } from '@/lib/auth/cognito';
import { localAuthProvider } from '@/lib/auth/local';
import type { AuthProvider } from '@/lib/auth/types';

export const authProvider: AuthProvider =
  AUTH_MODE === 'cognito' ? cognitoAuthProvider : localAuthProvider;
