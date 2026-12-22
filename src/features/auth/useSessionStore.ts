/* Session bootstrap: load the Supabase session + profile row, keep
   them in sync. One hand-rolled store on useSyncExternalStore (React
   built-in) — zustand removed to keep the eager bundle lean (§15). */
import { useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import type { Profile } from '../../lib/session';

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  ready: boolean;
}

interface AuthActions {
  init: () => Promise<void>;
  signOut: () => Promise<void>;
}

let state: AuthState = { session: null, profile: null, ready: false };
const listeners = new Set<() => void>();

function set(patch: Partial<AuthState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function getSnapshot() {
  return state;
}

const actions: AuthActions = {
  async init() {
    const { data } = await supabase.auth.getSession();
    const s: Session | null = data.session ?? null;
    let profile: Profile | null = null;
    if (s) {
      profile = await loadProfile(s.user.id, s.user);
    }
    set({ session: s, profile, ready: true });

    supabase.auth.onAuthStateChange((_event, next) => {
      if (next?.user.id === state.session?.user.id) return;
      set({ session: next });
      if (!next) set({ profile: null });
    });
  },
  async signOut() {
    await supabase.auth.signOut();
    set({ session: null, profile: null });
  },
};

const PROFILE_SELECT =
  'id, username, display_name, avatar_id, avatar_color, timezone, settings, last_seen_at';

async function loadProfile(
  id: string,
  sessionUser?: Session['user'] | null
): Promise<Profile | null> {
  const first = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (first.error) {
    console.error('loadProfile', first.error);
  }
  if (first.data) return first.data as Profile;

  /* Self-heal: accounts signed up before the profiles insert policy
     (0007/0008) existed have an auth user but NO profile row, which
     blanked the "You" screen and friend features. Build the row from
     the auth user's metadata; needs the "profiles self insert" policy. */
  let user = sessionUser ?? null;
  if (!user) {
    const { data } = await supabase.auth.getUser();
    user = data.user ?? null;
  }
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  let username = String(meta.username ?? '').toLowerCase();
  if (!/^[a-z0-9_]{3,16}$/.test(username)) {
    username = 'player_' + id.replace(/-/g, '').slice(0, 8);
  }
  const displayName =
    String(meta.display_name ?? '').trim().slice(0, 20) || username.slice(0, 20);
  const timezone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const { error: insertErr } = await supabase.from('profiles').upsert(
    {
      id,
      username,
      display_name: displayName,
      avatar_id: Number(meta.avatar_id ?? 0) || 0,
      avatar_color: Number(meta.avatar_color ?? 0) || 0,
      timezone,
    },
    { onConflict: 'id' }
  );
  if (insertErr) {
    console.warn('profile self-heal blocked (apply migration 0008):', insertErr);
    return null;
  }
  const again = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('id', id)
    .maybeSingle();
  return (again.data as Profile | null) ?? null;
}

/* Hook: state slice. Actions imported separately. */
export function useSessionStore<T>(sel: (s: AuthState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => sel(getSnapshot()),
    () => sel(getSnapshot())
  );
}

/* selector with equality is overkill for this store: components select
   single fields. Non-hook access for imperative code (myId etc). */
export const sessionStore = {
  getState: getSnapshot,
  setState(patch: Partial<AuthState>) {
    set(patch);
  },
  init: actions.init,
  signOut: actions.signOut,
};

/* Refresh the profile after settings/self updates. */
export async function refreshProfile() {
  const s = state.session;
  if (!s) return;
  const p = await loadProfile(s.user.id, s.user);
  set({ profile: p });
}
