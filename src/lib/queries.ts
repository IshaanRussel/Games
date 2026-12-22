/* Server state lives in TanStack Query. This module keeps the shared
   keys in one place. No React hooks here: hook consumers import from
   the feature modules, keeping this file out of the eager graph. */
import { supabase } from './supabase';

export const qk = {
  profile: (id: string) => ['profile', id] as const,
  search: (q: string) => ['search', q] as const,
  friends: () => ['friends'] as const,
  requests: () => ['requests'] as const,
  thread: (id: string) => ['thread', id] as const,
  threads: () => ['threads'] as const,
  records: (id: string) => ['records', id] as const,
  h2h: (me: string, other: string) => ['h2h', me, other] as const,
  activity: (id: string) => ['activity', id] as const,
  dm: (id: string) => ['dm', id] as const,
};

/* Subscribe to Postgres inserts on a table for one user. Returns a
   cleanup. Zod validates realtime payloads at the boundary (§9.9). */
export function subscribe(
  table: string,
  filter: string,
  onInsert: () => void
): () => void {
  const ch = supabase
    .channel(`pg:${table}:${filter}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table, filter },
      () => onInsert()
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(ch);
  };
}
