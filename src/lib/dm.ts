/* dm.ts — opening a DM thread with a friend. The thread row (and its
   members) only exist server-side, so we ask find_or_create_dm to make
   them; if the RPC is unavailable (migration not applied yet, offline)
   we fall back to the deterministic id and let the Thread screen show
   its own error. */

import { supabase } from './supabase';
import { netError } from './net';

export function dmThreadId(me: string, otherUserId: string): string {
  const [lo, hi] = [me, otherUserId].sort();
  return `dm:${lo}:${hi}`;
}

export async function openDmWith(
  me: string,
  otherUserId: string,
  go: (path: string) => void
): Promise<boolean> {
  const { data, error } = await supabase.rpc('find_or_create_dm', {
    other_user_id: otherUserId,
  });
  if (error) {
    netError(error, 'open chat');
    /* fall back to the deterministic id — worst case the Thread screen
       reports the problem instead of stranding the user */
    go(`/chat/${encodeURIComponent(dmThreadId(me, otherUserId))}`);
    return false;
  }
  const tid =
    typeof data === 'string' && data.length > 0
      ? data
      : dmThreadId(me, otherUserId);
  go(`/chat/${encodeURIComponent(tid)}`);
  return true;
}
