/* wake.ts — Screen Wake Lock during active matches (§13). Silent
   fallback where unsupported (Safari <16.4, desktop Firefox). */

let lock: { release: () => Promise<void> } | null = null;
let wants = false;

export async function acquireWake(): Promise<void> {
  wants = true;
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> };
    };
    if (!nav.wakeLock) return;
    lock = await nav.wakeLock.request('screen');
  } catch {
    lock = null; // denied or unavailable — silent
  }
}

export async function releaseWake(): Promise<void> {
  wants = false;
  try {
    await lock?.release();
  } catch {
    /* already gone */
  }
  lock = null;
}

/* re-acquire on visibility return if still wanted (spec: lock drops
   when the page hides) */
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && wants && !lock) {
      void acquireWake();
    }
  });
}
