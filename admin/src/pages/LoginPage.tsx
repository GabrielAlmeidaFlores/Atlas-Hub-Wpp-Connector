import { useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { AuthShell } from '@/components/AuthShell';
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
          <div className="alert alert-info">
            <p className="text-xs leading-relaxed text-status-info">
              Use no mínimo 12 caracteres, com maiúscula, minúscula, número e símbolo.
            </p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="new-password">
              Nova senha
            </label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="new-password"
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                }}
                required
                minLength={12}
                autoComplete="new-password"
                className="field px-10"
                placeholder="Nova senha"
              />
              <button
                type="button"
                onClick={() => {
                  setShowNewPassword((current) => !current);
                }}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={showNewPassword ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error.length > 0 ? (
            <div className="alert alert-error">
              <p className="text-xs font-medium text-status-danger">{error}</p>
            </div>
          ) : null}

          <button type="submit" disabled={isSubmitting} className="btn btn-navy w-full">
            {isSubmitting ? (
              <span className="h-4 w-4 animate-spin border-2 border-white/30 border-t-white" />
            ) : (
              <>
                <ArrowRight className="h-4 w-4" /> Definir senha e entrar
              </>
            )}
          </button>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
        >
          {IS_LOCAL ? (
            <div className="alert alert-info">
              <p className="text-xs leading-relaxed text-status-info">
                Modo local: o token administrativo será usado automaticamente.
              </p>
            </div>
          ) : (
            <>
              <div className="form-group">
                <label className="form-label" htmlFor="login-email">
                  E-mail
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                    }}
                    required
                    autoComplete="email"
                    className="field pl-10"
                    placeholder="seu@email.com.br"
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="login-password">
                  Senha
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                    }}
                    required
                    autoComplete="current-password"
                    className="field px-10"
                    placeholder="Sua senha"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowPassword((current) => !current);
                    }}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </>
          )}

          {error.length > 0 ? (
            <div className="alert alert-error">
              <p className="text-xs font-medium text-status-danger">{error}</p>
            </div>
          ) : null}

          <button type="submit" disabled={isSubmitting} className="btn btn-navy w-full">
            {isSubmitting ? (
              <span className="h-4 w-4 animate-spin border-2 border-white/30 border-t-white" />
            ) : (
              <>
                <ArrowRight className="h-4 w-4" /> Entrar no painel
              </>
            )}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
