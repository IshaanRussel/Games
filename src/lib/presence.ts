/* Presence: channel.track + heartbeat. Green online, grey away. */
import { supabase } from './supabase';
import { myId } from './session';

const HEARTBEAT_MS = 45_000;
const AWAY_MS = 90_000;

let hbTimer: ReturnType<typeof setInterval> | null = null;

export async function heartbeatOnce() {
  const id = myId();
  if (!id) return;
  try {
    await supabase.rpc('heartbeat');
  } catch {
    /* offline; next beat retries */
  }
}

/* Begin the 45 s heartbeat while the tab is visible. */
export function startPresence() {
  if (hbTimer) return;
  heartbeatOnce();
  hbTimer = setInterval(() => {
    if (document.visibilityState === 'visible') heartbeatOnce();
  }, HEARTBEAT_MS);
}

export function stopPresence() {
  if (hbTimer) {
    clearInterval(hbTimer);
    hbTimer = null;
  }
}

export function isOnline(lastSeenIso: string | null | undefined): boolean {
  if (!lastSeenIso) return false;
  const t = Date.parse(lastSeenIso);
  if (Number.isNaN(t)) return false;
  return Date.now() - t < AWAY_MS;
}
