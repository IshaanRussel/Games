/* SFX presets (WebAudio, synthesised — no files) and haptics.
   Phase 1 wires the base app's four blips; per-skin presets arrive
   with the games. Off by default; initialised on first gesture (iOS). */
let ctx: AudioContext | null = null;
let enabled = false;

export function soundEnabled() {
  return enabled;
}

export function setSoundEnabled(v: boolean) {
  enabled = v;
  if (!v) return;
  ensureCtx();
}

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/* Attach once: the first user gesture anywhere starts the context. */
export function initOnGesture() {
  const go = () => {
    if (enabled) ensureCtx();
    window.removeEventListener('pointerdown', go);
    window.removeEventListener('keydown', go);
  };
  window.addEventListener('pointerdown', go);
  window.addEventListener('keydown', go);
}

function blip(
  type: OscillatorType,
  from: number,
  to: number,
  dur: number,
  delay = 0
) {
  const c = ensureCtx();
  if (!c || !enabled) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/* Base app: four blips. */
export function playTap() {
  blip('square', 440, 440, 0.06);
}
export function playPlace() {
  blip('sine', 520, 300, 0.09);
}
export function playWin() {
  blip('square', 440, 440, 0.09);
  blip('square', 554, 554, 0.09, 0.11);
  blip('square', 659, 659, 0.14, 0.22);
}
export function playLose() {
  blip('sine', 392, 392, 0.12);
  blip('sine', 262, 262, 0.2, 0.14);
}

export type SfxName = 'tap' | 'place' | 'hit' | 'win' | 'lose' | 'tick' | 'error' | 'notify' | 'shoot' | 'boom';

export function play(name: SfxName) {
  if (!enabled) return;
  switch (name) {
    case 'tap':
      playTap();
      break;
    case 'place':
      playPlace();
      break;
    case 'win':
      playWin();
      break;
    case 'lose':
      playLose();
      break;
    case 'error':
      blip('square', 220, 180, 0.12);
      break;
    case 'notify':
      blip('sine', 880, 880, 0.08);
      blip('sine', 660, 660, 0.1, 0.1);
      break;
    case 'shoot':
      blip('square', 620, 190, 0.05);
      break;
    case 'boom':
      blip('triangle', 330, 70, 0.16);
      break;
    default:
      break;
  }
}

/* Haptics: progressive enhancement. */
export function buzz(pattern: number | number[]) {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    vibrate?: (p: number | number[]) => boolean;
  };
  try {
    nav.vibrate?.call(navigator, Array.isArray(pattern) ? pattern : [pattern]);
  } catch {
    /* unsupported */
  }
}
