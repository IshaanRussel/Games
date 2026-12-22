import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { netError } from '../../lib/net';
import { pushToast } from '../../ui/Toast';
import { sessionStore } from './useSessionStore';
import { ThemeToggle } from '../shell/ThemeToggle';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import './Auth.css';

/* Supabase recovery lands here with #access_token=…&type=recovery.
   One field: new password. Auto-signs-in on submit. */
export function Reset() {
  const go = useNavigate();
  const init = sessionStore.init;
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'ask' | 'set' | 'done'>('ask');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes('type=recovery') && hash.includes('access_token')) {
      setMode('set');
    }
  }, [params]);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/games/#/reset`,
    });
    setBusy(false);
    if (error) {
      netError(error, 'reset email');
      return;
    }
    pushToast('Sent. Check your inbox.');
  };

  const set = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      netError(error, 'set password');
      return;
    }
    await init();
    pushToast('Password set.');
    go('/', { replace: true });
  };

  return (
    <div className="auth">
      <ThemeToggle />
      <div className="auth-card">
        {mode === 'set' ? (
          <>
            <h1 className="auth-title">Set a password</h1>
            <p className="auth-sub">Pick something you can recall.</p>
            <form onSubmit={set}>
              <Field
                label="New password"
                type="password"
                autoComplete="new-password"
                required
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                hint="8 characters or more."
              />
              <Button type="submit" variant="primary" block disabled={busy || pw.length < 8}>
                Save and sign in
              </Button>
            </form>
          </>
        ) : (
          <>
            <h1 className="auth-title">Reset</h1>
            <p className="auth-sub">Get a link by email.</p>
            <form onSubmit={ask}>
              <Field
                label="Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Button type="submit" variant="primary" block disabled={busy}>
                Send link
              </Button>
            </form>
            <p className="auth-alt">
              Remembered it? <Link to="/sign-in">Sign in</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export default Reset;
