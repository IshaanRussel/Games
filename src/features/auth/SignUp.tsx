import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { supabase } from '../../lib/supabase';
import { netError } from '../../lib/net';
import { sessionStore } from './useSessionStore';
import { ThemeToggle } from '../shell/ThemeToggle';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Avatar } from '../../ui/Avatar';
import { AVATAR_PATHS } from '../../ui/icons/Sprite';
import './Auth.css';
import './SignUp.css';
import { pushToast } from '../../ui/Toast';

const usernameRE = /^[a-z0-9_]{3,16}$/;

const UsernameState = z.enum(['idle', 'checking', 'free', 'taken', 'invalid']);
type UsernameState = z.infer<typeof UsernameState>;

/* Signup field order (§8), mobile-first single column:
   1 username (live availability, 300 ms debounce)
   2 display name (prefilled from username)
   3 email
   4 password (min 8)
   5 avatar grid — tap a character, tap a colour */
export function SignUp() {
  const go = useNavigate();
  const init = sessionStore.init;
  const [username, setUsername] = useState('');
  const [uname, setUname] = useState<UsernameState>('idle');
  const [display, setDisplay] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [avChar, setAvChar] = useState(0);
  const [avColor, setAvColor] = useState(0);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!username) {
      setUname('idle');
      return;
    }
    if (!usernameRE.test(username)) {
      setUname('invalid');
      return;
    }
    setUname('checking');
    timer.current = setTimeout(async () => {
      const { data, error } = await supabase.rpc('search_players', {
        query: username,
      });
      if (error) {
        netError(error, 'check username');
        setUname('idle');
        return;
      }
      const rows = (data ?? []) as { username: string }[];
      setUname(rows.some((r) => r.username === username) ? 'taken' : 'free');
    }, 300);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [username]);

  useEffect(() => {
    if (display === '' && username) setDisplay(username);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  const hint = useMemo(() => {
    switch (uname) {
      case 'checking':
        return 'Checking…';
      case 'invalid':
        return '3–16 chars. Lowercase, numbers, underscore.';
      case 'taken':
        return 'Taken. Pick another.';
      case 'free':
        return 'Free.';
      default:
        return 'Lowercase, numbers, underscore.';
    }
  }, [uname]);

  const canSubmit =
    uname === 'free' &&
    display.trim().length > 0 &&
    /.+@.+\..+/.test(email) &&
    pw.length >= 8;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    let { data, error } = await supabase.auth.signUp({
      email,
      password: pw,
      options: { data: { username, display_name: display, avatar_id: avChar, avatar_color: avColor } },
    });

    /* "User already registered": the auth account exists — usually an
       earlier attempt whose profile row failed to save. Try to sign
       straight in with the same credentials so the user lands in the
       app without touching the login screen. */
    if (error) {
      const m = error.message.toLowerCase();
      if (m.includes('already') || m.includes('registered')) {
        const signIn = await supabase.auth.signInWithPassword({ email, password: pw });
        if (!signIn.error && signIn.data.session) {
          data = signIn.data;
          error = null;
        } else {
          pushToast('That email already has an account. Sign in with its password.');
          setBusy(false);
          go('/sign-in', { replace: true, state: { email } });
          return;
        }
      } else {
        netError(error, 'sign up');
        setBusy(false);
        return;
      }
    }

    /* Email confirmation on: no session yet. Send them to login with the
       email prefilled. */
    if (!data.session) {
      pushToast('Check your email to confirm your account, then sign in.');
      setBusy(false);
      go('/sign-in', { replace: true, state: { email } });
      return;
    }

    /* Auto-authenticated. Save the profile row, but NEVER block on it:
       if the insert is rejected (trigger already made the row, or the
       insert policy is still missing), the session store self-heals the
       row on the next load. */
    const uid = data.user?.id as string;
    const { error: perr } = await supabase.from('profiles').upsert(
      {
        id: uid,
        username,
        display_name: display.trim().slice(0, 20),
        avatar_id: avChar,
        avatar_color: avColor,
        timezone,
      },
      { onConflict: 'id' }
    );
    if (perr) console.warn('profile insert deferred (self-heal will retry):', perr);

    await init();
    setBusy(false);
    go('/', { replace: true });
  };

  return (
    <div className="auth">
      <ThemeToggle />
      <div className="auth-card su-card">
        <h1 className="auth-title">Y/N</h1>
        <p className="auth-sub">Create an account.</p>
        <form onSubmit={submit}>
          <Field
            label="Username"
            autoComplete="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
            hint={hint}
            error={uname === 'invalid' || uname === 'taken'}
          />
          <Field
            label="Display name"
            autoComplete="name"
            required
            value={display}
            onChange={(e) => setDisplay(e.target.value)}
            hint="How others see you."
          />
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
            autoComplete="new-password"
            required
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            hint="8 characters or more."
          />
          <fieldset className="av-pick">
            <legend className="field-lab">Pick a face</legend>
            <div className="av-chars">
              {AVATAR_PATHS.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  className={`av-opt${i === avChar ? ' on' : ''}`}
                  aria-pressed={i === avChar}
                  aria-label={`Face ${i + 1}`}
                  onClick={() => setAvChar(i)}
                >
                  <Avatar id={i} color={avColor} name={`Face ${i + 1}`} />
                </button>
              ))}
            </div>
            <div className="av-colors">
              {Array.from({ length: 8 }, (_, c) => (
                <button
                  key={c}
                  type="button"
                  className={`cl-opt${c === avColor ? ' on' : ''}`}
                  aria-pressed={c === avColor}
                  aria-label={`Colour ${c + 1}`}
                  onClick={() => setAvColor(c)}
                  style={{ '--c': AVATAR_COLORS[c] } as React.CSSProperties}
                />
              ))}
            </div>
          </fieldset>
          <Button type="submit" variant="primary" block disabled={!canSubmit || busy}>
            Create account
          </Button>
        </form>
        <p className="auth-alt">
          Have one? <Link to="/sign-in">Sign in</Link>
        </p>
      </div>
    </div>
  );
}

const AVATAR_COLORS = [
  '#ff6b6b',
  '#ffb020',
  '#35d0a5',
  '#4da3ff',
  '#b78cff',
  '#ff7fb0',
  '#7fe57f',
  '#ffd93d',
];

export default SignUp;
