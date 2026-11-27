import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { errorMessage } from '../lib/api';
import { Button, Field } from '../components/ui';

export default function ChangePasswordPage() {
  const { user, changePassword, logout } = useAuth();
  const navigate = useNavigate();
  const forced = Boolean(user?.mustChangePassword);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (newPassword.length < 10) {
      setError('Use at least 10 characters for the new password.');
      return;
    }
    if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError('Include at least one letter and one number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      navigate('/', { replace: true });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const body = (
    <div className="auth-card">
      <h2>{forced ? 'Set a permanent password' : 'Change your password'}</h2>

      <form className="auth-form" onSubmit={submit}>
        <Field label="Current password" htmlFor="current" required>
          <input
            id="current"
            className="input"
            type="password"
            required
            maxLength={200}
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </Field>
        <Field label="New password" htmlFor="next" hint="At least 10 characters with letters and numbers." required>
          <input
            id="next"
            className="input"
            type="password"
            required
            minLength={10}
            maxLength={200}
            pattern="(?=.*[A-Za-z])(?=.*[0-9]).*"
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm" required>
          <input
            id="confirm"
            className="input"
            type="password"
            required
            minLength={10}
            maxLength={200}
            pattern="(?=.*[A-Za-z])(?=.*[0-9]).*"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </Field>

        {error ? <p className="form-error">{error}</p> : null}

        <Button variant="gold" className="auth-submit" type="submit" loading={busy} icon={<KeyRound size={16} />}>
          Update password
        </Button>

        <div className="spread" style={{ marginTop: 4 }}>
          <span className="muted small">
            <ShieldCheck size={13} style={{ display: 'inline', verticalAlign: -2 }} /> Sessions are re-issued after the change.
          </span>
          <button
            type="button"
            className="link-btn"
            onClick={async () => {
              await logout();
              navigate('/login', { replace: true });
            }}
          >
            <LogOut size={13} style={{ display: 'inline', verticalAlign: -2 }} /> Sign out
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <div className="auth-shell">
      <div className="auth-panel">
        <div className="auth-logo">
          <span className="brand-logo-chip">
            <img src="/logo.png" alt="630 Motions" />
          </span>
        </div>
        {body}
      </div>
    </div>
  );
}
