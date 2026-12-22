/* clocksync.ts — §9.8. Five samples at login, keep the lowest RTT:
   offset = serverNow − (t0+t1)/2. All deadline math uses now() =
   Date.now() + offset. Never trust the device clock. */

import { supabase } from './supabase';

let offset = 0;
let calibrated = false;

/* one probe; returns {offset, rtt} or null */
async function probe(): Promise<{ off: number; rtt: number } | null> {
  const t0 = Date.now();
  const { data, error } = await supabase.rpc('server_now');
  if (error || !data) return null;
  const t1 = Date.now();
  const rtt = t1 - t0;
  const serverMs = Date.parse(
    typeof data === 'string' ? data : String(data)
  );
  if (Number.isNaN(serverMs)) return null;
  const off = serverMs - (t0 + t1) / 2;
  return { off, rtt };
}

/* Calibrate at login. Keeps the best (lowest-RTT) sample of 5. */
export async function calibrate(): Promise<boolean> {
  let best: { off: number; rtt: number } | null = null;
  for (let i = 0; i < 5; i++) {
    const r = await probe();
    if (r && (best === null || r.rtt < best.rtt)) best = r;
    if (best && best.rtt < 40) break; // good enough, stop early
  }
  if (best) {
    offset = best.off;
    calibrated = true;
    return true;
  }
  return false; // caller falls back to device clock + warns once
}

export function now(): number {
  return Date.now() + offset;
}

export function isCalibrated(): boolean {
  return calibrated;
}

/* Tests: reset state. */
export function _resetForTest() {
  offset = 0;
  calibrated = false;
}
