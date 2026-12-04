export interface AuthSession {
  readonly userId: string;
  readonly email: string;
  readonly token: string;
}

export interface AuthProvider {
  signIn(email: string, password: string): Promise<AuthSession>;
  confirmNewPassword(newPassword: string): Promise<AuthSession>;
  signOut(): Promise<void>;
  loadSession(): Promise<AuthSession | null>;
}
