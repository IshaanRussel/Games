import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { netError } from '../../lib/net';
import { sessionStore } from './useSessionStore';
import { ThemeToggle } from '../shell/ThemeToggle';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import './Auth.css';

export function SignIn() {
  const go = useNavigate();
  const init = sessionStore.init;
  /* Prefilled by /sign-up when it forwards an existing email here. */
  const forwarded = (useLocation().state ?? {}) as { email?: string };
  const [email, setEmail] = useState(forwarded.email ?? '');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
    if (error) {
      netError(error, 'sign in');
      setBusy(false);
      return;
    }
    await init();
    setBusy(false);
    go('/', { replace: true });
  };

  return (
    <div className="auth">
      <ThemeToggle />
      <div className="auth-card">
        <h1 className="auth-title">Y/N</h1>
        <p className="auth-sub">Sign in to play someone.</p>
        <form onSubmit={submit}>
          <Field
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Field
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
          <Button type="submit" variant="primary" block disabled={busy}>
            Sign in
          </Button>
        </form>
        <p className="auth-alt">
          No account? <Link to="/sign-up">Create one</Link>
        </p>
        <p className="auth-alt">
          <Link to="/reset">Forgot the password?</Link>
        </p>
      </div>
    </div>
  );
}

export default SignIn;
