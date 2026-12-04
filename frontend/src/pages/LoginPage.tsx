import { useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { AuthShell } from '@/components/AuthShell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { NewPasswordRequiredError } from '@/lib/auth/errors';
import { useAuth } from '@/lib/auth/AuthContext';
import { AUTH_MODE } from '@/lib/env';

const IS_LOCAL = AUTH_MODE !== 'cognito';

export function LoginPage(): ReactNode {
  const { session, signIn, completeNewPassword } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [needsNewPassword, setNeedsNewPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (session !== null) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      await signIn(email, password);
      navigate('/');
    } catch (caught) {
      const isNewPasswordRequired = caught instanceof NewPasswordRequiredError;
      if (isNewPasswordRequired) {
        setNeedsNewPassword(true);
        setError('');
        return;
      }
      setError(caught instanceof Error ? caught.message : 'Falha no login');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNewPassword = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      await completeNewPassword(newPassword);
      navigate('/');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Falha ao definir a senha');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthShell
      title={needsNewPassword ? 'Defina sua senha' : 'Acesso administrativo'}
      subtitle={
        needsNewPassword
          ? 'Primeiro acesso: crie uma senha permanente para continuar.'
          : 'Entre para gerenciar a conexão, a fila e as integrações do WhatsApp.'
      }
    >
      {needsNewPassword ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            void handleNewPassword(event);
          }}
        >
          <Alert tone="info">
            Use no mínimo 12 caracteres, com maiúscula, minúscula, número e símbolo.
          </Alert>

          <Field label="Nova senha" htmlFor="new-password" required>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="new-password"
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                }}
                required
                minLength={12}
                autoComplete="new-password"
                className="px-10"
                placeholder="Nova senha"
              />
              <IconButton
                label={showNewPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-3.5 top-1/2 -translate-y-1/2"
                onClick={() => {
                  setShowNewPassword((current) => !current);
                }}
              >
                {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </IconButton>
            </div>
          </Field>

          {error.length > 0 ? <Alert>{error}</Alert> : null}

          <Button type="submit" variant="navy" fullWidth isLoading={isSubmitting}>
            {!isSubmitting && <ArrowRight className="h-4 w-4" />}
            {isSubmitting ? 'Definindo...' : 'Definir senha e entrar'}
          </Button>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
        >
          {IS_LOCAL ? (
            <Alert tone="info">
              Modo local: o token administrativo será usado automaticamente.
            </Alert>
          ) : (
            <>
              <Field label="E-mail" htmlFor="login-email" required>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                    }}
                    required
                    autoComplete="email"
                    className="pl-10"
                    placeholder="seu@email.com.br"
                  />
                </div>
              </Field>

              <Field label="Senha" htmlFor="login-password" required>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                    }}
                    required
                    autoComplete="current-password"
                    className="px-10"
                    placeholder="Sua senha"
                  />
                  <IconButton
                    label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2"
                    onClick={() => {
                      setShowPassword((current) => !current);
                    }}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </IconButton>
                </div>
              </Field>
            </>
          )}

          {error.length > 0 ? <Alert>{error}</Alert> : null}

          <Button type="submit" variant="navy" fullWidth isLoading={isSubmitting}>
            {!isSubmitting && <ArrowRight className="h-4 w-4" />}
            {isSubmitting ? 'Entrando...' : 'Entrar no painel'}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
