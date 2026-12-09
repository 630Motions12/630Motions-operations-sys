import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, KeyRound, UserRound } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { errorMessage } from '../api';
import { Button, Field } from '../components/ui';

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const requestedNext = new URLSearchParams(location.search).get('next');
  const safeNext = requestedNext?.startsWith('/film-production') ? requestedNext : undefined;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && user) {
    return <Navigate to={user.mustChangePassword ? '/change-password' : safeNext ?? '/'} replace />;
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const signedIn = await login(identifier.trim(), password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(signedIn.mustChangePassword ? '/change-password' : safeNext ?? (from && from !== '/login' ? from : '/'), { replace: true });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-panel">
        <div className="auth-logo">
          <span className="brand-logo-chip">
            <img src="/logo.png" alt="630 Motions" />
          </span>
        </div>

        <div className="auth-card">
          <form className="auth-form" onSubmit={submit}>
            <Field label="Username or email" htmlFor="identifier" required>
              <div className="input" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 12 }}>
                <UserRound size={16} className="muted" />
                <input
                  id="identifier"
                  style={{ border: 0, outline: 0, background: 'transparent', flex: 1, font: 'inherit', padding: '10px 0', color: 'inherit' }}
                  value={identifier}
                  autoComplete="username"
                  autoFocus
                  onChange={(event) => setIdentifier(event.target.value)}
                />
              </div>
            </Field>

            <Field label="Password" htmlFor="password" required>
              <div className="input" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 12 }}>
                <KeyRound size={16} className="muted" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  style={{ border: 0, outline: 0, background: 'transparent', flex: 1, font: 'inherit', padding: '10px 0', color: 'inherit' }}
                  value={password}
                  autoComplete="current-password"
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button type="button" className="icon-btn" onClick={() => setShowPassword((current) => !current)} aria-label="Toggle password visibility">
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </Field>

            {error ? <p className="form-error">{error}</p> : null}

            <Button variant="gold" className="auth-submit" type="submit" loading={busy} icon={<ArrowRight size={16} />}>
              Sign in
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
