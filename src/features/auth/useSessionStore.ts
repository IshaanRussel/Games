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
      profile = await loadProfile(s.user.id);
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

async function loadProfile(id: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, username, display_name, avatar_id, avatar_color, timezone, settings, last_seen_at'
    )
    .eq('id', id)
    .maybeSingle();
  if (error) {
    console.error('loadProfile', error);
    return null;
  }
  return (data as Profile) ?? null;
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
  const p = await loadProfile(s.user.id);
  set({ profile: p });
}
